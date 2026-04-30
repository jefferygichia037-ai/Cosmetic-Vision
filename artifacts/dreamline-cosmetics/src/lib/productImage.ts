/**
 * Resolve a product image reference into a URL the browser can load.
 *
 * Handles three sources:
 *  - Absolute URLs ("https://…")               → unchanged
 *  - API server uploads ("/api/uploads/…")     → unchanged (proxied through)
 *  - Vite public assets ("/products/foo.png"
 *    or "products/foo.png")                    → prefixed with the artifact's
 *                                                BASE_URL so the path stays
 *                                                correct under any preview
 *                                                or production prefix.
 */
export function resolveProductImage(image: string | undefined | null): string {
  const baseUrl = import.meta.env.BASE_URL.replace(/\/$/, "");
  const fallback = `${baseUrl}/products/product_1.png`;
  if (!image) return fallback;
  if (image.startsWith("http://") || image.startsWith("https://")) return image;
  if (image.startsWith("/api/")) return image;
  if (image.startsWith("/")) return `${baseUrl}${image}`;
  return `${baseUrl}/${image}`;
}
