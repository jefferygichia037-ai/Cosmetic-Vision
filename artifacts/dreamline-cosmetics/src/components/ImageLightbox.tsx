import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { X, ChevronLeft, ChevronRight } from "lucide-react";

type Props = {
  images: string[];
  initialIndex?: number;
  alt?: string;
  onClose: () => void;
};

/**
 * Fullscreen image viewer styled like Jumia: a centered 16:9 frame, a thumbnail
 * strip, prev/next controls, and close on X / Esc / backdrop click.
 *
 * Sits above ProductModal (z-[80]) at z-[100]. Uses capture-phase keyboard
 * handling so Esc / Arrow keys don't bubble to the underlying modal.
 */
export function ImageLightbox({
  images,
  initialIndex = 0,
  alt = "",
  onClose,
}: Props) {
  const safeImages = images.filter(Boolean);
  const startIdx = Math.min(
    Math.max(0, initialIndex),
    Math.max(0, safeImages.length - 1),
  );
  const [index, setIndex] = useState(startIdx);

  useEffect(() => {
    if (safeImages.length === 0) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      } else if (e.key === "ArrowRight") {
        e.stopPropagation();
        setIndex((i) => (i + 1) % safeImages.length);
      } else if (e.key === "ArrowLeft") {
        e.stopPropagation();
        setIndex((i) => (i - 1 + safeImages.length) % safeImages.length);
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [safeImages.length, onClose]);

  if (safeImages.length === 0) return null;

  const current = safeImages[index]!;
  const hasMany = safeImages.length > 1;

  return (
    <AnimatePresence>
      <motion.div
        key="lightbox-backdrop"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.18 }}
        className="fixed inset-0 z-[100] bg-black/95 flex flex-col"
        onClick={onClose}
        role="dialog"
        aria-modal="true"
        aria-label="Product image viewer"
      >
        <div
          className="flex items-center justify-end px-4 py-3"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onClose();
            }}
            aria-label="Close image viewer"
            className="w-11 h-11 inline-flex items-center justify-center rounded-full bg-white/10 hover:bg-white/20 text-white"
          >
            <X className="w-6 h-6" />
          </button>
        </div>

        <div
          className="flex-1 flex items-center justify-center px-4 sm:px-8"
          onClick={(e) => e.stopPropagation()}
        >
          <div
            className="relative w-full max-w-[1200px]"
            style={{ aspectRatio: "16 / 9", maxHeight: "min(82vh, 100%)" }}
          >
            <motion.img
              key={current}
              src={current}
              alt={alt}
              draggable={false}
              initial={{ opacity: 0.4 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.18 }}
              className="absolute inset-0 w-full h-full object-contain select-none"
            />

            {hasMany && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    setIndex(
                      (i) => (i - 1 + safeImages.length) % safeImages.length,
                    )
                  }
                  aria-label="Previous image"
                  className="absolute left-2 sm:-left-4 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center backdrop-blur"
                >
                  <ChevronLeft className="w-6 h-6" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setIndex((i) => (i + 1) % safeImages.length)
                  }
                  aria-label="Next image"
                  className="absolute right-2 sm:-right-4 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center backdrop-blur"
                >
                  <ChevronRight className="w-6 h-6" />
                </button>
                <div className="absolute top-3 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-white/15 text-white text-xs tracking-wide">
                  {index + 1} / {safeImages.length}
                </div>
              </>
            )}
          </div>
        </div>

        {hasMany && (
          <div
            className="px-4 py-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex gap-2 overflow-x-auto justify-center">
              {safeImages.map((src, i) => (
                <button
                  key={`${src}-${i}`}
                  type="button"
                  onClick={() => setIndex(i)}
                  aria-label={`View image ${i + 1}`}
                  className={`flex-none w-16 h-16 sm:w-20 sm:h-20 border-2 transition-opacity ${
                    i === index
                      ? "border-white opacity-100"
                      : "border-white/20 opacity-60 hover:opacity-100"
                  }`}
                >
                  <img
                    src={src}
                    alt=""
                    className="w-full h-full object-cover bg-black"
                  />
                </button>
              ))}
            </div>
          </div>
        )}
      </motion.div>
    </AnimatePresence>
  );
}
