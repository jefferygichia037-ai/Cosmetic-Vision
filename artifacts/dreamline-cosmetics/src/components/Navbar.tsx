import { useState } from "react";
import { motion } from "framer-motion";
import { Link, useLocation } from "wouter";
import { ShoppingBag, Menu, User, Heart } from "lucide-react";
import { useCart } from "@/lib/cart";
import { useWishlist } from "@/lib/wishlist";
import { useAuth } from "@/lib/auth";
import { SideMenu } from "@/components/SideMenu";

export function Navbar() {
  const { count, open } = useCart();
  const wishlist = useWishlist();
  const { user } = useAuth();
  const [, navigate] = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);

  const handleScroll = (id: string) => (e: React.MouseEvent) => {
    e.preventDefault();
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth" });
  };

  return (
    <>
      <motion.nav
        initial={{ opacity: 0, y: -20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 1, delay: 0.5 }}
        className="fixed top-0 left-0 w-full z-50 px-6 py-6 mix-blend-difference text-white"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-6">
            <button
              type="button"
              onClick={() => setMenuOpen(true)}
              className="p-2 hover:opacity-70 transition-opacity"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="hidden md:flex gap-6 text-sm uppercase tracking-[0.15em]">
              <a
                href="#shop"
                onClick={handleScroll("shop")}
                className="hover:opacity-70 transition-opacity"
              >
                Shop
              </a>
              <a
                href="#story"
                onClick={handleScroll("story")}
                className="hover:opacity-70 transition-opacity"
              >
                Story
              </a>
              <a
                href="#contact"
                onClick={handleScroll("contact")}
                className="hover:opacity-70 transition-opacity"
              >
                Contact
              </a>
            </div>
          </div>

          <Link
            href="/"
            className="font-serif tracking-widest uppercase font-semibold text-[35px]"
          >
            ksdreamline
          </Link>

          <div className="flex items-center gap-4 md:gap-6">
            <button
              type="button"
              onClick={() => navigate(user ? "/account" : "/login")}
              className="p-2 hover:opacity-70 transition-opacity flex items-center gap-2"
              aria-label={user ? "My account" : "Sign in"}
            >
              <User className="w-5 h-5" />
              {user && (
                <span className="hidden md:inline text-xs uppercase tracking-[0.15em]">
                  {user.name.split(" ")[0]}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={wishlist.open}
              aria-label="Open wishlist"
              className="relative p-2 hover:opacity-70 transition-opacity"
            >
              <Heart className="w-5 h-5" />
              {wishlist.count > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-white text-black text-[10px] font-semibold flex items-center justify-center">
                  {wishlist.count}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={open}
              aria-label="Open cart"
              className="relative p-2 hover:opacity-70 transition-opacity"
            >
              <ShoppingBag className="w-5 h-5" />
              {count > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-white text-black text-[10px] font-semibold flex items-center justify-center">
                  {count}
                </span>
              )}
            </button>
          </div>
        </div>
      </motion.nav>
      <SideMenu open={menuOpen} onClose={() => setMenuOpen(false)} />
    </>
  );
}
