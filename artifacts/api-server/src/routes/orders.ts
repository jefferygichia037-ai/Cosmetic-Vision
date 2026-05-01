import { Router, type IRouter } from "express";
import { createOrder, getOrder, listOrders } from "../lib/store";
import { findZone } from "../lib/business";
import { buildWhatsAppUrl } from "../lib/whatsapp";
import { getRequestUser, requireUser } from "../lib/auth";
import { emitOrderEvent } from "../lib/events";
import { getProduct } from "../lib/products";
import { isAdminUser } from "../lib/users";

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

  const items: Array<{
    productId: string;
    name: string;
    price: number;
    quantity: number;
    image?: string;
  }> = [];

  for (const it of body.items) {
    const productId = it.productId !== undefined ? String(it.productId) : "";
    const product = await getProduct(productId);
    if (!product) {
      return res
        .status(400)
        .json({ error: `Unknown product: ${productId}` });
    }
    const quantity = Math.max(1, Math.floor(Number(it.quantity ?? 1)));
    items.push({
      productId: product.id,
      name: product.name,
      price: product.price,
      quantity,
      image: product.image,
    });
  }

  const subtotal = items.reduce((s, it) => s + it.price * it.quantity, 0);
  // Delivery fee is settled separately on WhatsApp with the rider, so the
  // order total stays equal to the product subtotal.
  const total = subtotal;

  const authUser = getRequestUser(req);

  // ---- Persist order. Payment is always confirmed via WhatsApp now —
  // M-Pesa is paid manually using the displayed paybill.
  const order = createOrder({
    ...(authUser ? { userId: authUser.id } : {}),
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

router.get("/orders/:id", requireUser, (req, res) => {
  const user = (req as import("express").Request & { user: import("../lib/users").User }).user;
  if (!isAdminUser(user)) {
    return res.status(403).json({ error: "Admin access required" });
  }
  const order = getOrder(req.params["id"] as string);
  if (!order) return res.status(404).json({ error: "Order not found" });
  const whatsappUrl = buildWhatsAppUrl(order);
  res.json({ order, whatsappUrl });
});

router.get("/orders", requireUser, (req, res) => {
  const user = (req as import("express").Request & { user: import("../lib/users").User }).user;
  if (!isAdminUser(user)) {
    return res.status(403).json({ error: "Admin access required" });
  }
  res.json({ orders: listOrders() });
});

export default router;
