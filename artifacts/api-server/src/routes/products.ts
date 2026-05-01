import { Router, type IRouter, type Request, type Response, type NextFunction } from "express";
import {
  listProducts,
  getProduct,
  createProduct,
  updateProduct,
  deleteProduct,
  saveImageFromDataUrl,
  cleanupOrphanUploads,
  type ProductInput,
} from "../lib/products";
import {
  streamProductImage,
  isSafeUploadFilename,
} from "../lib/product-images";
import { adminGuard } from "../lib/admin-guard";

const router: IRouter = Router();

const MAX_IMAGES_PER_PRODUCT = 8;

// tiny helper so async handlers' rejections become Express errors instead of
// unhandled promise rejections.
function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>,
) {
  return (req: Request, res: Response, next: NextFunction): void => {
    fn(req, res, next).catch(next);
  };
}

// Public: list all products
router.get(
  "/products",
  asyncHandler(async (_req, res) => {
    res.json({ products: await listProducts() });
  }),
);

// Public: get one product by id
router.get(
  "/products/:id",
  asyncHandler(async (req, res) => {
    const product = await getProduct(String(req.params.id));
    if (!product) {
      res.status(404).json({ error: "Product not found" });
      return;
    }
    res.json({ product });
  }),
);

// Public: stream an uploaded product image from object storage. Replaces
// the old `express.static(UPLOADS_DIR, ...)` mount now that uploads live in
// GCS instead of the local filesystem.
//
// ACL note: product images are intentionally PUBLIC. They are rendered on the
// public storefront (FeaturedProducts, product grids) and have no per-user
// access controls. Filename is strictly validated to prevent path traversal,
// but no auth check is performed on read. If a future product requires
// gated images (e.g. unreleased SKUs), wire ACL metadata + a check here.
router.get(
  "/uploads/products/:filename",
  asyncHandler(async (req, res) => {
    const filename = String(req.params.filename || "");
    if (!isSafeUploadFilename(filename)) {
      res.status(404).end();
      return;
    }
    try {
      await streamProductImage(filename, res);
    } catch (err) {
      req.log?.error({ err, filename }, "Failed to stream product image");
      if (!res.headersSent) res.status(500).end();
    }
  }),
);

// Admin: upload a single image (returns the public URL).
// Lets the multi-image admin UI upload files one-by-one and then save the
// product with a final `images` array of URLs in a single request.
router.post(
  "/products/upload",
  adminGuard,
  asyncHandler(async (req, res) => {
    const body = (req.body || {}) as { dataUrl?: unknown };
    const dataUrl = typeof body.dataUrl === "string" ? body.dataUrl : "";
    if (!dataUrl) {
      res.status(400).json({ error: "dataUrl is required" });
      return;
    }
    try {
      const saved = await saveImageFromDataUrl(dataUrl);
      res.status(201).json({ url: saved.url, filename: saved.filename });
    } catch (e) {
      res
        .status(400)
        .json({ error: e instanceof Error ? e.message : "Image upload failed" });
    }
  }),
);

