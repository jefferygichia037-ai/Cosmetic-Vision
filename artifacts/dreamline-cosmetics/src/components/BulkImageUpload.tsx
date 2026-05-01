import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  HelpCircle,
  Loader2,
  Upload,
  X,
} from "lucide-react";
import { api, type ApiProduct, type BulkImageUploadResult } from "@/lib/api";
import { resolveProductImage } from "@/lib/productImage";

type Props = {
  token: string | null;
  products: ApiProduct[];
  onClose: () => void;
  onComplete: (updated: ApiProduct[]) => void;
};

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
// The API caps JSON bodies at 8 MB. Each base64-encoded byte is ~1.37x the
// raw size after JSON-string escaping, plus ~2 KB of envelope per file. We
// pack each chunk up to MAX_CHUNK_PAYLOAD_BYTES of estimated base64 weight.
// A single file may exceed this (a 5 MB image = ~6.7 MB base64) — that file
// is still sent on its own.
const MAX_CHUNK_PAYLOAD_BYTES = 6 * 1024 * 1024;

const ACCEPT = "image/png,image/jpeg,image/webp,image/gif";

function basenameKey(path: string): string {
  let p = path;
  try {
    p = decodeURIComponent(p);
  } catch {
    /* noop */
  }
  const noQuery = p.split(/[?#]/)[0] ?? p;
  const base = noQuery.split(/[/\\]/).pop() ?? noQuery;
  const dot = base.lastIndexOf(".");
  const stem = (dot > 0 ? base.slice(0, dot) : base).trim().toLowerCase();
  if (!stem || /^[.\s]+$/.test(stem)) return "";
  return stem;
}

async function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

type LocalRow = {
  file: File;
  key: string;
  match: ApiProduct | null;
  // Status during/after submit.
  status: "pending" | "uploading" | "done" | "error" | "skipped";
  message?: string;
  newUrl?: string;
};

export function BulkImageUpload({
  token,
  products,
  onClose,
  onComplete,
}: Props) {
  const [rows, setRows] = useState<LocalRow[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [overallError, setOverallError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);

  // Index products by current cover-image basename for instant client-side
  // matching. Conflicts are flagged so the user knows the auto-match will
  // skip those files.
  const { byKey, conflicts } = useMemo(() => {
    const m = new Map<string, ApiProduct>();
    const c = new Set<string>();
    for (const p of products) {
      const cover = p.image || p.images[0] || "";
      if (!cover) continue;
      const key = basenameKey(cover);
      if (!key) continue;
      if (m.has(key)) {
        c.add(key);
        continue;
      }
      m.set(key, p);
    }
    return { byKey: m, conflicts: c };
  }, [products]);

  function addFiles(picked: FileList | File[] | null) {
    if (!picked) return;
    const list = Array.from(picked);
    if (list.length === 0) return;
    setOverallError(null);
    setRows((prev) => {
      const next = [...prev];
      // Track basename keys already claimed by an existing pending row so the
      // user can't accidentally queue two files that target the same product.
      const claimed = new Set<string>();
      for (const r of prev) {
        if (r.match && r.status === "pending" && r.key) claimed.add(r.key);
      }
      for (const file of list) {
        const key = basenameKey(file.name);
        const matched = key && !conflicts.has(key) ? byKey.get(key) ?? null : null;
        let status: LocalRow["status"] = "pending";
        let message: string | undefined;
        if (file.size > MAX_IMAGE_BYTES) {
          status = "skipped";
          message = "File is larger than 5 MB.";
        } else if (!key) {
          status = "skipped";
          message = "Invalid filename.";
        } else if (conflicts.has(key)) {
          status = "skipped";
          message = "Multiple products share this filename — match is ambiguous.";
        } else if (!matched) {
          status = "skipped";
          message = "No product has a matching image filename.";
        } else if (claimed.has(key)) {
          status = "skipped";
          message = "Another file in this batch already targets this product.";
        } else {
          claimed.add(key);
        }
        next.push({ file, key, match: matched, status, message });
      }
      return next;
    });
  }

  function removeRow(idx: number) {
    setRows((r) => r.filter((_, i) => i !== idx));
  }

  function clearAll() {
    setRows([]);
    setOverallError(null);
    setDone(false);
  }

  const summary = useMemo(() => {
    const total = rows.length;
    const ready = rows.filter((r) => r.match && r.status === "pending").length;
    const skipped = rows.filter((r) => r.status === "skipped").length;
    const updated = rows.filter((r) => r.status === "done").length;
    const failed = rows.filter((r) => r.status === "error").length;
    return { total, ready, skipped, updated, failed };
  }, [rows]);

  async function handleSubmit() {
    if (submitting) return;
    setOverallError(null);

    // Pull the indexes that are actually upload-able.
    const uploadableIdx: number[] = [];
    for (let i = 0; i < rows.length; i += 1) {
      const r = rows[i]!;
      if (r.match && r.status === "pending") uploadableIdx.push(i);
    }
    if (uploadableIdx.length === 0) {
      setOverallError("No files are matched to a product.");
      return;
    }

    setSubmitting(true);
    try {
      // Mark all targeted rows as uploading.
      setRows((prev) => {
        const next = [...prev];
        for (const i of uploadableIdx) {
          next[i] = { ...next[i]!, status: "uploading" };
        }
        return next;
      });

      // Map of productId -> latest reconciled product. We seed it from props
      // and update entries as each chunk's results come back, so subsequent
      // updates against the same product (rare but possible) build on the
      // last known image array rather than the original.
      const latest = new Map<string, ApiProduct>();

      // Pack files into size-bounded chunks so we never exceed the 8 MB JSON
      // body cap. We greedily fill each chunk up to ~6 MB of base64 payload.
      let cursor = 0;
      while (cursor < uploadableIdx.length) {
        const chunkIdx: number[] = [];
        const payload: { filename: string; dataUrl: string }[] = [];
        let chunkBytes = 0;
        while (cursor < uploadableIdx.length) {
          const i = uploadableIdx[cursor]!;
          const row = rows[i]!;
          const estimated = Math.ceil(row.file.size * 1.37) + 2048;
          // Always include at least one file per chunk, even if it's bigger
          // than the soft cap (server still enforces hard 5 MB per-file).
          if (payload.length > 0 && chunkBytes + estimated > MAX_CHUNK_PAYLOAD_BYTES) {
            break;
          }
          const dataUrl = await fileToDataUrl(row.file);
          payload.push({ filename: row.file.name, dataUrl });
          chunkIdx.push(i);
          chunkBytes += estimated;
          cursor += 1;
        }

        let chunkResults: BulkImageUploadResult[];
        try {
          const res = await api.bulkUploadProductImages(payload, token);
          chunkResults = res.results;
        } catch (err) {
          // Whole chunk failed (network/server error). Mark all in the chunk
          // as failed.
          setRows((prev) => {
            const next = [...prev];
            for (const i of chunkIdx) {
              next[i] = {
                ...next[i]!,
                status: "error",
                message: err instanceof Error ? err.message : "Upload failed",
              };
            }
            return next;
          });
          continue;
        }

        // Walk through results in order — server preserves request order.
        setRows((prev) => {
          const next = [...prev];
          chunkResults.forEach((r, j) => {
            const i = chunkIdx[j];
            if (i === undefined) return;
            const row = next[i];
            if (!row) return;
            if (r.matched && r.newUrl && !r.error) {
              next[i] = {
                ...row,
                status: "done",
                newUrl: r.newUrl,
                message: r.productName ?? row.match?.name,
              };
            } else {
              next[i] = {
                ...row,
                status: "error",
                message: r.error ?? "Update failed",
              };
            }
          });
          return next;
        });

        // Track updated products so the parent can reconcile its state. Use
        // the running `latest` map so a second update against the same product
        // builds on the previously updated images, not on the stale prop.
        for (const r of chunkResults) {
          if (r.matched && r.productId && r.newUrl) {
            const base =
              latest.get(r.productId) ??
              products.find((p) => p.id === r.productId);
            if (base) {
              const nextImages = [
                r.newUrl,
                ...base.images.filter((u) => u !== r.newUrl),
              ];
              const updated: ApiProduct = {
                ...base,
                image: nextImages[0]!,
                images: nextImages,
                updatedAt: Date.now(),
              };
              latest.set(r.productId, updated);
            }
          }
        }
      }

      if (latest.size > 0) onComplete(Array.from(latest.values()));
      setDone(true);
    } catch (e) {
      setOverallError(e instanceof Error ? e.message : "Bulk upload failed");
    } finally {
      setSubmitting(false);
    }
  }

  // Esc to close (only when not mid-upload).
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape" && !submitting) onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, submitting]);

  return (
    <div
      className="fixed inset-0 z-[95] bg-black/60 backdrop-blur-sm flex items-stretch md:items-center justify-center md:p-6"
      onClick={() => !submitting && onClose()}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="bulk-upload-title"
        className="relative bg-background w-full md:max-w-3xl md:max-h-[92vh] overflow-y-auto shadow-2xl border border-border"
      >
        <div className="sticky top-0 z-10 bg-background px-6 py-4 border-b border-border flex items-center justify-between">
          <div>
            <p className="text-[10px] uppercase tracking-[0.3em] text-primary">
              Bulk image upload
            </p>
            <h3
              id="bulk-upload-title"
              className="font-serif text-xl text-foreground"
            >
              Match photos to products by filename
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Close"
            className="w-9 h-9 inline-flex items-center justify-center hover:bg-muted/40 disabled:opacity-50"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-6 py-5 space-y-5">
          <div className="text-sm text-muted-foreground leading-relaxed border border-border bg-muted/20 p-4">
            Drop in your product photos. Each filename is matched (case-
            insensitive, extension-ignored) against the current cover image
            path on every product. Example: a file named{" "}
            <code className="font-mono text-foreground">
              body_peeling_pad.jpg
            </code>{" "}
            replaces the cover for the product whose image is{" "}
            <code className="font-mono text-foreground">
              /products/body_peeling_pad.png
            </code>
            . Files that don&apos;t match any product are listed but skipped.
          </div>

          <label
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              addFiles(e.dataTransfer.files);
            }}
            className={`block border-2 border-dashed cursor-pointer transition-colors px-6 py-10 text-center ${
              dragOver
                ? "border-foreground bg-muted/30"
                : "border-border hover:border-foreground hover:bg-muted/10"
            }`}
          >
            <input
              ref={fileRef}
              type="file"
              accept={ACCEPT}
              multiple
              className="hidden"
              onChange={(e) => {
                addFiles(e.target.files);
                if (fileRef.current) fileRef.current.value = "";
              }}
            />
            <Upload className="w-7 h-7 mx-auto text-muted-foreground" />
            <p className="text-sm text-foreground mt-3">
              Drag photos here or{" "}
              <span className="underline">click to browse</span>
            </p>
            <p className="text-xs text-muted-foreground mt-1">
              PNG, JPG, WebP, or GIF · up to 5 MB each
            </p>
          </label>

          {rows.length > 0 && (
            <>
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <Pill tone="ok">{summary.ready} ready</Pill>
                <Pill tone="warn">{summary.skipped} skipped</Pill>
                {summary.updated > 0 && (
                  <Pill tone="ok">{summary.updated} updated</Pill>
                )}
                {summary.failed > 0 && (
                  <Pill tone="bad">{summary.failed} failed</Pill>
                )}
                <button
                  type="button"
                  onClick={clearAll}
                  disabled={submitting}
                  className="ml-auto text-[11px] uppercase tracking-[0.2em] underline text-muted-foreground hover:text-foreground disabled:opacity-50"
                >
                  Clear list
                </button>
              </div>

              <ul className="border border-border divide-y divide-border max-h-[40vh] overflow-y-auto">
                {rows.map((row, idx) => (
                  <li
                    key={`${row.file.name}-${idx}`}
                    className="flex items-center gap-3 px-3 py-2"
                  >
                    <div className="w-10 h-10 bg-muted/40 flex-none overflow-hidden flex items-center justify-center">
                      {row.match ? (
                        <img
                          src={resolveProductImage(
                            row.newUrl ?? row.match.image,
                          )}
                          alt=""
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <HelpCircle className="w-4 h-4 text-muted-foreground" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm text-foreground truncate font-mono">
                        {row.file.name}
                      </p>
                      <p className="text-[11px] text-muted-foreground truncate">
                        {row.match ? (
                          <>
                            → {row.match.name}{" "}
                            <span className="opacity-60">({row.match.id})</span>
                          </>
                        ) : (
                          <span className="text-amber-600">
                            {row.message ?? "no match"}
                          </span>
                        )}
                      </p>
                    </div>
                    <StatusIcon row={row} />
                    <button
                      type="button"
                      onClick={() => removeRow(idx)}
                      disabled={
                        submitting && row.status === "uploading"
                      }
                      aria-label="Remove"
                      className="w-7 h-7 inline-flex items-center justify-center text-muted-foreground hover:text-foreground disabled:opacity-30"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}

          {overallError && (
            <p className="text-sm text-destructive">{overallError}</p>
          )}

          {done && summary.failed === 0 && summary.updated > 0 && (
            <p className="text-sm text-emerald-600 inline-flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4" />
              Updated {summary.updated} product{summary.updated === 1 ? "" : "s"}.
              You can close this window.
            </p>
          )}
        </div>

        <div className="sticky bottom-0 z-10 bg-background px-6 py-4 border-t border-border flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="border border-border px-4 py-2 text-xs uppercase tracking-[0.2em] hover:bg-muted/40 disabled:opacity-50"
          >
            {done ? "Close" : "Cancel"}
          </button>
          <button
            type="button"
            onClick={() => void handleSubmit()}
            disabled={submitting || summary.ready === 0}
            className="inline-flex items-center gap-2 bg-foreground text-background px-4 py-2 text-xs uppercase tracking-[0.2em] hover:opacity-90 transition-opacity disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {submitting ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Uploading…
              </>
            ) : (
              <>
                <Upload className="w-3.5 h-3.5" />
                Upload {summary.ready} matched
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

function Pill({
  children,
  tone,
}: {
  children: React.ReactNode;
  tone: "ok" | "warn" | "bad";
}) {
  const cls =
    tone === "ok"
      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
      : tone === "warn"
        ? "bg-amber-50 text-amber-700 border-amber-200"
        : "bg-red-50 text-red-700 border-red-200";
  return (
    <span
      className={`inline-flex items-center gap-1 border px-2 py-0.5 text-[11px] uppercase tracking-[0.18em] ${cls}`}
    >
      {children}
    </span>
  );
}

function StatusIcon({ row }: { row: LocalRow }) {
  if (row.status === "uploading") {
    return <Loader2 className="w-4 h-4 text-muted-foreground animate-spin" />;
  }
  if (row.status === "done") {
    return <CheckCircle2 className="w-4 h-4 text-emerald-600" />;
  }
  if (row.status === "error") {
    return (
      <span title={row.message ?? "Failed"} className="inline-flex">
        <AlertCircle
          className="w-4 h-4 text-red-600"
          aria-label={row.message ?? "Failed"}
        />
      </span>
    );
  }
  if (row.status === "skipped") {
    return (
      <span title={row.message ?? "Skipped"} className="inline-flex">
        <AlertCircle
          className="w-4 h-4 text-amber-600"
          aria-label={row.message ?? "Skipped"}
        />
      </span>
    );
  }
  return null;
}
