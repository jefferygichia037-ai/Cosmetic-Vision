import { useEffect, useState } from "react";
import { Link, useLocation } from "wouter";
import { motion } from "framer-motion";
import { ShieldCheck, ArrowRight } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { api, type ApiOrder } from "@/lib/api";
import { formatKES, BUSINESS } from "@/lib/business";

function statusBadge(status: ApiOrder["status"]) {
  const map: Record<ApiOrder["status"], { label: string; cls: string }> = {
    pending: { label: "Pending", cls: "bg-yellow-100 text-yellow-900" },
    awaiting_payment: {
      label: "Awaiting payment",
      cls: "bg-amber-100 text-amber-900",
    },
    paid: { label: "Paid", cls: "bg-emerald-100 text-emerald-900" },
    failed: { label: "Failed", cls: "bg-red-100 text-red-900" },
    cancelled: { label: "Cancelled", cls: "bg-gray-200 text-gray-700" },
  };
  const v = map[status];
  return (
    <span
      className={`inline-block text-[10px] uppercase tracking-[0.18em] px-2 py-1 rounded ${v.cls}`}
    >
      {v.label}
    </span>
  );
}

export default function AccountPage() {
  const { user, token, loading, logout } = useAuth();
  const [, navigate] = useLocation();
  const [orders, setOrders] = useState<ApiOrder[]>([]);
  const [loadingOrders, setLoadingOrders] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (loading) return;
    if (!token) {
      navigate("/login");
    }
  }, [loading, token, navigate]);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    setLoadingOrders(true);
    api
      .myOrders(token)
      .then((r) => {
        if (!cancelled) setOrders(r.orders);
      })
      .catch((err) => {
        if (!cancelled)
          setError(err instanceof Error ? err.message : "Could not load orders");
      })
      .finally(() => {
        if (!cancelled) setLoadingOrders(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  if (loading || !user) {
    return (
      <main className="min-h-screen pt-32 pb-20 px-6 flex justify-center">
        <p className="text-foreground/50 text-sm">Loading your account…</p>
      </main>
    );
  }

  return (
    <main className="min-h-screen pt-32 pb-24 px-6 bg-background">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6 }}
        className="max-w-4xl mx-auto"
      >
        <p className="text-[10px] uppercase tracking-[0.3em] text-foreground/50 mb-3">
          Account
        </p>
        <div className="flex flex-wrap items-end justify-between gap-4 mb-12">
          <h1 className="font-serif text-4xl md:text-5xl">
            Hello, {user.name.split(" ")[0]}
          </h1>
          <button
            onClick={() => {
              logout();
              navigate("/");
            }}
            className="text-xs uppercase tracking-[0.2em] underline hover:opacity-70"
          >
            Sign out
          </button>
        </div>

        {user.isAdmin && (
          <section className="mb-10">
            <div className="border border-foreground bg-foreground text-background p-6 md:p-8 flex flex-col md:flex-row md:items-center md:justify-between gap-5">
              <div className="flex items-start gap-4">
                <div className="shrink-0 mt-1 border border-background/30 p-2">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-[10px] uppercase tracking-[0.3em] opacity-70 mb-2">
                    Admin access
                  </p>
                  <h2 className="font-serif text-2xl md:text-3xl leading-tight mb-1">
                    Manage products, orders &amp; metrics
                  </h2>
                  <p className="text-sm opacity-80 max-w-xl">
                    You're signed in with admin rights. Open the cockpit to add
                    or edit products, watch live orders, and see investor
                    metrics.
                  </p>
                </div>
              </div>
              <Link
                href="/admin"
                className="inline-flex items-center justify-center gap-2 bg-background text-foreground px-6 py-3 text-xs uppercase tracking-[0.25em] hover:opacity-90 transition-opacity"
              >
                Open admin
                <ArrowRight className="w-3 h-3" />
              </Link>
            </div>
          </section>
        )}

        <section className="grid md:grid-cols-2 gap-6 mb-14">
          <div className="border border-foreground/10 p-6">
            <p className="text-[10px] uppercase tracking-[0.25em] text-foreground/50 mb-3">
              Profile
            </p>
            <p className="text-lg font-serif">{user.name}</p>
            <p className="text-sm text-foreground/70 mt-1">{user.email}</p>
            {user.phone && (
              <p className="text-sm text-foreground/70 mt-1">{user.phone}</p>
            )}
            <p className="text-xs text-foreground/40 mt-3">
              Member since{" "}
              {new Date(user.createdAt).toLocaleDateString(undefined, {
                month: "long",
                year: "numeric",
              })}
            </p>
          </div>
          <div className="border border-foreground/10 p-6">
            <p className="text-[10px] uppercase tracking-[0.25em] text-foreground/50 mb-3">
              Quick links
            </p>
            <ul className="space-y-2 text-sm">
              <li>
                <Link href="/" className="underline hover:opacity-70">
                  Browse the collection
                </Link>
              </li>
              <li>
                <Link href="/checkout" className="underline hover:opacity-70">
                  Go to checkout
                </Link>
              </li>
              <li>
                <a
                  href={BUSINESS.tiktokUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline hover:opacity-70"
                >
                  Watch on TikTok
                </a>
              </li>
            </ul>
          </div>
        </section>

        <section>
          <div className="flex items-center justify-between mb-6">
            <h2 className="font-serif text-2xl">Your orders</h2>
            {loadingOrders && (
              <span className="text-xs text-foreground/50">Loading…</span>
            )}
          </div>

          {error && (
            <p className="text-sm text-red-600 mb-4" role="alert">
              {error}
            </p>
          )}

          {!loadingOrders && orders.length === 0 ? (
            <div className="border border-dashed border-foreground/20 p-10 text-center">
              <p className="text-foreground/60 mb-4">
                You haven't placed any orders yet.
              </p>
              <Link
                href="/"
                className="inline-block bg-foreground text-background px-6 py-3 text-xs uppercase tracking-[0.25em]"
              >
                Start shopping
              </Link>
            </div>
          ) : (
            <ul className="divide-y divide-foreground/10 border border-foreground/10">
              {orders.map((o) => (
                <li
                  key={o.id}
                  className="p-5 flex flex-wrap items-center justify-between gap-4"
                >
                  <div className="min-w-0">
                    <p className="font-mono text-xs text-foreground/50">
                      #{o.id.slice(-8).toUpperCase()}
                    </p>
                    <p className="text-sm mt-1 truncate">
                      {o.items.length} item
                      {o.items.length === 1 ? "" : "s"} · {o.delivery.zoneName}
                    </p>
                    <p className="text-xs text-foreground/40 mt-1">
                      {new Date(o.createdAt).toLocaleString()}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-serif text-lg">{formatKES(o.total)}</p>
                    <div className="mt-1">{statusBadge(o.status)}</div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </motion.div>
    </main>
  );
}
