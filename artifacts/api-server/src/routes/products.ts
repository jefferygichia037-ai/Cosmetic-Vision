import { Router, type IRouter } from "express";
import {
  listProducts,
  getProduct,
  createProduct,
  updateProduct,
  deleteProduct,
  saveImageFromDataUrl,
  type ProductInput,
} from "../lib/products";
import { adminGuard } from "../lib/admin-guard";

const router: IRouter = Router();

const MAX_IMAGES_PER_PRODUCT = 8;

// Public: list all products
router.get("/products", (_req, res) => {
  res.json({ products: listProducts() });
});

// Public: get one product by id
router.get("/products/:id", (req, res) => {
  const product = getProduct(String(req.params.id));
  if (!product) return res.status(404).json({ error: "Product not found" });
  res.json({ product });
});

// Admin: upload a single image (returns the public URL).
// Lets the multi-image admin UI upload files one-by-one and then save the
// product with a final `images` array of URLs in a single request.
router.post("/products/upload", adminGuard, (req, res) => {
  const body = (req.body || {}) as { dataUrl?: unknown };
  const dataUrl = typeof body.dataUrl === "string" ? body.dataUrl : "";
  if (!dataUrl) return res.status(400).json({ error: "dataUrl is required" });
  try {
    const saved = saveImageFromDataUrl(dataUrl);
    res.status(201).json({ url: saved.url, filename: saved.filename });
  } catch (e) {
    res
      .status(400)
      .json({ error: e instanceof Error ? e.message : "Image upload failed" });
  }
});

type CreateBody = Partial<ProductInput> & {
  imageDataUrl?: string;
  imageDataUrls?: string[];
};

function collectImages(body: CreateBody): {
  images?: string[];
  error?: string;
} {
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
      const saved = saveImageFromDataUrl(dataUrl);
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
router.post("/products", adminGuard, (req, res) => {
  const body = (req.body || {}) as CreateBody;
  const name = (body.name ?? "").toString().trim();
  if (!name || name.length < 2) {
    return res.status(400).json({ error: "Product name is required" });
  }
  const price = Number(body.price);
  if (!Number.isFinite(price) || price < 0) {
    return res.status(400).json({ error: "Price must be a non-negative number" });
  }
  const pcs = Number(body.pcs);
  if (!Number.isFinite(pcs) || pcs < 0) {
    return res.status(400).json({ error: "Stock (pcs) must be a non-negative number" });
  }

  const imgRes = collectImages(body);
  if (imgRes.error) return res.status(400).json({ error: imgRes.error });
  const images = imgRes.images ?? [];

  const product = createProduct({
    name,
    price,
    pcs,
    description: body.description?.trim() || undefined,
    ...(images.length > 0 ? { images } : {}),
  });
  res.status(201).json({ product });
});

// Admin: update product
router.patch("/products/:id", adminGuard, (req, res) => {
  const id = String(req.params.id);
  const existing = getProduct(id);
  if (!existing) return res.status(404).json({ error: "Product not found" });

  const body = (req.body || {}) as CreateBody;
  const patch: Partial<ProductInput> = {};
  if (body.name !== undefined) {
    const name = String(body.name).trim();
    if (name.length < 2) {
      return res.status(400).json({ error: "Product name is too short" });
    }
    patch.name = name;
  }
  if (body.price !== undefined) {
    const price = Number(body.price);
    if (!Number.isFinite(price) || price < 0) {
      return res.status(400).json({ error: "Price must be a non-negative number" });
    }
    patch.price = price;
  }
  if (body.pcs !== undefined) {
    const pcs = Number(body.pcs);
    if (!Number.isFinite(pcs) || pcs < 0) {
      return res.status(400).json({ error: "Stock (pcs) must be a non-negative number" });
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
    const imgRes = collectImages(body);
    if (imgRes.error) return res.status(400).json({ error: imgRes.error });
    if (imgRes.images && imgRes.images.length > 0) {
      patch.images = imgRes.images;
    }
  }

  const product = updateProduct(id, patch);
  res.json({ product });
});

// Admin: delete product
router.delete("/products/:id", adminGuard, (req, res) => {
  const id = String(req.params.id);
  const ok = deleteProduct(id);
  if (!ok) return res.status(404).json({ error: "Product not found" });
  res.json({ ok: true });
});

export default router;
