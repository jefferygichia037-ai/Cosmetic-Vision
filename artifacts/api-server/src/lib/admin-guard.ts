import type { Request, Response, NextFunction } from "express";
import { verifyToken } from "./auth";
import { findUserById, isAdminUser } from "./users";

export function adminGuard(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  const header =
    req.header("authorization") ?? req.header("x-admin-token") ?? "";
  const headerToken = header.replace(/^Bearer\s+/i, "").trim();
  const queryToken =
    typeof req.query["token"] === "string"
      ? (req.query["token"] as string)
      : "";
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
  const adminEmailsConfigured =
    (process.env["ADMIN_EMAILS"] || "").trim().length > 0;
  const isProd = process.env["NODE_ENV"] === "production";
  if (!isProd && !expected && !adminEmailsConfigured) {
    next();
    return;
  }

  res.status(401).json({ error: "Unauthorized" });
}
