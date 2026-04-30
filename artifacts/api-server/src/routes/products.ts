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

// Public: list all products
router.get("/products", (_req, res) => {
  res.json({ products: listProducts() });
});

// Public: get one product by id
router.get("/products/:id", (req, res) => {
  const product = getProduct(req.params.id);
  if (!product) return res.status(404).json({ error: "Product not found" });
  res.json({ product });
});

type CreateBody = Partial<ProductInput> & { imageDataUrl?: string };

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

  let image = body.image?.trim() || undefined;
  if (body.imageDataUrl) {
    try {
      const saved = saveImageFromDataUrl(body.imageDataUrl);
      image = saved.url;
    } catch (e) {
      return res
        .status(400)
        .json({ error: e instanceof Error ? e.message : "Image upload failed" });
    }
  }

  const product = createProduct({
    name,
    price,
    pcs,
    description: body.description?.trim() || undefined,
    ...(image ? { image } : {}),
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

  if (body.imageDataUrl) {
    try {
      const saved = saveImageFromDataUrl(body.imageDataUrl, existing.id);
      patch.image = saved.url;
    } catch (e) {
      return res
        .status(400)
        .json({ error: e instanceof Error ? e.message : "Image upload failed" });
    }
  } else if (body.image !== undefined) {
    const img = String(body.image).trim();
    if (img) patch.image = img;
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
