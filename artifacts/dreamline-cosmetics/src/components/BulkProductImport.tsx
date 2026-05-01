import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  FileSpreadsheet,
  Loader2,
  Upload,
  X,
} from "lucide-react";
import { api, type ApiProduct, type BulkCreateResult } from "@/lib/api";

type Props = {
  token: string | null;
  existingProducts: ApiProduct[];
  onClose: () => void;
  onComplete: (created: ApiProduct[]) => void;
};

const MAX_ROWS = 500;
const MAX_FILE_BYTES = 5 * 1024 * 1024;
const ACCEPT = ".csv,.tsv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

type ParsedRow = {
  index: number;
  name: string;
  price: number | null;
  pcs: number | null;
  description: string;
  duplicateOfExisting: boolean;
  duplicateInBatch: boolean;
  status: "pending" | "creating" | "created" | "failed" | "skipped";
  message?: string;
};

function normaliseHeader(s: string): string {
  return s.toLowerCase().replace(/[\s_\-]+/g, "");
}

function pickColumnIndex(
  header: string[],
  candidates: string[],
): number {
  const norm = header.map(normaliseHeader);
  for (const c of candidates) {
    const i = norm.indexOf(normaliseHeader(c));
    if (i >= 0) return i;
  }
  return -1;
}

function parseNumber(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === "") return null;
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : null;
  const cleaned = String(raw)
    .replace(/[, ]/g, "")
    .replace(/(?:ksh|kes|usd|eur|gbp|\$|€|£)/gi, "")
    .trim();
  if (!cleaned) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

function rowsFromMatrix(matrix: unknown[][]): {
  rows: Omit<ParsedRow, "duplicateOfExisting" | "duplicateInBatch" | "status" | "message">[];
  error?: string;
} {
  if (!matrix.length) return { rows: [], error: "The file appears to be empty." };
  const header = matrix[0]!.map((c) => String(c ?? "").trim());
  if (!header.some((h) => h.length > 0)) {
    return { rows: [], error: "The first row must contain column headers." };
  }
  const nameIdx = pickColumnIndex(header, ["name", "product", "title"]);
  const priceIdx = pickColumnIndex(header, ["price", "cost", "amount"]);
  const pcsIdx = pickColumnIndex(header, ["pcs", "stock", "qty", "quantity", "inventory"]);
  const descIdx = pickColumnIndex(header, ["description", "desc", "details", "notes"]);

  const missing: string[] = [];
  if (nameIdx < 0) missing.push("name");
  if (priceIdx < 0) missing.push("price");
  if (pcsIdx < 0) missing.push("pcs");
  if (missing.length) {
    return {
      rows: [],
      error: `Missing required column(s): ${missing.join(", ")}. Found: ${header.filter(Boolean).join(", ") || "(none)"}.`,
    };
  }

  const rows: Omit<ParsedRow, "duplicateOfExisting" | "duplicateInBatch" | "status" | "message">[] = [];
  for (let r = 1; r < matrix.length; r += 1) {
    const cells = matrix[r] ?? [];
    const name = String(cells[nameIdx] ?? "").trim();
    const priceRaw = cells[priceIdx];
    const pcsRaw = cells[pcsIdx];
    const description = descIdx >= 0 ? String(cells[descIdx] ?? "").trim() : "";
    if (!name && !priceRaw && !pcsRaw && !description) continue;
    rows.push({
      index: r,
      name,
      price: parseNumber(priceRaw),
      pcs: parseNumber(pcsRaw),
      description,
    });
  }
  return { rows };
}

