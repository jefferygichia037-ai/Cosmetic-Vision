import type { Response } from "express";
import { randomBytes } from "crypto";
import { pipeline } from "node:stream/promises";
import { objectStorageClient } from "./objectStorage";

export const UPLOADS_URL_PREFIX = "/api/uploads/products";

const SAFE_FILENAME_RE = /^[A-Za-z0-9._-]{1,128}$/;

const EXT_BY_MIME: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
};

export function isSafeUploadFilename(name: string): boolean {
  if (typeof name !== "string") return false;
  if (!SAFE_FILENAME_RE.test(name)) return false;
  if (name === "." || name === "..") return false;
  if (name.includes("/") || name.includes("\\")) return false;
  return true;
}

function parseObjectPath(path: string): { bucketName: string; objectName: string } {
  let p = path;
  if (!p.startsWith("/")) p = `/${p}`;
  const parts = p.split("/").filter(Boolean);
  if (parts.length < 1) {
    throw new Error("Invalid PRIVATE_OBJECT_DIR: must include a bucket name");
  }
  const bucketName = parts[0];
  const dirPrefix = parts.slice(1).join("/");
  return { bucketName, objectName: dirPrefix };
}

function getProductsBucketAndPrefix(): { bucketName: string; prefix: string } {
  const dir = process.env["PRIVATE_OBJECT_DIR"];
  if (!dir) {
    throw new Error(
      "PRIVATE_OBJECT_DIR is not set. Provision Object Storage first.",
    );
  }
  const { bucketName, objectName } = parseObjectPath(dir);
  const prefix = objectName ? `${objectName}/products` : "products";
  return { bucketName, prefix };
}

function gcsObjectName(filename: string): string {
  const { prefix } = getProductsBucketAndPrefix();
  return `${prefix}/${filename}`;
}

function getBucket() {
  const { bucketName } = getProductsBucketAndPrefix();
  return objectStorageClient.bucket(bucketName);
}

export interface UploadedImage {
  url: string;
  filename: string;
}

export async function uploadProductImage(
  buffer: Buffer,
  contentType: string,
): Promise<UploadedImage> {
  const ct = (contentType || "").toLowerCase();
  const ext = EXT_BY_MIME[ct];
  if (!ext) {
    throw new Error(
      "Unsupported image type. Allowed: JPEG, PNG, WebP, GIF.",
    );
  }
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new Error("Image is empty");
  }

  const id = randomBytes(8).toString("hex");
  const ts = Date.now();
  const filename = `${id}_${ts}.${ext}`;
  if (!isSafeUploadFilename(filename)) {
    throw new Error("Generated filename failed safety check");
  }

  const bucket = getBucket();
  const file = bucket.file(gcsObjectName(filename));
  await file.save(buffer, {
    contentType: ct,
    resumable: false,
    metadata: { cacheControl: "public, max-age=31536000, immutable" },
  });

  return {
    filename,
    url: `${UPLOADS_URL_PREFIX}/${filename}`,
  };
}

export async function deleteProductImage(filename: string): Promise<void> {
  if (!isSafeUploadFilename(filename)) return;
  const bucket = getBucket();
  const file = bucket.file(gcsObjectName(filename));
  try {
    await file.delete({ ignoreNotFound: true });
  } catch {
    // best-effort cleanup
  }
}

export async function streamProductImage(
  filename: string,
  res: Response,
): Promise<void> {
  if (!isSafeUploadFilename(filename)) {
    res.status(404).end();
    return;
  }
  const bucket = getBucket();
  const file = bucket.file(gcsObjectName(filename));

  const [exists] = await file.exists();
  if (!exists) {
    res.status(404).end();
    return;
  }

  const [metadata] = await file.getMetadata();
  res.setHeader(
    "Content-Type",
    (metadata.contentType as string) || "application/octet-stream",
  );
  if (metadata.size) {
    res.setHeader("Content-Length", String(metadata.size));
  }
  res.setHeader("Cache-Control", "public, max-age=2592000, immutable");

  // Use stream pipeline so client disconnects / errors propagate cleanly and
  // we don't leak the GCS read stream or leave a hung promise.
  try {
    await pipeline(file.createReadStream(), res);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException | undefined)?.code;
    // Client closed the connection mid-stream — not an error worth surfacing.
    if (code === "ERR_STREAM_PREMATURE_CLOSE" || code === "ECONNRESET") return;
    throw err;
  }
}
