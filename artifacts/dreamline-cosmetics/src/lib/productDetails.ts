import { BUSINESS } from "./business";

export type ProductCategory =
  | "serum"
  | "cleanser"
  | "toner"
  | "sunscreen"
  | "mask"
  | "moisturizer"
  | "eye"
  | "lip"
  | "set"
  | "other";

const KEYWORDS: Array<{ cat: ProductCategory; words: string[] }> = [
  { cat: "serum", words: ["serum", "ampoule", "essence"] },
  { cat: "cleanser", words: ["cleanser", "cleansing", "foam", "wash"] },
  { cat: "toner", words: ["toner", "pad", "treatment toner"] },
  { cat: "sunscreen", words: ["sunscreen", "spf", "sun cream", "sun stick"] },
  { cat: "mask", words: ["mask", "sheet mask"] },
  { cat: "moisturizer", words: ["cream", "moisturizer", "lotion", "balm"] },
  { cat: "eye", words: ["eye"] },
  { cat: "lip", words: ["lip", "tint", "balm"] },
  { cat: "set", words: ["set", "bundle", "kit", "trio"] },
];

export function categorize(name: string): ProductCategory {
  const n = name.toLowerCase();
  for (const k of KEYWORDS) {
    if (k.words.some((w) => n.includes(w))) return k.cat;
  }
  return "other";
}

const CATEGORY_COPY: Record<ProductCategory, { intro: string; benefits: string[]; how: string }> = {
  serum: {
    intro:
      "A targeted Korean beauty serum from our curated Nairobi shelf — formulated with concentrated actives to address specific skin concerns.",
    benefits: [
      "Lightweight, fast-absorbing formula",
      "Targets concerns at a deeper layer than a moisturizer",
      "Stacks well with your existing routine",
    ],
    how: "After cleansing and toning, press a few drops into damp skin morning and night. Follow with moisturizer and SPF.",
  },
  cleanser: {
    intro:
      "Authentic K-beauty cleanser sourced for our Nairobi flagship — a gentle but effective first step in any routine.",
    benefits: [
      "Removes makeup, sunscreen and daily impurities",
      "Respects your skin barrier",
      "Suitable for daily use, AM and PM",
    ],
    how: "Massage onto wet (or dry, if oil-based) skin for 30 seconds, rinse with lukewarm water, then follow with the rest of your routine.",
  },
  toner: {
    intro:
      "A balancing Korean toner that preps your skin for everything that follows — softer, more hydrated, more receptive.",
    benefits: [
      "Restores skin's natural pH",
      "Boosts hydration before serums",
      "Gentle enough for daily use",
    ],
    how: "After cleansing, swipe across the face with a cotton pad or press in with clean palms. Follow with serum and moisturizer.",
  },
  sunscreen: {
    intro:
      "A daily Korean sunscreen — the most important skincare product you'll wear. Lightweight, comfortable, and made for everyday wear under makeup.",
    benefits: [
      "Broad-spectrum UV protection",
      "Lightweight, no white cast on most skin tones",
      "Layers smoothly under makeup",
    ],
    how: "Apply two finger-lengths as the final step of your morning routine. Reapply every 2 hours when out in the sun.",
  },
  mask: {
    intro:
      "A treatment mask for instant glow — the K-beauty self-care moment you've earned this week.",
    benefits: [
      "Concentrated actives in a single session",
      "Instant hydration boost",
      "Calms and prepares skin",
    ],
    how: "Apply to clean skin, leave on for the recommended time, remove and pat in any remaining essence. Use 1–3 times a week.",
  },
  moisturizer: {
    intro:
      "A nourishing Korean moisturizer that locks in hydration and seals your routine.",
    benefits: [
      "Locks in moisture and active ingredients",
      "Strengthens the skin barrier over time",
      "Comfortable for all-day wear",
    ],
    how: "Smooth onto cleansed, toned skin morning and night as the final cream step before SPF.",
  },
  eye: {
    intro: "A targeted eye treatment for the most delicate area of the face.",
    benefits: [
      "Brightens and de-puffs the under-eye area",
      "Hydrates without congesting fine lines",
      "Pairs well with your daily moisturizer",
    ],
    how: "Pat a rice-grain-size amount around the orbital bone morning and night. Avoid pulling the skin.",
  },
  lip: {
    intro: "A soft, comfortable lip product to finish your look.",
    benefits: [
      "Hydrating, smooth finish",
      "Buildable color and shine",
      "Stays comfortable through the day",
    ],
    how: "Apply directly to clean, exfoliated lips. Reapply throughout the day as needed.",
  },
  set: {
    intro:
      "A curated set — the easiest way to start a new routine or gift one to someone you love.",
    benefits: [
      "Hand-picked products that work together",
      "Save vs. buying individually",
      "Beautifully packaged for gifting",
    ],
    how: "Use each product as part of your daily routine. Our team can walk you through the order on WhatsApp.",
  },
  other: {
    intro:
      "Authentic Korean beauty product, sourced and stocked at our Muindi Mbingu flagship in Nairobi.",
    benefits: [
      "100% authentic, sourced for KSDreamline",
      "Reviewed by our skincare team before stocking",
      "Available for same-day Nairobi delivery",
    ],
    how: "Tap WhatsApp below for personalised usage guidance from our team.",
  },
};

export function describeProduct(name: string): {
  category: ProductCategory;
  intro: string;
  benefits: string[];
  how: string;
} {
  const category = categorize(name);
  return { category, ...CATEGORY_COPY[category] };
}

export function categoryLabel(c: ProductCategory): string {
  switch (c) {
    case "serum":
      return "Serum";
    case "cleanser":
      return "Cleanser";
    case "toner":
      return "Toner";
    case "sunscreen":
      return "Sunscreen";
    case "mask":
      return "Mask";
    case "moisturizer":
      return "Moisturiser";
    case "eye":
      return "Eye care";
    case "lip":
      return "Lip";
    case "set":
      return "Set / Bundle";
    default:
      return "Skincare";
  }
}

export function consultationWhatsAppMessage(productName: string): string {
  return `Hi ${BUSINESS.name}, I'd like a consultation about ${productName}. Could you help me with usage and routine advice?`;
}
