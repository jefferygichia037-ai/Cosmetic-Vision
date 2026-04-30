import { useEffect } from "react";
import { Link, useLocation } from "wouter";
import { motion, AnimatePresence } from "framer-motion";
import { X, Instagram, MessageCircle, MapPin, LogOut, Lock } from "lucide-react";
import { BUSINESS, whatsappLink } from "@/lib/business";
import { useAuth } from "@/lib/auth";

type Props = {
  open: boolean;
  onClose: () => void;
};

export function SideMenu({ open, onClose }: Props) {
  const [, navigate] = useLocation();
  const { user, logout } = useAuth();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open, onClose]);

  const goSection = (id: string) => {
    onClose();
    if (window.location.pathname !== (import.meta.env.BASE_URL || "/")) {
      navigate("/");
      setTimeout(
        () => document.getElementById(id)?.scrollIntoView({ behavior: "smooth" }),
        200,
      );
    } else {
      setTimeout(
        () => document.getElementById(id)?.scrollIntoView({ behavior: "smooth" }),
        50,
      );
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.25 }}
            className="fixed inset-0 z-[60] bg-black/60 backdrop-blur-sm"
            onClick={onClose}
            aria-hidden="true"
          />
          <motion.aside
            initial={{ x: "-100%" }}
            animate={{ x: 0 }}
            exit={{ x: "-100%" }}
            transition={{ type: "tween", duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
            className="fixed top-0 left-0 z-[70] h-full w-[88%] max-w-md bg-white text-black shadow-2xl flex flex-col"
            role="dialog"
            aria-label="Main menu"
          >
            <div className="flex items-center justify-between px-6 py-5 border-b border-black/10">
              <span className="font-serif tracking-widest uppercase text-xl">
                ksdreamline
              </span>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close menu"
                className="p-2 hover:opacity-60"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <nav className="flex-1 overflow-y-auto px-6 py-8 space-y-8">
              <div className="space-y-3">
                <p className="text-[10px] uppercase tracking-[0.25em] text-black/40">
                  Explore
                </p>
                <button
                  onClick={() => goSection("shop")}
                  className="block text-left w-full font-serif text-3xl tracking-tight hover:opacity-60"
                >
                  Shop
                </button>
                <button
                  onClick={() => goSection("story")}
                  className="block text-left w-full font-serif text-3xl tracking-tight hover:opacity-60"
                >
                  Story
                </button>
                <button
                  onClick={() => goSection("contact")}
                  className="block text-left w-full font-serif text-3xl tracking-tight hover:opacity-60"
                >
                  Contact
                </button>
                <Link
                  href="/checkout"
                  onClick={onClose}
                  className="block font-serif text-3xl tracking-tight hover:opacity-60"
                >
                  Checkout
                </Link>
              </div>

              <div className="space-y-3 border-t border-black/10 pt-8">
                <p className="text-[10px] uppercase tracking-[0.25em] text-black/40">
                  Account
                </p>
                {user ? (
                  <>
                    <Link
                      href="/account"
                      onClick={onClose}
                      className="block text-base hover:opacity-60"
                    >
                      Hi, {user.name.split(" ")[0]} — your account
                    </Link>
                    <button
                      onClick={() => {
                        logout();
                        onClose();
                      }}
                      className="inline-flex items-center gap-2 text-black/60 hover:text-black opacity-[1] font-extrabold text-[18px] text-center"
                    >
                      <LogOut className="w-4 h-4" /> Sign out
                    </button>
                  </>
                ) : (
                  <>
                    <Link
                      href="/login"
                      onClick={onClose}
                      className="block text-base hover:opacity-60"
                    >
                      Sign in
                    </Link>
                    <Link
                      href="/signup"
                      onClick={onClose}
                      className="block text-base hover:opacity-60"
                    >
                      Create an account
                    </Link>
                  </>
                )}
                <Link
                  href={user?.isAdmin ? "/admin" : "/login?redirect=/admin"}
                  onClick={onClose}
                  className="inline-flex items-center gap-2 text-sm text-black/60 hover:text-black pt-2 bg-[transparent] opacity-[0]"
                >
                  <Lock className="w-4 h-4" /> Admin
                </Link>
              </div>

              <div className="space-y-3 border-t border-black/10 pt-8">
                <p className="text-[10px] uppercase tracking-[0.25em] text-black/40">
                  Reach us
                </p>
                <a
                  href={whatsappLink(`Hi ${BUSINESS.name}`)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-3 text-sm hover:opacity-60"
                >
                  <MessageCircle className="w-4 h-4" /> WhatsApp{" "}
                  {BUSINESS.whatsappDisplay}
                </a>
                <a
                  href={BUSINESS.instagramUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-3 text-sm hover:opacity-60"
                >
                  <Instagram className="w-4 h-4" /> {BUSINESS.instagram}
                </a>
                <a
                  href={BUSINESS.tiktokUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-3 text-sm hover:opacity-60"
                >
                  <span className="w-4 h-4 inline-flex items-center justify-center text-xs font-bold">
                    TT
                  </span>
                  TikTok {BUSINESS.tiktok}
                </a>
                <div className="flex items-start gap-3 text-sm text-black/70 pt-2">
                  <MapPin className="w-4 h-4 mt-0.5" />
                  <span>
                    {BUSINESS.address.line1}
                    <br />
                    {BUSINESS.address.line2}
                    <br />
                    {BUSINESS.address.city}
                  </span>
                </div>
              </div>
            </nav>

            <div className="px-6 py-5 border-t border-black/10 text-[11px] uppercase tracking-[0.25em] text-black/40">
              Paybill {BUSINESS.paybill} · Acct {BUSINESS.accountNumber}
            </div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}
