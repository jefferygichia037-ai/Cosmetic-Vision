import { Router, type IRouter } from "express";
import {
  createUser,
  findUserByEmail,
  isAdminEmail,
  isAdminUser,
  publicUser,
  verifyPassword,
} from "../lib/users";
import { signToken, requireUser, getRequestUser } from "../lib/auth";
import { listOrders } from "../lib/store";
import { notifyAdminLogin } from "../lib/admin-notify";

const router: IRouter = Router();

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

router.post("/auth/signup", (req, res) => {
  const body = (req.body || {}) as {
    name?: string;
    email?: string;
    phone?: string;
    password?: string;
  };
  const name = (body.name || "").trim();
  const email = (body.email || "").trim().toLowerCase();
  const phone = (body.phone || "").trim() || undefined;
  const password = body.password || "";

  if (name.length < 2) {
    return res.status(400).json({ error: "Please enter your name." });
  }
  if (!EMAIL_RE.test(email)) {
    return res.status(400).json({ error: "Please enter a valid email." });
  }
  if (password.length < 8) {
    return res
      .status(400)
      .json({ error: "Password must be at least 8 characters." });
  }
  if (isAdminEmail(email)) {
    return res
      .status(403)
      .json({ error: "This email address cannot be used to register." });
  }
  if (findUserByEmail(email)) {
    return res
      .status(409)
      .json({ error: "An account with this email already exists." });
  }

  try {
    const user = createUser({ name, email, phone, password });
    const token = signToken(user.id);
    return res.status(201).json({ token, user: publicUser(user) });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Could not create account";
    return res.status(400).json({ error: msg });
  }
});

router.post("/auth/login", (req, res) => {
  const body = (req.body || {}) as { email?: string; password?: string };
  const email = (body.email || "").trim().toLowerCase();
  const password = body.password || "";
  if (!EMAIL_RE.test(email) || password.length === 0) {
    return res.status(400).json({ error: "Email and password are required." });
  }
  const user = findUserByEmail(email);
  if (!user || !verifyPassword(user, password)) {
    return res.status(401).json({ error: "Invalid email or password." });
  }
  const token = signToken(user.id);

  if (isAdminUser(user)) {
    const xff = req.header("x-forwarded-for") || "";
    const ip =
      xff.split(",")[0]?.trim() ||
      req.ip ||
      req.socket.remoteAddress ||
      undefined;
    void notifyAdminLogin({
      email: user.email,
      ip,
      userAgent: req.header("user-agent") || undefined,
      at: Date.now(),
    });
  }

  return res.json({ token, user: publicUser(user) });
});

router.get("/auth/me", requireUser, (req, res) => {
  const user = (req as unknown as { user: import("../lib/users").User }).user;
  res.json({ user: publicUser(user) });
});

router.get("/auth/verify", (req, res) => {
  const user = getRequestUser(req);
  if (!user) {
    return res.status(401).json({ valid: false, error: "Invalid or expired token" });
  }
  return res.json({ valid: true, user: publicUser(user) });
});

router.post("/auth/logout", (_req, res) => {
  res.json({ ok: true });
});

router.get("/auth/orders", requireUser, (req, res) => {
  const user = (req as unknown as { user: import("../lib/users").User }).user;
  const phoneDigits = (user.phone || "").replace(/\D/g, "");
  const orders = listOrders().filter((o) => {
    if (o.customer.email && o.customer.email.toLowerCase() === user.email) {
      return true;
    }
    if (phoneDigits) {
      const op = (o.customer.phone || "").replace(/\D/g, "");
      if (op && (op === phoneDigits || op.endsWith(phoneDigits.slice(-9)))) {
        return true;
      }
    }
    return false;
  });
  res.json({ orders });
});

export default router;