async function parseFile(file: File): Promise<{ matrix: unknown[][]; sheetName?: string; error?: string }> {
  if (file.size > MAX_FILE_BYTES) {
    return { matrix: [], error: `File is too large (max ${Math.round(MAX_FILE_BYTES / (1024 * 1024))} MB).` };
  }
  const lowerName = file.name.toLowerCase();
  const isCsvOrTsv = lowerName.endsWith(".csv") || lowerName.endsWith(".tsv") || file.type === "text/csv";
  try {
    if (isCsvOrTsv) {
      const text = await file.text();
      const Papa = (await import("papaparse")).default;
      const result = Papa.parse<unknown[]>(text, { header: false, skipEmptyLines: true });
      if (result.errors.length && !result.data.length) {
        return { matrix: [], error: result.errors[0]?.message ?? "Could not parse CSV file." };
      }
      return { matrix: result.data };
    }
    const ExcelJS = await import("exceljs");
    const buf = await file.arrayBuffer();
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buf);
    const worksheet = workbook.worksheets[0];
    if (!worksheet) return { matrix: [], error: "No sheet found in the file." };
    const matrix: unknown[][] = [];
    worksheet.eachRow({ includeEmpty: false }, (row) => {
      matrix.push((row.values as unknown[]).slice(1));
    });
    return { matrix, sheetName: worksheet.name };
  } catch (e) {
    return {
      matrix: [],
      error: `Could not read file: ${e instanceof Error ? e.message : "unknown error"}`,
    };
  }
}

async function parseCsvText(text: string): Promise<unknown[][]> {
  const Papa = (await import("papaparse")).default;
  const result = Papa.parse<unknown[]>(text, { header: false, skipEmptyLines: true });
  return result.data;
}

const SAMPLE_CSV = `name,price,pcs,description
Hydra Glow Serum,1850,12,Lightweight serum with niacinamide and hyaluronic acid
Centella Calming Toner,1450,18,Soothing toner for sensitive, reactive skin
Snail Mucin Repair Cream,2400,9,`;

