import { logger } from "./logger";

function recipients(): string[] {
  return (process.env["NOTIFY_EMAILS"] || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

function fromEmail(): string {
  return process.env["NOTIFY_FROM_EMAIL"] || "ksdreamline@gmail.com";
}

export type AdminLoginEvent = {
  email: string;
  ip?: string | undefined;
  userAgent?: string | undefined;
  at: number;
};

function buildSubject(ev: AdminLoginEvent): string {
  return `Dreamline admin sign-in: ${ev.email}`;
}

function buildBody(ev: AdminLoginEvent): string {
  const when = new Date(ev.at).toUTCString();
  return [
    `An admin sign-in just happened on Dreamline Cosmetics.`,
    ``,
    `Account : ${ev.email}`,
    `Time    : ${when}`,
    `IP      : ${ev.ip ?? "unknown"}`,
    `Device  : ${ev.userAgent ?? "unknown"}`,
    ``,
    `If this wasn't you, change the admin password immediately and rotate the magic-word token (ADMIN_TOKEN).`,
  ].join("\n");
}

function encodeRfc2822(to: string, subject: string, body: string): string {
  const message = [
    `From: ${fromEmail()}`,
    `To: ${to}`,
    `Subject: ${subject}`,
    `MIME-Version: 1.0`,
    `Content-Type: text/plain; charset="UTF-8"`,
    ``,
    body,
  ].join("\r\n");
  return Buffer.from(message, "utf-8")
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

type GmailClient = {
  users: {
    messages: {
      send: (args: {
        userId: string;
        requestBody: { raw: string };
      }) => Promise<unknown>;
    };
  };
};

async function loadGmailClient(): Promise<GmailClient | null> {
  try {
    const mod = (await import("./gmail-client")) as unknown as {
      getUncachableGmailClient?: () => Promise<GmailClient | null>;
    };
    if (typeof mod.getUncachableGmailClient !== "function") return null;
    const client = await mod.getUncachableGmailClient();
    return client ?? null;
  } catch {
    return null;
  }
}

export async function notifyAdminLogin(ev: AdminLoginEvent): Promise<void> {
  const to = recipients();
  if (to.length === 0) {
    logger.warn(
      { email: ev.email },
      "NOTIFY_EMAILS not configured — skipping admin login notification",
    );
    return;
  }

  const gmail = await loadGmailClient();
  if (!gmail) {
    logger.warn(
      { email: ev.email, recipients: to },
      "Gmail integration not yet connected — admin login notification NOT sent",
    );
    return;
  }

  const subject = buildSubject(ev);
  const body = buildBody(ev);

  await Promise.allSettled(
    to.map(async (rcpt) => {
      try {
        await gmail.users.messages.send({
          userId: "me",
          requestBody: { raw: encodeRfc2822(rcpt, subject, body) },
        });
        logger.info({ rcpt, admin: ev.email }, "Sent admin login notification");
      } catch (err) {
        logger.error(
          { err, rcpt, admin: ev.email },
          "Failed to send admin login notification",
        );
      }
    }),
  );
}
