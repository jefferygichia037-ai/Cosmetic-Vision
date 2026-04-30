import { Router, type IRouter } from "express";
import { createOrder, getOrder, listOrders } from "../lib/store";
import { findZone } from "../lib/business";
import { buildWhatsAppUrl } from "../lib/whatsapp";
import { getRequestUser } from "../lib/auth";
import { emitOrderEvent } from "../lib/events";

const router: IRouter = Router();

type CreateOrderBody = {
  customer?: { name?: string; phone?: string; email?: string };
  delivery?: { zoneId?: string; address?: string; notes?: string };
  items?: Array<{
    productId?: string | number;
    name?: string;
    price?: number;
    quantity?: number;
    image?: string;
  }>;
};

router.post("/orders", async (req, res) => {
  const body = req.body as CreateOrderBody;

  // ---- Validation
  const name = body.customer?.name?.trim();
  const phone = body.customer?.phone?.trim();
  if (!name || name.length < 2) {
    return res.status(400).json({ error: "Customer name is required" });
  }
  if (!phone || phone.length < 7) {
    return res.status(400).json({ error: "Customer phone is required" });
  }

  const zone = findZone(body.delivery?.zoneId || "");
  if (!zone) {
    return res.status(400).json({ error: "Invalid delivery zone" });
  }
  const address = body.delivery?.address?.trim();
  if (zone.id !== "pickup" && (!address || address.length < 3)) {
    return res
      .status(400)
      .json({ error: "Delivery address is required for this zone" });
  }

  if (!Array.isArray(body.items) || body.items.length === 0) {
    return res.status(400).json({ error: "Cart is empty" });
  }

  const items = body.items.map((it) => ({
    // Stable per-line stringified id so analytics keep working with the new
    // string-based product catalogue.
    productId: it.productId !== undefined ? String(it.productId) : "",
    name: String(it.name ?? "Item"),
    price: Number(it.price ?? 0),
    quantity: Math.max(1, Math.floor(Number(it.quantity ?? 1))),
    image: it.image ? String(it.image) : undefined,
  }));

  for (const it of items) {
    if (!Number.isFinite(it.price) || it.price < 0) {
      return res.status(400).json({ error: `Invalid price for ${it.name}` });
    }
  }

  const subtotal = items.reduce((s, it) => s + it.price * it.quantity, 0);
  // Delivery fee is settled separately on WhatsApp with the rider, so the
  // order total stays equal to the product subtotal.
  const total = subtotal;

  const authUser = getRequestUser(req);

  // ---- Persist order. Payment is always confirmed via WhatsApp now —
  // M-Pesa is paid manually using the displayed paybill.
  const order = createOrder({
    customer: {
      name,
      phone,
      email:
        body.customer?.email?.trim() ||
        authUser?.email ||
        undefined,
    },
    delivery: {
      zoneId: zone.id,
      zoneName: zone.name,
      fee: zone.fee,
      eta: zone.eta,
      address: zone.id === "pickup" ? "Pickup at shop" : address!,
      notes: body.delivery?.notes?.trim() || undefined,
    },
    items,
    subtotal,
    total,
    paymentMethod: "whatsapp",
    status: "pending",
  });

  const finalOrder = getOrder(order.id)!;
  const whatsappUrl = buildWhatsAppUrl(finalOrder);

  emitOrderEvent({ type: "order.created", order: finalOrder, at: Date.now() });

  res.json({
    order: finalOrder,
    whatsappUrl,
  });
});

router.get("/orders/:id", (req, res) => {
  const order = getOrder(req.params.id);
  if (!order) return res.status(404).json({ error: "Order not found" });
  const whatsappUrl = buildWhatsAppUrl(order);
  res.json({ order, whatsappUrl });
});

router.get("/orders", (_req, res) => {
  res.json({ orders: listOrders() });
});

export default router;
