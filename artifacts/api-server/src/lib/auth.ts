import { createHmac, timingSafeEqual } from "node:crypto";
import type { Request, Response, NextFunction } from "express";
import { findUserById, type User } from "./users";

const TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000;

function secret(): string {
  const s = process.env["SESSION_SECRET"];
  if (!s) {
    if (process.env["NODE_ENV"] === "production") {
      throw new Error(
        "SESSION_SECRET environment variable is required in production. " +
          "Set a high-entropy random string to enable token signing.",
      );
    }
    return "dev-fallback-session-secret";
  }
  return s;
}

function b64url(input: Buffer | string): string {
  return (typeof input === "string" ? Buffer.from(input) : input)
    .toString("base64")
    .replace(/=+$/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}

function fromB64url(s: string): Buffer {
  const padded = s.replace(/-/g, "+").replace(/_/g, "/");
  return Buffer.from(padded, "base64");
}

export function signToken(userId: string): string {
  const payload = { sub: userId, exp: Date.now() + TOKEN_TTL_MS };
  const body = b64url(JSON.stringify(payload));
  const sig = b64url(createHmac("sha256", secret()).update(body).digest());
  return `${body}.${sig}`;
}

export function verifyToken(token: string): { sub: string; exp: number } | null {
  if (!token || typeof token !== "string" || !token.includes(".")) return null;
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  const expected = b64url(createHmac("sha256", secret()).update(body).digest());
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  let payload: { sub?: string; exp?: number };
  try {
    payload = JSON.parse(fromB64url(body).toString("utf8"));
  } catch {
    return null;
  }
  if (!payload.sub || !payload.exp || payload.exp < Date.now()) return null;
  return { sub: payload.sub, exp: payload.exp };
}

export function readToken(req: Request): string | null {
  const header = req.header("authorization") || "";
  const match = header.match(/^Bearer\s+(.+)$/i);
  if (match) return match[1].trim();
  const direct = req.header("x-auth-token");
  return direct ? direct.trim() : null;
}

export function getRequestUser(req: Request): User | null {
  const token = readToken(req);
  if (!token) return null;
  const data = verifyToken(token);
  if (!data) return null;
  return findUserById(data.sub) ?? null;
}

export function requireUser(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  const user = getRequestUser(req);
  if (!user) {
    res.status(401).json({ error: "Authentication required" });
    return;
  }
  (req as Request & { user: User }).user = user;
  next();
}