export function BulkProductImport({
  token,
  existingProducts,
  onClose,
  onComplete,
}: Props) {
  const [tab, setTab] = useState<"file" | "paste">("file");
  const [pasted, setPasted] = useState("");
  const [rows, setRows] = useState<ParsedRow[]>([]);
  const [parseError, setParseError] = useState<string | null>(null);
  const [parsing, setParsing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [topError, setTopError] = useState<string | null>(null);
  const [sourceLabel, setSourceLabel] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const existingNames = useMemo(() => {
    const m = new Set<string>();
    for (const p of existingProducts) m.add(p.name.trim().toLowerCase());
    return m;
  }, [existingProducts]);

  const enrich = (
    base: Omit<ParsedRow, "duplicateOfExisting" | "duplicateInBatch" | "status" | "message">[],
  ): ParsedRow[] => {
    const seen = new Map<string, number>();
    return base.map((r) => {
      const key = r.name.trim().toLowerCase();
      const dupBatch = key ? (seen.get(key) ?? 0) > 0 : false;
      if (key) seen.set(key, (seen.get(key) ?? 0) + 1);
      return {
        ...r,
        duplicateOfExisting: !!key && existingNames.has(key),
        duplicateInBatch: dupBatch,
        status: "pending" as const,
      };
    });
  };

  const reset = () => {
    setRows([]);
    setParseError(null);
    setSourceLabel(null);
    setTopError(null);
  };

  const ingestMatrix = (matrix: unknown[][], label: string) => {
    const { rows: base, error } = rowsFromMatrix(matrix);
    if (error) {
      setRows([]);
      setParseError(error);
      setSourceLabel(label);
      return;
    }
    if (!base.length) {
      setRows([]);
      setParseError("No data rows found below the header.");
      setSourceLabel(label);
      return;
    }
    if (base.length > MAX_ROWS) {
      setRows([]);
      setParseError(`Too many rows (${base.length}). Max ${MAX_ROWS} per import.`);
      setSourceLabel(label);
      return;
    }
    setParseError(null);
    setSourceLabel(label);
    setRows(enrich(base));
  };

  const handleFile = async (file: File) => {
    setParsing(true);
    setTopError(null);
    try {
      const { matrix, sheetName, error } = await parseFile(file);
      if (error) {
        setRows([]);
        setParseError(error);
        setSourceLabel(file.name);
      } else {
        ingestMatrix(matrix, `${file.name}${sheetName ? ` · ${sheetName}` : ""}`);
      }
    } finally {
      setParsing(false);
    }
  };

  const handleParsePaste = async () => {
    setParsing(true);
    setTopError(null);
    try {
      const text = pasted.trim();
      if (!text) {
        setRows([]);
        setParseError("Paste some CSV first.");
        setSourceLabel(null);
        return;
      }
      const matrix = await parseCsvText(text);
      ingestMatrix(matrix, "Pasted CSV");
    } catch (e) {
      setRows([]);
      setParseError(e instanceof Error ? e.message : "Could not parse pasted text.");
    } finally {
      setParsing(false);
    }
  };

  const submit = async () => {
    const payload = rows
      .filter(
        (r) =>
          r.name.length >= 2 &&
          r.price !== null &&
          r.price >= 0 &&
          r.pcs !== null &&
          r.pcs >= 0 &&
          !r.duplicateInBatch &&
          !r.duplicateOfExisting,
      )
      .map((r) => ({
        name: r.name,
        price: r.price as number,
        pcs: r.pcs as number,
        description: r.description || undefined,
        _index: r.index,
      }));

    if (!payload.length) {
      setTopError("No valid rows to import. Fix the issues below first.");
      return;
    }

    setSubmitting(true);
    setTopError(null);

    setRows((prev) =>
      prev.map((r) =>
        payload.some((p) => p._index === r.index)
          ? { ...r, status: "creating" }
          : { ...r, status: r.status === "pending" ? "skipped" : r.status, message: r.message ?? skipReason(r) },
      ),
    );

    try {
      const res = await api.bulkCreateProducts(
        payload.map(({ _index, ...rest }) => rest),
        token,
      );
      const created: ApiProduct[] = [];
      const updates = new Map<number, BulkCreateResult>();
      res.results.forEach((r, i) => {
        const localIndex = payload[i]?._index;
        if (localIndex !== undefined) updates.set(localIndex, r);
        if (r.ok && r.product) created.push(r.product);
      });
      setRows((prev) =>
        prev.map((r) => {
          const u = updates.get(r.index);
          if (!u) return r;
          return u.ok
            ? { ...r, status: "created", message: undefined }
            : { ...r, status: "failed", message: u.error ?? "Failed" };
        }),
      );
      if (created.length > 0) onComplete(created);
    } catch (e) {
      setRows((prev) =>
        prev.map((r) =>
          r.status === "creating"
            ? { ...r, status: "failed", message: e instanceof Error ? e.message : "Request failed" }
            : r,
        ),
      );
      setTopError(e instanceof Error ? e.message : "Request failed");
    } finally {
      setSubmitting(false);
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !submitting) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, submitting]);

  const summary = useMemo(() => {
    let ready = 0;
    let skip = 0;
    let created = 0;
    let failed = 0;
    for (const r of rows) {
      if (r.status === "created") created += 1;
      else if (r.status === "failed") failed += 1;
      else if (
        r.name.length >= 2 &&
        r.price !== null &&
        r.price >= 0 &&
        r.pcs !== null &&
        r.pcs >= 0 &&
        !r.duplicateInBatch &&
        !r.duplicateOfExisting
      ) {
        ready += 1;
      } else {
        skip += 1;
      }
    }
    return { ready, skip, created, failed, total: rows.length };
  }, [rows]);

  const allDone =
    rows.length > 0 &&
    !submitting &&
    rows.every((r) => r.status === "created" || r.status === "failed" || r.status === "skipped");

  return (
    <div
      className="fixed inset-0 z-[95] bg-black/60 backdrop-blur-sm flex items-stretch md:items-center justify-center md:p-6"
      onClick={() => !submitting && onClose()}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="bulk-import-title"
        className="relative bg-background w-full md:max-w-3xl md:max-h-[92vh] overflow-y-auto shadow-2xl border border-border"
      >
        <div className="sticky top-0 z-10 bg-background px-6 py-4 border-b border-border flex items-center justify-between">
          <div>
            <p className="text-[10px] uppercase tracking-[0.3em] text-primary">
              Import products
            </p>
            <h3
              id="bulk-import-title"
              className="font-serif text-xl text-foreground"
            >
              Add a CSV or Excel sheet of products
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
            Required columns: <code className="font-mono text-foreground">name</code>,{" "}
            <code className="font-mono text-foreground">price</code>,{" "}
            <code className="font-mono text-foreground">pcs</code>. Optional:{" "}
            <code className="font-mono text-foreground">description</code>. The first
            row must be a header. Up to {MAX_ROWS} rows per import. After importing,
            use <em>Bulk upload images</em> to attach photos by filename.
          </div>

          <div className="flex items-center gap-2 text-[11px] uppercase tracking-[0.2em]">
            <button
              type="button"
              onClick={() => setTab("file")}
              className={`px-3 py-1.5 border ${
                tab === "file"
                  ? "border-foreground bg-foreground text-background"
                  : "border-border text-muted-foreground hover:text-foreground"
              }`}
            >
              Upload file
            </button>
            <button
              type="button"
              onClick={() => setTab("paste")}
              className={`px-3 py-1.5 border ${
                tab === "paste"
                  ? "border-foreground bg-foreground text-background"
                  : "border-border text-muted-foreground hover:text-foreground"
              }`}
            >
              Paste CSV
            </button>
          </div>

          {tab === "file" ? (
            <label
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(false);
                const f = e.dataTransfer.files?.[0];
                if (f) void handleFile(f);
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
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleFile(f);
                  if (fileRef.current) fileRef.current.value = "";
                }}
              />
              {parsing ? (
                <Loader2 className="w-7 h-7 mx-auto text-muted-foreground animate-spin" />
              ) : (
                <Upload className="w-7 h-7 mx-auto text-muted-foreground" />
              )}
              <p className="text-sm text-foreground mt-3">
                Drop a .csv or .xlsx file here or{" "}
                <span className="underline">click to browse</span>
              </p>
              <p className="text-xs text-muted-foreground mt-1">
                CSV, TSV, or XLSX · up to 5 MB
              </p>
            </label>
          ) : (
            <div className="space-y-3">
              <textarea
                value={pasted}
                onChange={(e) => setPasted(e.target.value)}
                spellCheck={false}
                rows={8}
                placeholder={SAMPLE_CSV}
                className="w-full font-mono text-xs px-3 py-2 border border-border bg-background text-foreground focus:outline-none focus:border-foreground resize-y"
              />
              <div className="flex items-center justify-between text-xs">
                <button
                  type="button"
                  onClick={() => setPasted(SAMPLE_CSV)}
                  className="underline text-muted-foreground hover:text-foreground"
                >
                  Use sample
                </button>
                <button
                  type="button"
                  onClick={() => void handleParsePaste()}
                  disabled={parsing || !pasted.trim()}
                  className="px-4 py-2 bg-foreground text-background uppercase tracking-[0.2em] text-[11px] disabled:opacity-50"
                >
                  {parsing ? "Parsing…" : "Parse"}
                </button>
              </div>
            </div>
          )}

          {sourceLabel && (
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <FileSpreadsheet className="w-4 h-4" />
              <span>{sourceLabel}</span>
              <button
                type="button"
                onClick={reset}
                disabled={submitting}
                className="ml-auto underline hover:text-foreground disabled:opacity-50"
              >
                Clear
              </button>
            </div>
          )}

          {parseError && (
            <div className="text-sm text-red-700 bg-red-50 border border-red-200 px-3 py-2">
              {parseError}
            </div>
          )}

          {topError && (
            <div className="text-sm text-red-700 bg-red-50 border border-red-200 px-3 py-2">
              {topError}
            </div>
          )}

          {rows.length > 0 && (
            <>
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <Pill tone="ok">{summary.ready} ready</Pill>
                <Pill tone="warn">{summary.skip} skipped</Pill>
                {summary.created > 0 && (
                  <Pill tone="ok">{summary.created} created</Pill>
                )}
                {summary.failed > 0 && (
                  <Pill tone="bad">{summary.failed} failed</Pill>
                )}
                <span className="text-muted-foreground ml-auto">
                  {rows.length} total
                </span>
              </div>

              <div className="border border-border max-h-[40vh] overflow-y-auto">
                <table className="w-full text-sm">
                  <thead className="sticky top-0 bg-muted/40 text-[10px] uppercase tracking-[0.2em] text-muted-foreground">
                    <tr>
                      <th className="text-left px-3 py-2 w-8"></th>
                      <th className="text-left px-3 py-2">Name</th>
                      <th className="text-right px-3 py-2 w-24">Price</th>
                      <th className="text-right px-3 py-2 w-20">Pcs</th>
                      <th className="text-left px-3 py-2 w-40">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => {
                      const issue = skipReason(r);
                      return (
                        <tr key={r.index} className="border-t border-border align-top">
                          <td className="px-3 py-2">
                            <RowStatusIcon row={r} />
                          </td>
                          <td className="px-3 py-2 text-foreground">
                            <div className="font-medium">
                              {r.name || (
                                <span className="italic text-muted-foreground">
                                  (missing)
                                </span>
                              )}
                            </div>
                            {r.description && (
                              <div className="text-xs text-muted-foreground mt-0.5 line-clamp-2">
                                {r.description}
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums">
                            {r.price === null ? (
                              <span className="text-red-600">—</span>
                            ) : (
                              `KSh ${Math.round(r.price).toLocaleString()}`
                            )}
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums">
                            {r.pcs === null ? (
                              <span className="text-red-600">—</span>
                            ) : (
                              Math.round(r.pcs).toLocaleString()
                            )}
                          </td>
                          <td className="px-3 py-2 text-xs text-muted-foreground">
                            {r.status === "created" && (
                              <span className="text-emerald-700">Created</span>
                            )}
                            {r.status === "failed" && (
                              <span className="text-red-700">
                                {r.message ?? "Failed"}
                              </span>
                            )}
                            {r.status === "creating" && (
                              <span className="text-foreground">Creating…</span>
                            )}
                            {(r.status === "pending" || r.status === "skipped") &&
                              issue && (
                                <span
                                  className={
                                    r.status === "skipped"
                                      ? "text-amber-700"
                                      : "text-amber-700"
                                  }
                                >
                                  {issue}
                                </span>
                              )}
                            {r.status === "pending" && !issue && (
                              <span className="text-emerald-700">Ready</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>

        <div className="sticky bottom-0 bg-background border-t border-border px-6 py-4 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="px-4 py-2 text-[11px] uppercase tracking-[0.2em] text-muted-foreground hover:text-foreground disabled:opacity-50"
          >
            {allDone ? "Close" : "Cancel"}
          </button>
          <button
            type="button"
            onClick={() => void submit()}
            disabled={submitting || summary.ready === 0}
            className="px-5 py-2 bg-foreground text-background uppercase tracking-[0.2em] text-[11px] inline-flex items-center gap-2 disabled:opacity-50"
          >
            {submitting && <Loader2 className="w-3 h-3 animate-spin" />}
            {submitting
              ? "Importing…"
              : summary.created > 0
                ? `Import ${summary.ready} more`
                : `Import ${summary.ready} product${summary.ready === 1 ? "" : "s"}`}
          </button>
        </div>
      </div>
    </div>
  );
}

function skipReason(r: ParsedRow): string | undefined {
  if (!r.name || r.name.length < 2) return "Name missing";
  if (r.price === null) return "Price missing or invalid";
  if (r.price < 0) return "Price must be ≥ 0";
  if (r.pcs === null) return "Pcs missing or invalid";
  if (r.pcs < 0) return "Pcs must be ≥ 0";
  if (r.duplicateInBatch) return "Duplicate name in this import";
  if (r.duplicateOfExisting) return "A product with this name already exists";
  return undefined;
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

function RowStatusIcon({ row }: { row: ParsedRow }) {
  if (row.status === "creating") {
    return <Loader2 className="w-4 h-4 text-muted-foreground animate-spin" />;
  }
  if (row.status === "created") {
    return <CheckCircle2 className="w-4 h-4 text-emerald-600" />;
  }
  if (row.status === "failed") {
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
  const issue = skipReason(row);
  if (issue) {
    return (
      <span title={issue} className="inline-flex">
        <AlertCircle className="w-4 h-4 text-amber-600" aria-label={issue} />
      </span>
    );
  }
  return <CheckCircle2 className="w-4 h-4 text-emerald-600" />;
}
