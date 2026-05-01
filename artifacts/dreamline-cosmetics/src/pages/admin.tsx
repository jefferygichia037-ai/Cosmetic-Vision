import { useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "wouter";
import { ArrowLeft, Download, RefreshCw, TrendingUp, Users, ShoppingBag, Wallet, Repeat, Activity, Lock } from "lucide-react";
import { ProductsAdmin } from "@/components/ProductsAdmin";
import {
  api,
  adminEventStreamUrl,
  fetchAdminSseToken,
  type InvestorMetrics,
  type StoryResponse,
  type PitchResponse,
  type ApiOrder,
} from "@/lib/api";
import { useAuth } from "@/lib/auth";

const TOKEN_KEY = "dreamline-admin-token";

function formatKES(n: number): string {
  return "KES " + Math.round(n).toLocaleString();
}

function formatPct(n: number): string {
  return (n * 100).toFixed(1) + "%";
}

type StatProps = { label: string; value: string; sub?: string; icon: React.ReactNode };
function Stat({ label, value, sub, icon }: StatProps) {
  return (
    <div className="border border-border bg-card p-6 flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <span className="text-xs uppercase tracking-[0.2em] text-muted-foreground">
          {label}
        </span>
        <span className="text-primary opacity-70">{icon}</span>
      </div>
      <div className="font-serif text-3xl text-foreground leading-none">{value}</div>
      {sub && <div className="text-xs text-muted-foreground">{sub}</div>}
    </div>
  );
}

function GrowthRing({ score }: { score: number }) {
  const pct = Math.max(0, Math.min(100, score));
  const r = 52;
  const c = 2 * Math.PI * r;
  const dash = (pct / 100) * c;
  return (
    <div className="relative w-32 h-32">
      <svg viewBox="0 0 120 120" className="w-32 h-32 -rotate-90">
        <circle cx="60" cy="60" r={r} fill="none" stroke="currentColor" strokeOpacity="0.12" strokeWidth="6" />
        <circle
          cx="60"
          cy="60"
          r={r}
          fill="none"
          stroke="currentColor"
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray={`${dash} ${c - dash}`}
          className="text-primary"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="font-serif text-3xl text-foreground leading-none">{pct}</span>
        <span className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground mt-1">Score</span>
      </div>
    </div>
  );
}

function StageBadge({ stage }: { stage: StoryResponse["stage"] }) {
  const tone =
    stage === "EARLY"
      ? "bg-amber-100 text-amber-900 border-amber-200"
      : stage === "VALIDATED"
        ? "bg-emerald-100 text-emerald-900 border-emerald-200"
        : "bg-indigo-100 text-indigo-900 border-indigo-200";
  return (
    <span className={`inline-block text-[10px] uppercase tracking-[0.2em] border px-3 py-1 ${tone}`}>
      {stage}
    </span>
  );
}

export default function AdminPage() {
  const auth = useAuth();
  const [, navigate] = useLocation();
  const [legacyToken, setLegacyToken] = useState<string | null>(() =>
    typeof window !== "undefined" ? window.localStorage.getItem(TOKEN_KEY) : null,
  );
  // Prefer the signed-in admin user's auth token; fall back to the legacy ADMIN_TOKEN flow.
  const token = auth.user?.isAdmin ? auth.token : legacyToken;
  const [tokenInput, setTokenInput] = useState("");
  const [needsAuth, setNeedsAuth] = useState(false);

  const [metrics, setMetrics] = useState<InvestorMetrics | null>(null);
  const [story, setStory] = useState<StoryResponse | null>(null);
  const [pitch, setPitch] = useState<PitchResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refreshedAt, setRefreshedAt] = useState<number | null>(null);
  const [activity, setActivity] = useState<
    Array<{ id: string; at: number; type: string; order: ApiOrder }>
  >([]);
  const [liveStatus, setLiveStatus] = useState<"connecting" | "live" | "off">(
    "off",
  );

  async function loadAll(t: string | null) {
    setLoading(true);
    setError(null);
    try {
      const [m, s, p] = await Promise.all([
        api.getInvestorMetrics(t),
        api.getStory(t),
        api.getPitch(t),
      ]);
      setMetrics(m);
      setStory(s);
      setPitch(p);
      setNeedsAuth(false);
      setRefreshedAt(Date.now());
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Failed to load";
      if (/unauthor/i.test(msg) || /401/.test(msg)) {
        setNeedsAuth(true);
      } else {
        setError(msg);
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (auth.loading) return;
    void loadAll(token);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, auth.loading]);

  useEffect(() => {
    if (needsAuth || !token) {
      setLiveStatus("off");
      return;
    }

    let cancelled = false;
    let es: EventSource | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let retryDelay = 2000;

    const onMetrics = (e: MessageEvent) => {
      try {
        setMetrics(JSON.parse(e.data));
        setRefreshedAt(Date.now());
      } catch {
        // ignore
      }
    };
    const onOrder = (label: string) => (e: MessageEvent) => {
      try {
        const payload = JSON.parse(e.data) as {
          order: ApiOrder;
          at: number;
        };
        setActivity((prev) =>
          [
            {
              id: `${payload.order.id}-${payload.at}-${label}`,
              at: payload.at,
              type: label,
              order: payload.order,
            },
            ...prev,
          ].slice(0, 12),
        );
      } catch {
        // ignore
      }
    };

    function scheduleReconnect() {
      if (cancelled) return;
      setLiveStatus("connecting");
      retryTimer = setTimeout(() => {
        if (!cancelled) void connect();
      }, retryDelay);
      retryDelay = Math.min(retryDelay * 2, 30_000);
    }

    async function connect() {
      if (cancelled || !token) return;
      setLiveStatus("connecting");
      let sseToken: string;
      try {
        sseToken = await fetchAdminSseToken(token);
      } catch {
        if (!cancelled) scheduleReconnect();
        return;
      }
      if (cancelled) return;

      const source = new EventSource(adminEventStreamUrl(sseToken));
      es = source;

      source.onopen = () => {
        retryDelay = 2000;
        setLiveStatus("live");
      };
      source.onerror = () => {
        source.close();
        es = null;
        if (!cancelled) scheduleReconnect();
      };

      source.addEventListener("metrics", onMetrics as EventListener);
      source.addEventListener("order.created", onOrder("created") as EventListener);
      source.addEventListener("order.paid", onOrder("paid") as EventListener);
      source.addEventListener("order.updated", onOrder("updated") as EventListener);
    }

    void connect();

    return () => {
      cancelled = true;
      if (retryTimer !== null) clearTimeout(retryTimer);
      es?.close();
      setLiveStatus("off");
    };
  }, [token, needsAuth]);

  function handleSignIn(e: React.FormEvent) {
    e.preventDefault();
    const t = tokenInput.trim();
    if (!t) return;
    window.localStorage.setItem(TOKEN_KEY, t);
    setLegacyToken(t);
    setTokenInput("");
    void loadAll(t);
  }

  function handleSignOut() {
    window.localStorage.removeItem(TOKEN_KEY);
    setLegacyToken(null);
    if (auth.user?.isAdmin) auth.logout();
    setMetrics(null);
    setStory(null);
    setPitch(null);
    setNeedsAuth(true);
  }

  const pitchBlob = useMemo(() => {
    if (!pitch) return null;
    return new Blob([JSON.stringify(pitch, null, 2)], { type: "application/json" });
  }, [pitch]);

  function downloadPitch() {
    if (!pitchBlob) return;
    const url = URL.createObjectURL(pitchBlob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `dreamline-pitch-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  if (needsAuth) {
    const signedInAsNonAdmin = auth.user && !auth.user.isAdmin;
    return (
      <div className="max-w-md mx-auto px-6 py-32">
        <Link href="/" className="inline-flex items-center gap-2 text-xs uppercase tracking-[0.2em] text-muted-foreground hover:text-foreground transition-colors mb-12">
          <ArrowLeft className="w-3 h-3" /> Back to store
        </Link>
        <div className="flex items-center gap-2 mb-3">
          <Lock className="w-4 h-4 text-primary" />
          <span className="text-[10px] uppercase tracking-[0.3em] text-primary">Admins only</span>
        </div>
        <h1 className="font-serif text-4xl text-foreground mb-3">Investor Cockpit</h1>
        <p className="text-sm text-muted-foreground mb-10">
          {signedInAsNonAdmin
            ? `You're signed in as ${auth.user?.email}, which doesn't have admin access. Sign in with an admin account to continue.`
            : "Sign in with your admin account to view live business metrics and the pitch."}
        </p>

        <button
          type="button"
          onClick={() => navigate("/login?redirect=/admin")}
          className="w-full bg-foreground text-background px-6 py-3 text-xs uppercase tracking-[0.2em] hover:opacity-90 transition-opacity mb-6"
        >
          {auth.user ? "Switch account" : "Sign in"}
        </button>

        <details className="text-xs text-muted-foreground">
          <summary className="cursor-pointer hover:text-foreground">
            Use legacy admin token
          </summary>
          <form onSubmit={handleSignIn} className="space-y-3 mt-4">
            <input
              type="password"
              value={tokenInput}
              onChange={(e) => setTokenInput(e.target.value)}
              placeholder="Admin token"
              className="w-full border border-border bg-background px-4 py-3 text-sm focus:outline-none focus:border-foreground"
            />
            <button
              type="submit"
              className="w-full border border-foreground text-foreground px-6 py-3 text-xs uppercase tracking-[0.2em] hover:bg-foreground hover:text-background transition-colors"
            >
              Enter with token
            </button>
          </form>
        </details>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-6 md:px-12 py-16">
      <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-6 mb-12">
        <div>
          <Link href="/" className="inline-flex items-center gap-2 text-xs uppercase tracking-[0.2em] text-muted-foreground hover:text-foreground transition-colors mb-6">
            <ArrowLeft className="w-3 h-3" /> Back to store
          </Link>
          <span className="text-primary uppercase tracking-[0.2em] text-xs font-semibold mb-3 block">
            Investor Cockpit
          </span>
          <h1 className="font-serif text-5xl text-foreground leading-tight">
            {pitch?.company ?? "Dreamline Cosmetics"}
          </h1>
          {story && (
            <div className="flex items-center gap-3 mt-4">
              <StageBadge stage={story.stage} />
              <span className="text-sm text-muted-foreground">{story.insight}</span>
            </div>
          )}
        </div>
        <div className="flex items-center gap-3">
          <span
            className={`inline-flex items-center gap-2 text-xs uppercase tracking-[0.2em] ${
              liveStatus === "live"
                ? "text-emerald-600"
                : liveStatus === "connecting"
                  ? "text-amber-600"
                  : "text-muted-foreground"
            }`}
            title={`Live feed: ${liveStatus}`}
          >
            <span
              className={`inline-block w-2 h-2 rounded-full ${
                liveStatus === "live"
                  ? "bg-emerald-500 animate-pulse"
                  : liveStatus === "connecting"
                    ? "bg-amber-500"
                    : "bg-muted-foreground/40"
              }`}
            />
            {liveStatus === "live"
              ? "Live"
              : liveStatus === "connecting"
                ? "Connecting"
                : "Offline"}
          </span>
          {refreshedAt && (
            <span className="text-xs text-muted-foreground">
              Updated {new Date(refreshedAt).toLocaleTimeString()}
            </span>
          )}
          <button
            type="button"
            onClick={() => loadAll(token)}
            disabled={loading}
            className="inline-flex items-center gap-2 border border-border px-4 py-2 text-xs uppercase tracking-[0.2em] hover:bg-card transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-3 h-3 ${loading ? "animate-spin" : ""}`} /> Refresh
          </button>
          <button
            type="button"
            onClick={downloadPitch}
            disabled={!pitch}
            className="inline-flex items-center gap-2 bg-foreground text-background px-4 py-2 text-xs uppercase tracking-[0.2em] hover:opacity-90 transition-opacity disabled:opacity-50"
          >
            <Download className="w-3 h-3" /> Pitch JSON
          </button>
          {token && (
            <button
              type="button"
              onClick={handleSignOut}
              className="text-xs uppercase tracking-[0.2em] text-muted-foreground hover:text-foreground transition-colors"
            >
              Sign out
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="border border-destructive/40 bg-destructive/5 text-destructive text-sm px-4 py-3 mb-8">
          {error}
        </div>
      )}

      {metrics && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-3 gap-px bg-border mb-px">
            <Stat
              label="Revenue (paid)"
              value={formatKES(metrics.revenue)}
              sub={`GMV ${formatKES(metrics.grossMerchandise)}`}
              icon={<Wallet className="w-4 h-4" />}
            />
            <Stat
              label="Orders"
              value={metrics.orders.toLocaleString()}
              sub={`${metrics.paidOrders} paid`}
              icon={<ShoppingBag className="w-4 h-4" />}
            />
            <Stat
              label="Active customers"
              value={metrics.activeUsers.toLocaleString()}
              sub={`${metrics.repeatCustomers} repeat`}
              icon={<Users className="w-4 h-4" />}
            />
            <Stat
              label="Avg order value"
              value={formatKES(metrics.avgOrderValue)}
              sub="Per paid order"
              icon={<TrendingUp className="w-4 h-4" />}
            />
            <Stat
              label="Retention"
              value={formatPct(metrics.retentionRate)}
              sub="Customers w/ 2+ orders"
              icon={<Repeat className="w-4 h-4" />}
            />
            <Stat
              label="WoW growth"
              value={formatPct(metrics.weekOverWeekGrowth)}
              sub="Orders, last 7 vs prior 7"
              icon={<Activity className="w-4 h-4" />}
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 mt-12">
            <div className="border border-border bg-card p-8 flex items-center gap-8">
              <GrowthRing score={metrics.growthScore} />
              <div>
                <span className="text-xs uppercase tracking-[0.2em] text-muted-foreground block mb-2">
                  Growth Score
                </span>
                <h3 className="font-serif text-2xl text-foreground mb-2">
                  Composite traction signal
                </h3>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  Weighted blend of revenue, retention and order volume — the higher the score, the closer you are to series-ready traction.
                </p>
              </div>
            </div>

            {story && (
              <div className="border border-border bg-card p-8 lg:col-span-2">
                <span className="text-xs uppercase tracking-[0.2em] text-muted-foreground block mb-3">
                  Stage & positioning
                </span>
                <div className="flex items-center gap-3 mb-4">
                  <StageBadge stage={story.stage} />
                  <span className="font-serif text-2xl text-foreground">{story.stage === "EARLY" ? "Pre-traction" : story.stage === "VALIDATED" ? "Product-market fit" : "Scaling"}</span>
                </div>
                <p className="text-foreground leading-relaxed mb-3">{story.insight}</p>
                <p className="text-sm text-muted-foreground leading-relaxed">{story.positioning}</p>
              </div>
            )}
          </div>
        </>
      )}

      <div className="mt-16">
        <ProductsAdmin token={token} />
      </div>

      <div className="mt-16">
        <div className="flex items-end justify-between mb-6">
          <div>
            <span className="text-primary uppercase tracking-[0.2em] text-xs font-semibold mb-2 block">
              Live activity
            </span>
            <h2 className="font-serif text-3xl text-foreground">
              Real-time order feed
            </h2>
          </div>
          <span className="text-xs text-muted-foreground">
            Streams new orders &amp; payment updates as they happen
          </span>
        </div>
        <div className="border border-border bg-card">
          {activity.length === 0 ? (
            <div className="px-8 py-10 text-sm text-muted-foreground text-center">
              {liveStatus === "live"
                ? "Waiting for the next order…"
                : liveStatus === "connecting"
                  ? "Connecting to live feed…"
                  : "Live feed offline."}
            </div>
          ) : (
            <ul className="divide-y divide-border">
              {activity.map((a) => (
                <li
                  key={a.id}
                  className="px-6 py-4 flex flex-wrap items-center justify-between gap-4"
                >
                  <div className="flex items-center gap-4 min-w-0">
                    <span
                      className={`text-[10px] uppercase tracking-[0.2em] px-2 py-1 ${
                        a.type === "paid"
                          ? "bg-emerald-100 text-emerald-900"
                          : a.type === "created"
                            ? "bg-blue-100 text-blue-900"
                            : "bg-amber-100 text-amber-900"
                      }`}
                    >
                      {a.type}
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm truncate">
                        {a.order.customer.name} · {a.order.items.length} item
                        {a.order.items.length === 1 ? "" : "s"}
                      </p>
                      <p className="text-xs text-muted-foreground font-mono">
                        #{a.order.id.slice(-8).toUpperCase()} ·{" "}
                        {a.order.delivery.zoneName}
                      </p>
                    </div>
                  </div>
                  <div className="text-right">
                    <p className="font-serif text-base">
                      {formatKES(a.order.total)}
                    </p>
                    <p className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
                      {new Date(a.at).toLocaleTimeString()}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {pitch && (
        <div className="mt-16">
          <div className="flex items-end justify-between mb-8">
            <div>
              <span className="text-primary uppercase tracking-[0.2em] text-xs font-semibold mb-2 block">
                The Pitch
              </span>
              <h2 className="font-serif text-3xl text-foreground">{pitch.tagline}</h2>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-px bg-border">
            {[
              { k: "Problem", v: pitch.problem },
              { k: "Solution", v: pitch.solution },
              { k: "Why now", v: pitch.why_now },
              { k: "Market", v: pitch.market },
              { k: "Business model", v: pitch.business_model },
              { k: "Scalability", v: pitch.scalability },
            ].map((item) => (
              <div key={item.k} className="bg-card p-8">
                <span className="text-xs uppercase tracking-[0.2em] text-muted-foreground block mb-3">
                  {item.k}
                </span>
                <p className="text-foreground leading-relaxed">{item.v}</p>
              </div>
            ))}
          </div>

          {pitch.bestSellers.length > 0 && (
            <div className="border border-border bg-card mt-12">
              <div className="px-8 py-5 border-b border-border">
                <span className="text-xs uppercase tracking-[0.2em] text-muted-foreground">
                  Best sellers
                </span>
              </div>
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs uppercase tracking-[0.15em] text-muted-foreground">
                    <th className="px-8 py-3 font-normal">Product</th>
                    <th className="px-8 py-3 font-normal text-right">Units</th>
                    <th className="px-8 py-3 font-normal text-right">Revenue</th>
                  </tr>
                </thead>
                <tbody>
                  {pitch.bestSellers.map((b, i) => (
                    <tr key={i} className="border-t border-border">
                      <td className="px-8 py-4 text-foreground">{b.name}</td>
                      <td className="px-8 py-4 text-right text-muted-foreground">{b.units}</td>
                      <td className="px-8 py-4 text-right text-foreground font-medium">{formatKES(b.revenue)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="border border-border bg-foreground text-background p-10 mt-12 flex flex-col md:flex-row md:items-center md:justify-between gap-6">
            <div>
              <span className="text-xs uppercase tracking-[0.2em] opacity-70 block mb-2">The Ask</span>
              <p className="font-serif text-2xl leading-snug">{pitch.ask}</p>
            </div>
            <div className="text-sm opacity-80 space-y-1">
              <div>{pitch.contact.whatsapp}</div>
              <div>{pitch.contact.instagram}</div>
              <div>Paybill {pitch.contact.paybill} · A/C {pitch.contact.account}</div>
            </div>
          </div>
        </div>
      )}

      {loading && !metrics && (
        <div className="text-sm text-muted-foreground">Loading investor metrics…</div>
      )}
    </div>
  );
}