// Admin: bulk image upload. Accepts a list of files; for each file, looks up
// the product whose current `image` (cover) URL has the same basename (case-
// insensitive, extension-stripped) and replaces that product's cover image
// with the newly uploaded object-storage URL. Other images on the product are
// preserved (the new URL becomes images[0]).
//
// Use case: the admin has 60+ products whose initial image paths are
// placeholders like "/products/body_peeling_pad.png" and they want to drop
// 60 real photos in one go and have them auto-matched by filename.
//
// Body: { files: [{ filename: string, dataUrl: string }] }
// Response: { results: [{ filename, matched, productId?, productName?, newUrl?, error? }] }
function basenameKey(path: string): string {
  // Strip any directory, query/hash, decode URI, then drop the extension.
  let p = path;
  try {
    p = decodeURIComponent(p);
  } catch {
    /* not URI-encoded */
  }
  const noQuery = p.split(/[?#]/)[0] ?? p;
  const base = noQuery.split(/[/\\]/).pop() ?? noQuery;
  const dot = base.lastIndexOf(".");
  const stem = (dot > 0 ? base.slice(0, dot) : base).trim().toLowerCase();
  // Drop stems that are only dots/whitespace — they're not meaningful keys
  // and would otherwise create accidental matches.
  if (!stem || /^[.\s]+$/.test(stem)) return "";
  return stem;
}

type BulkUploadFile = { filename?: unknown; dataUrl?: unknown };
type BulkUploadResult = {
  filename: string;
  matched: boolean;
  productId?: string;
  productName?: string;
  newUrl?: string;
  error?: string;
};

const BULK_MAX_FILES = 100;

router.post(
  "/products/bulk-image-upload",
  adminGuard,
  asyncHandler(async (req, res) => {
    const body = (req.body || {}) as { files?: unknown };
    if (!Array.isArray(body.files) || body.files.length === 0) {
      res.status(400).json({ error: "files[] is required" });
      return;
    }
    if (body.files.length > BULK_MAX_FILES) {
      res
        .status(400)
        .json({ error: `Too many files in one batch (max ${BULK_MAX_FILES}).` });
      return;
    }

    // Snapshot the catalog ONCE; build a lookup table keyed by the basename of
    // the current cover image. If two products collide on the same basename we
    // record only the first and report the rest as unmatched-by-conflict.
    const products = await listProducts();
    const byKey = new Map<string, { id: string; name: string; images: string[] }>();
    const conflicts = new Set<string>();
    for (const p of products) {
      const cover = p.image || p.images[0] || "";
      if (!cover) continue;
      const key = basenameKey(cover);
      if (!key) continue;
      if (byKey.has(key)) {
        conflicts.add(key);
        continue;
      }
      byKey.set(key, { id: p.id, name: p.name, images: p.images });
    }

    const results: BulkUploadResult[] = [];
    // Track which target basename keys have already been processed in this
    // request. The first file claiming a key is processed; later duplicates
    // are reported as skipped so a client can't accidentally update the same
    // product multiple times in a single batch.
    const claimedKeys = new Set<string>();

    for (const raw of body.files as BulkUploadFile[]) {
      const filename =
        typeof raw?.filename === "string" ? raw.filename.trim() : "";
      const dataUrl = typeof raw?.dataUrl === "string" ? raw.dataUrl : "";
      if (!filename || !dataUrl) {
        results.push({
          filename: filename || "(unnamed)",
          matched: false,
          error: "Missing filename or dataUrl",
        });
        continue;
      }
      const key = basenameKey(filename);
      if (!key) {
        results.push({ filename, matched: false, error: "Invalid filename" });
        continue;
      }
      if (conflicts.has(key)) {
        results.push({
          filename,
          matched: false,
          error: "Multiple products share this filename — match is ambiguous.",
        });
        continue;
      }
      const target = byKey.get(key);
      if (!target) {
        results.push({
          filename,
          matched: false,
          error: "No product has a matching image filename.",
        });
        continue;
      }
      if (claimedKeys.has(key)) {
        results.push({
          filename,
          matched: false,
          error: "Another file in this batch already targets this product.",
        });
        continue;
      }
      claimedKeys.add(key);

      // Upload to object storage.
      let newUrl: string;
      try {
        const saved = await saveImageFromDataUrl(dataUrl);
        newUrl = saved.url;
      } catch (e) {
        results.push({
          filename,
          matched: true,
          productId: target.id,
          productName: target.name,
          error: e instanceof Error ? e.message : "Upload failed",
        });
        continue;
      }

      // Replace cover (preserve other images on the product, dedupe).
      const nextImages = [
        newUrl,
        ...target.images.filter((u) => u !== newUrl),
      ];

      try {
        const updated = await updateProduct(target.id, { images: nextImages });
        if (!updated) throw new Error("Product disappeared mid-update.");
        // Keep the in-memory snapshot aligned in case two files target the
        // same product (rare; we'd then preserve the prior new image as #2).
        target.images = updated.images;
        results.push({
          filename,
          matched: true,
          productId: target.id,
          productName: target.name,
          newUrl,
        });
      } catch (e) {
        // DB failed: roll back the orphan upload we just made.
        await cleanupOrphanUploads([newUrl]);
        results.push({
          filename,
          matched: true,
          productId: target.id,
          productName: target.name,
          error: e instanceof Error ? e.message : "Update failed",
        });
      }
    }

    res.status(200).json({
      results,
      summary: {
        total: results.length,
        updated: results.filter((r) => r.matched && r.newUrl).length,
        unmatched: results.filter((r) => !r.matched).length,
        failed: results.filter((r) => r.matched && r.error).length,
      },
    });
  }),
);

type CreateBody = Partial<ProductInput> & {
  imageDataUrl?: string;
  imageDataUrls?: string[];
};

async function collectImages(body: CreateBody): Promise<{
  images?: string[];
  // URLs uploaded during this request (subset of `images`). Routes use this to
  // roll back orphan objects if the subsequent DB write fails.
  uploaded?: string[];
  error?: string;
}> {
  const out: string[] = [];
  const uploaded: string[] = [];

  if (Array.isArray(body.images)) {
    for (const u of body.images) {
      if (typeof u !== "string") continue;
      const v = u.trim();
      if (v && !out.includes(v)) out.push(v);
    }
  } else if (typeof body.image === "string" && body.image.trim()) {
    out.push(body.image.trim());
  }

  // Inline base64 uploads (legacy single + new multi).
  const inline: string[] = [];
  if (typeof body.imageDataUrl === "string" && body.imageDataUrl) {
    inline.push(body.imageDataUrl);
  }
  if (Array.isArray(body.imageDataUrls)) {
    for (const u of body.imageDataUrls) {
      if (typeof u === "string" && u) inline.push(u);
    }
  }
  for (const dataUrl of inline) {
    try {
      const saved = await saveImageFromDataUrl(dataUrl);
      uploaded.push(saved.url);
      if (!out.includes(saved.url)) out.push(saved.url);
    } catch (e) {
      // One inline upload failed: clean up any earlier successful uploads in
      // this same request so we don't leak orphans.
      await cleanupOrphanUploads(uploaded);
      return { error: e instanceof Error ? e.message : "Image upload failed" };
    }
  }

  if (out.length > MAX_IMAGES_PER_PRODUCT) {
    await cleanupOrphanUploads(uploaded);
    return { error: `A product can have at most ${MAX_IMAGES_PER_PRODUCT} images.` };
  }
  return { images: out, uploaded };
}

// Admin: create product
router.post(
  "/products",
  adminGuard,
  asyncHandler(async (req, res) => {
    const body = (req.body || {}) as CreateBody;
    const name = (body.name ?? "").toString().trim();
    if (!name || name.length < 2) {
      res.status(400).json({ error: "Product name is required" });
      return;
    }
    const price = Number(body.price);
    if (!Number.isFinite(price) || price < 0) {
      res.status(400).json({ error: "Price must be a non-negative number" });
      return;
    }
    const pcs = Number(body.pcs);
    if (!Number.isFinite(pcs) || pcs < 0) {
      res
        .status(400)
        .json({ error: "Stock (pcs) must be a non-negative number" });
      return;
    }

    const imgRes = await collectImages(body);
    if (imgRes.error) {
      res.status(400).json({ error: imgRes.error });
      return;
    }
    const images = imgRes.images ?? [];
    const uploaded = imgRes.uploaded ?? [];

    try {
      const product = await createProduct({
        name,
        price,
        pcs,
        description: body.description?.trim() || undefined,
        ...(images.length > 0 ? { images } : {}),
      });
      res.status(201).json({ product });
    } catch (err) {
      // DB insert failed after we already uploaded inline images — roll those
      // uploads back so they don't leak as orphan objects in storage.
      await cleanupOrphanUploads(uploaded);
      throw err;
    }
  }),
);

// Admin: bulk-create products from a parsed spreadsheet (CSV / XLSX).
// Body: { products: [{ name, price, pcs, description? }] }
// Image association is intentionally out of scope — admins use the existing
// /products/bulk-image-upload flow afterwards to attach photos by filename.
//
// Each row is validated independently; one bad row never blocks the others.
// Response: { results: [{ index, ok, product?, error? }], summary }
const BULK_CREATE_MAX_ROWS = 500;

type BulkCreateRow = {
  name?: unknown;
  price?: unknown;
  pcs?: unknown;
  description?: unknown;
};

router.post(
  "/products/bulk-create",
  adminGuard,
  asyncHandler(async (req, res) => {
    const body = (req.body || {}) as { products?: unknown };
    if (!Array.isArray(body.products) || body.products.length === 0) {
      res.status(400).json({ error: "products[] is required" });
      return;
    }
    if (body.products.length > BULK_CREATE_MAX_ROWS) {
      res.status(400).json({
        error: `Too many rows in one batch (max ${BULK_CREATE_MAX_ROWS}).`,
      });
      return;
    }

    type Result = {
      index: number;
      ok: boolean;
      product?: unknown;
      error?: string;
      rowName?: string;
    };
    const results: Result[] = [];

    // Snapshot existing product names once so we can reject case-insensitive
    // duplicates without making the client trust its own (possibly stale)
    // snapshot. Names are normalised the same way on both sides.
    const existingNames = new Set<string>();
    for (const p of await listProducts()) {
      existingNames.add(p.name.trim().toLowerCase());
    }
    // Track names already created during this request so a single batch
    // doesn't slip duplicates past us.
    const seenInBatch = new Set<string>();

    for (let i = 0; i < body.products.length; i += 1) {
      const raw = body.products[i] as BulkCreateRow;
      const rowName =
        typeof raw?.name === "string" ? raw.name.trim() : String(raw?.name ?? "");
      const name = rowName;
      if (!name || name.length < 2) {
        results.push({
          index: i,
          ok: false,
          error: "Name is required (at least 2 characters).",
          rowName,
        });
        continue;
      }
      const price = Number(raw?.price);
      if (!Number.isFinite(price) || price < 0) {
        results.push({
          index: i,
          ok: false,
          error: "Price must be a non-negative number.",
          rowName,
        });
        continue;
      }
      const pcs = Number(raw?.pcs);
      if (!Number.isFinite(pcs) || pcs < 0) {
        results.push({
          index: i,
          ok: false,
          error: "Stock (pcs) must be a non-negative number.",
          rowName,
        });
        continue;
      }

      const nameKey = name.toLowerCase();
      if (existingNames.has(nameKey)) {
        results.push({
          index: i,
          ok: false,
          error: "A product with this name already exists.",
          rowName,
        });
        continue;
      }
      if (seenInBatch.has(nameKey)) {
        results.push({
          index: i,
          ok: false,
          error: "Duplicate name in this import.",
          rowName,
        });
        continue;
      }

      const description =
        typeof raw?.description === "string" && raw.description.trim()
          ? raw.description.trim()
          : undefined;

      try {
        const product = await createProduct({
          name,
          price: Math.round(price),
          pcs: Math.round(pcs),
          description,
        });
        seenInBatch.add(nameKey);
        results.push({ index: i, ok: true, product, rowName });
      } catch (e) {
        results.push({
          index: i,
          ok: false,
          error: e instanceof Error ? e.message : "Create failed",
          rowName,
        });
      }
    }

    res.status(200).json({
      results,
      summary: {
        total: results.length,
        created: results.filter((r) => r.ok).length,
        failed: results.filter((r) => !r.ok).length,
      },
    });
  }),
);

// Admin: update product
router.patch(
  "/products/:id",
  adminGuard,
  asyncHandler(async (req, res) => {
    const id = String(req.params.id);
    const existing = await getProduct(id);
    if (!existing) {
      res.status(404).json({ error: "Product not found" });
      return;
    }

    const body = (req.body || {}) as CreateBody;
    const patch: Partial<ProductInput> = {};
    if (body.name !== undefined) {
      const name = String(body.name).trim();
      if (name.length < 2) {
        res.status(400).json({ error: "Product name is too short" });
        return;
      }
      patch.name = name;
    }
    if (body.price !== undefined) {
      const price = Number(body.price);
      if (!Number.isFinite(price) || price < 0) {
        res.status(400).json({ error: "Price must be a non-negative number" });
        return;
      }
      patch.price = price;
    }
    if (body.pcs !== undefined) {
      const pcs = Number(body.pcs);
      if (!Number.isFinite(pcs) || pcs < 0) {
        res
          .status(400)
          .json({ error: "Stock (pcs) must be a non-negative number" });
        return;
      }
      patch.pcs = pcs;
    }
    if (body.description !== undefined) {
      patch.description = String(body.description);
    }

    const hasAnyImageField =
      body.images !== undefined ||
      body.image !== undefined ||
      body.imageDataUrl !== undefined ||
      body.imageDataUrls !== undefined;
    let uploaded: string[] = [];
    if (hasAnyImageField) {
      const imgRes = await collectImages(body);
      if (imgRes.error) {
        res.status(400).json({ error: imgRes.error });
        return;
      }
      if (imgRes.images && imgRes.images.length > 0) {
        patch.images = imgRes.images;
      }
      uploaded = imgRes.uploaded ?? [];
    }

    try {
      const product = await updateProduct(id, patch);
      res.json({ product });
    } catch (err) {
      // DB update failed after we already uploaded inline images — roll those
      // uploads back so they don't leak as orphan objects in storage.
      await cleanupOrphanUploads(uploaded);
      throw err;
    }
  }),
);

// Admin: delete product
router.delete(
  "/products/:id",
  adminGuard,
  asyncHandler(async (req, res) => {
    const id = String(req.params.id);
    const ok = await deleteProduct(id);
    if (!ok) {
      res.status(404).json({ error: "Product not found" });
      return;
    }
    res.json({ ok: true });
  }),
);

export default router;
