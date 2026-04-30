import { Router, type IRouter, type Request, type Response, type NextFunction } from "express";
import { listOrders } from "../lib/store";
import { BUSINESS } from "../lib/business";
import { bus, type OrderEvent } from "../lib/events";
import { verifyToken } from "../lib/auth";
import { findUserById, isAdminUser } from "../lib/users";

const router: IRouter = Router();

function adminGuard(req: Request, res: Response, next: NextFunction): void {
  const header = req.header("authorization") ?? req.header("x-admin-token") ?? "";
  const headerToken = header.replace(/^Bearer\s+/i, "").trim();
  const queryToken =
    typeof req.query["token"] === "string" ? (req.query["token"] as string) : "";
  const token = headerToken || queryToken;

  // 1) Static admin token (legacy/back-compat)
  const expected = process.env.ADMIN_TOKEN;
  if (expected && token && token === expected) {
    next();
    return;
  }

  // 2) Signed-in admin user (JWT-style HMAC)
  if (token) {
    const data = verifyToken(token);
    if (data) {
      const user = findUserById(data.sub);
      if (user && isAdminUser(user)) {
        next();
        return;
      }
    }
  }

  // 3) Development-only convenience: if neither ADMIN_TOKEN nor any
  //    ADMIN_EMAILS are configured AND we're not in production, leave open.
  //    In production we always deny when neither is configured — fail closed.
  const adminEmailsConfigured = (process.env["ADMIN_EMAILS"] || "").trim().length > 0;
  const isProd = process.env["NODE_ENV"] === "production";
  if (!isProd && !expected && !adminEmailsConfigured) {
    next();
    return;
  }

  res.status(401).json({ error: "Unauthorized" });
}

function computeMetrics() {
  const orders = listOrders();
  const paidOrders = orders.filter((o) => o.status === "paid");
  const revenue = paidOrders.reduce((sum, o) => sum + o.total, 0);
  const grossMerchandise = orders.reduce((sum, o) => sum + o.total, 0);

  const customerOrders = new Map<string, number>();
  for (const o of orders) {
    const key = (o.customer.phone || "").replace(/\D/g, "");
    if (!key) continue;
    customerOrders.set(key, (customerOrders.get(key) || 0) + 1);
  }
  const activeUsers = customerOrders.size;
  const repeatCustomers = Array.from(customerOrders.values()).filter((v) => v > 1).length;
  const retentionRate = activeUsers > 0 ? repeatCustomers / activeUsers : 0;

  const avgOrderValue = paidOrders.length > 0 ? revenue / paidOrders.length : 0;

  const now = Date.now();
  const dayMs = 24 * 60 * 60 * 1000;
  const last7 = orders.filter((o) => now - o.createdAt < 7 * dayMs).length;
  const prev7 = orders.filter(
    (o) => now - o.createdAt >= 7 * dayMs && now - o.createdAt < 14 * dayMs,
  ).length;
  const weekOverWeekGrowth = prev7 > 0 ? (last7 - prev7) / prev7 : last7 > 0 ? 1 : 0;

  const growthScore = Math.min(
    100,
    Math.round(
      (revenue / 10000) * 20 +
        retentionRate * 50 +
        (orders.length / 50) * 30,
    ),
  );

  return {
    revenue,
    grossMerchandise,
    orders: orders.length,
    paidOrders: paidOrders.length,
    activeUsers,
    repeatCustomers,
    avgOrderValue,
    retentionRate,
    weekOverWeekGrowth,
    growthScore,
    currency: BUSINESS.currency,
  };
}

router.get("/admin/investor-metrics", adminGuard, (_req, res) => {
  res.json(computeMetrics());
});

