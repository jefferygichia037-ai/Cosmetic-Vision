import { randomBytes, scryptSync, timingSafeEqual, randomUUID } from "node:crypto";
import { logger } from "./logger";

export type User = {
  id: string;
  name: string;
  email: string;
  phone?: string;
  passwordHash: string;
  passwordSalt: string;
  createdAt: number;
};

export type PublicUser = Omit<User, "passwordHash" | "passwordSalt"> & {
  isAdmin: boolean;
};

function adminEmails(): Set<string> {
  return new Set(
    (process.env["ADMIN_EMAILS"] || "")
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  );
}

export function isAdminEmail(email: string): boolean {
  return adminEmails().has(email.trim().toLowerCase());
}

export function isAdminUser(user: User): boolean {
  return isAdminEmail(user.email);
}

const usersById = new Map<string, User>();
const usersByEmail = new Map<string, string>();

function hashPassword(password: string, salt: string): string {
  return scryptSync(password, salt, 64).toString("hex");
}

export function publicUser(u: User): PublicUser {
  const { passwordHash, passwordSalt, ...rest } = u;
  void passwordHash;
  void passwordSalt;
  return { ...rest, isAdmin: isAdminUser(u) };
}

export function findUserByEmail(email: string): User | undefined {
  const id = usersByEmail.get(email.trim().toLowerCase());
  return id ? usersById.get(id) : undefined;
}

export function findUserById(id: string): User | undefined {
  return usersById.get(id);
}

export function createUser(input: {
  name: string;
  email: string;
  phone?: string;
  password: string;
}): User {
  const email = input.email.trim().toLowerCase();
  if (usersByEmail.has(email)) {
    throw new Error("An account with this email already exists.");
  }
  const salt = randomBytes(16).toString("hex");
  const user: User = {
    id: randomUUID(),
    name: input.name.trim(),
    email,
    phone: input.phone?.trim(),
    passwordHash: hashPassword(input.password, salt),
    passwordSalt: salt,
    createdAt: Date.now(),
  };
  usersById.set(user.id, user);
  usersByEmail.set(email, user.id);
  return user;
}

export function verifyPassword(user: User, password: string): boolean {
  const candidate = hashPassword(password, user.passwordSalt);
  const a = Buffer.from(candidate, "hex");
  const b = Buffer.from(user.passwordHash, "hex");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export function listUsers(): User[] {
  return Array.from(usersById.values());
}

export function seedAdminUsers(): void {
  const emails = adminEmails();
  if (emails.size === 0) return;

  const password = process.env["ADMIN_PASSWORD"] || "";
  if (!password) {
    logger.warn(
      "ADMIN_EMAILS is configured but ADMIN_PASSWORD is not set — admin accounts will not be seeded and cannot be logged into.",
    );
    return;
  }

  for (const email of emails) {
    if (!usersByEmail.has(email)) {
      const salt = randomBytes(16).toString("hex");
      const user: User = {
        id: randomUUID(),
        name: "Admin",
        email,
        passwordHash: hashPassword(password, salt),
        passwordSalt: salt,
        createdAt: Date.now(),
      };
      usersById.set(user.id, user);
      usersByEmail.set(email, user.id);
      logger.info({ email }, "Seeded admin account");
    }
  }
}
