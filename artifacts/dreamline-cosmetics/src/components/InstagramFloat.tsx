import { motion } from "framer-motion";
import { Instagram } from "lucide-react";
import { BUSINESS } from "@/lib/business";

export function InstagramFloat() {
  return (
    <motion.a
      href={BUSINESS.instagramUrl}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`Follow us on Instagram ${BUSINESS.instagram}`}
      initial={{ opacity: 0, scale: 0 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ delay: 1.6, duration: 0.5, type: "spring" }}
      className="fixed bottom-[10.5rem] right-6 z-40 w-14 h-14 rounded-full text-white shadow-lg flex items-center justify-center hover:scale-110 transition-transform"
      style={{
        background:
          "radial-gradient(circle at 30% 110%, #fdf497 0%, #fdf497 5%, #fd5949 45%, #d6249f 60%, #285AEB 90%)",
      }}
    >
      <span className="absolute inline-flex h-full w-full rounded-full bg-pink-500/30 opacity-40 animate-ping" />
      <Instagram className="relative w-6 h-6" strokeWidth={2} />
    </motion.a>
  );
}
