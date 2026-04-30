import { useState } from "react";
import { Link, useLocation, useSearch } from "wouter";
import { motion } from "framer-motion";
import { useAuth } from "@/lib/auth";

function safeRedirect(raw: string | null): string {
  if (!raw) return "/account";
  // Only allow same-app paths
  if (!raw.startsWith("/") || raw.startsWith("//")) return "/account";
  return raw;
}

export default function LoginPage() {
  const { login, loading } = useAuth();
  const [, navigate] = useLocation();
  const search = useSearch();
  const redirect = safeRedirect(new URLSearchParams(search).get("redirect"));
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await login({ email: email.trim(), password });
      navigate(redirect);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not sign in.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="min-h-screen pt-32 pb-20 px-6 bg-background flex justify-center">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6 }}
        className="w-full max-w-md"
      >
        <p className="text-[10px] uppercase tracking-[0.3em] text-foreground/50 mb-3">
          Account
        </p>
        <h1 className="font-serif text-4xl md:text-5xl mb-8">Welcome back</h1>

        <form onSubmit={onSubmit} className="space-y-5" noValidate>
          <div>
            <label className="block text-xs uppercase tracking-[0.2em] mb-2">
              Email
            </label>
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full border border-foreground/20 bg-transparent px-4 py-3 outline-none focus:border-foreground"
              placeholder="you@example.com"
            />
          </div>
          <div>
            <label className="block text-xs uppercase tracking-[0.2em] mb-2">
              Password
            </label>
            <input
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full border border-foreground/20 bg-transparent px-4 py-3 outline-none focus:border-foreground"
              placeholder="••••••••"
            />
          </div>

          {error && (
            <p className="text-sm text-red-600" role="alert">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting || loading}
            className="w-full bg-foreground text-background py-3.5 text-xs uppercase tracking-[0.25em] hover:opacity-90 disabled:opacity-50"
          >
            {submitting ? "Signing in…" : "Sign in"}
          </button>
        </form>

        <p className="mt-8 text-sm text-foreground/60">
          New to Dreamline?{" "}
          <Link href="/signup" className="underline hover:opacity-70">
            Create an account
          </Link>
        </p>
      </motion.div>
    </main>
  );
}