router.get("/admin/events", adminGuard, (req, res) => {
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders?.();

  res.write(
    `event: hello\ndata: ${JSON.stringify({ at: Date.now(), metrics: computeMetrics() })}\n\n`,
  );

  const send = (ev: OrderEvent) => {
    res.write(`event: ${ev.type}\ndata: ${JSON.stringify(ev)}\n\n`);
    res.write(
      `event: metrics\ndata: ${JSON.stringify(computeMetrics())}\n\n`,
    );
  };

  const onOrder = (ev: OrderEvent) => send(ev);
  bus.on("order", onOrder);

  const ping = setInterval(() => {
    res.write(`event: ping\ndata: ${Date.now()}\n\n`);
  }, 25000);

  req.on("close", () => {
    clearInterval(ping);
    bus.off("order", onOrder);
    try {
      res.end();
    } catch {
      // ignore
    }
  });
});

router.get("/admin/story", adminGuard, (_req, res) => {
  const m = computeMetrics();
  let stage: "EARLY" | "VALIDATED" | "SCALING" = "EARLY";
  if (m.revenue > 100_000) stage = "VALIDATED";
  if (m.revenue > 500_000) stage = "SCALING";

  const insight =
    stage === "EARLY"
      ? "Product-market fit in progress — building first cohort of repeat customers."
      : stage === "VALIDATED"
        ? "Strong traction with repeat M-Pesa buyers across Nairobi."
        : "High-growth omnichannel beauty platform scaling across Kenya.";

  const positioning =
    "Editorial luxury skincare brand serving Nairobi via Muindi Mbingu flagship and instant M-Pesa checkout.";

  res.json({
    stage,
    insight,
    positioning,
    metrics: m,
  });
});

router.get("/admin/pitch", adminGuard, (_req, res) => {
  const m = computeMetrics();
  const orders = listOrders();
  const topProducts = new Map<string, { name: string; units: number; revenue: number }>();
  for (const o of orders) {
    for (const item of o.items) {
      const cur = topProducts.get(String(item.productId)) ?? {
        name: item.name,
        units: 0,
        revenue: 0,
      };
      cur.units += item.quantity;
      cur.revenue += item.price * item.quantity;
      topProducts.set(String(item.productId), cur);
    }
  }
  const bestSellers = Array.from(topProducts.values())
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, 5);

  res.json({
    company: BUSINESS.name,
    tagline: "Glow the Dreamline Standard",
    founded: 2024,
    location: `${BUSINESS.address.line1}, ${BUSINESS.address.line2}, ${BUSINESS.address.city}`,
    contact: {
      whatsapp: BUSINESS.whatsappDisplay,
      instagram: BUSINESS.instagram,
      paybill: BUSINESS.paybill,
      account: BUSINESS.accountNumber,
    },
    problem:
      "Kenyan beauty consumers lack access to a curated, editorial-grade skincare house with frictionless mobile-money checkout and same-day Nairobi delivery.",
    solution:
      "Dreamline Cosmetics — a luxury skincare and color brand sold via a flagship Nairobi store and a direct e-commerce site with native M-Pesa STK Push checkout, distance-based delivery, and WhatsApp order confirmation.",
    why_now:
      "Kenya leads Africa in mobile-money penetration; premium beauty spend is rising 15% YoY; and Gen-Z buyers expect Instagram-native brand experiences.",
    market:
      "Kenyan beauty market estimated at USD 350M and growing; East Africa premium skincare TAM USD 1.1B.",
    business_model:
      "Direct-to-consumer product sales (skincare, color, sets), in-store flagship retail, and curated gifting bundles — all flowing through a single M-Pesa Paybill.",
    traction: {
      revenue: m.revenue,
      grossMerchandise: m.grossMerchandise,
      orders: m.orders,
      paidOrders: m.paidOrders,
      activeUsers: m.activeUsers,
      retentionRate: m.retentionRate,
      avgOrderValue: m.avgOrderValue,
      weekOverWeekGrowth: m.weekOverWeekGrowth,
      growthScore: m.growthScore,
    },
    bestSellers,
    scalability:
      "Replicable flagship-and-delivery model across Mombasa, Kisumu, Kampala and Kigali; SKU expansion into haircare and fragrance; private-label manufacturing partnerships.",
    ask: "Seed round to fund inventory, second flagship, and digital marketing across East Africa.",
  });
});

export default router;
