import { Router, type IRouter, type Request, type Response, type NextFunction } from "express";
import {
  listProducts,
  getProduct,
  createProduct,
  updateProduct,
  deleteProduct,
  saveImageFromDataUrl,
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

type CreateBody = Partial<ProductInput> & {
  imageDataUrl?: string;
  imageDataUrls?: string[];
};

async function collectImages(body: CreateBody): Promise<{
  images?: string[];
  error?: string;
}> {
  const out: string[] = [];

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
      if (!out.includes(saved.url)) out.push(saved.url);
    } catch (e) {
      return { error: e instanceof Error ? e.message : "Image upload failed" };
    }
  }

  if (out.length > MAX_IMAGES_PER_PRODUCT) {
    return { error: `A product can have at most ${MAX_IMAGES_PER_PRODUCT} images.` };
  }
  return { images: out };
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

    const product = await createProduct({
      name,
      price,
      pcs,
      description: body.description?.trim() || undefined,
      ...(images.length > 0 ? { images } : {}),
    });
    res.status(201).json({ product });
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
    if (hasAnyImageField) {
      const imgRes = await collectImages(body);
      if (imgRes.error) {
        res.status(400).json({ error: imgRes.error });
        return;
      }
      if (imgRes.images && imgRes.images.length > 0) {
        patch.images = imgRes.images;
      }
    }

    const product = await updateProduct(id, patch);
    res.json({ product });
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
