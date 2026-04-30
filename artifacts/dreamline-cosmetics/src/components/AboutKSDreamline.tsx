import { motion } from "framer-motion";
import { Sparkles, MessageCircle, Repeat } from "lucide-react";
import { BUSINESS, whatsappLink } from "@/lib/business";

const SERVICES = [
  {
    icon: MessageCircle,
    title: "Free skincare consultations",
    body: "Talk to our team about your skin type, concerns and goals. No pressure, no fees.",
  },
  {
    icon: Sparkles,
    title: "Personalized product recommendations",
    body: "We curate a routine that works with your budget, your routine and your skin — not against it.",
  },
  {
    icon: Repeat,
    title: "Ongoing follow-ups",
    body: "We check in as your routine progresses, adjusting recommendations as your skin evolves.",
  },
];

export function AboutKSDreamline() {
  return (
    <section
      id="about"
      className="bg-foreground text-background"
    >
      <div className="max-w-[1400px] mx-auto px-6 md:px-12 py-20 md:py-28">
        <div className="grid md:grid-cols-12 gap-12 md:gap-16">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: "-80px" }}
            transition={{ duration: 0.7 }}
            className="md:col-span-5"
          >
            <p className="text-[10px] uppercase tracking-[0.4em] text-background/60 mb-6">
              About KSDreamline
            </p>
            <h2 className="font-serif text-3xl md:text-5xl leading-[1.1]">
              Authentic Korean beauty,
              <br />
              <span className="italic text-background/80">curated for you.</span>
            </h2>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: "-80px" }}
            transition={{ duration: 0.7, delay: 0.1 }}
            className="md:col-span-7 space-y-5 text-background/80 text-base md:text-lg leading-relaxed"
          >
            <p>
              KSDreamline is a skincare brand specializing in authentic Korean
              beauty products, carefully selected to help you achieve healthy,
              radiant skin. We focus on providing effective solutions tailored to
              different skin types and concerns.
            </p>
            <p>
              At KSDreamline, we believe in enhancing your natural glow through
              high-quality products, personalized consultations, and continuous
              support throughout your skincare journey.
            </p>
          </motion.div>
        </div>

        <div className="mt-16 md:mt-20 grid md:grid-cols-3 gap-8 md:gap-10 border-t border-background/15 pt-12 md:pt-16">
          {SERVICES.map((s, i) => {
            const Icon = s.icon;
            return (
              <motion.div
                key={s.title}
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: "-60px" }}
                transition={{ duration: 0.6, delay: 0.1 + i * 0.1 }}
                className="space-y-4"
              >
                <div className="w-12 h-12 rounded-full bg-background/10 flex items-center justify-center">
                  <Icon className="w-5 h-5 text-background" strokeWidth={1.5} />
                </div>
                <h3 className="font-serif text-xl md:text-2xl">{s.title}</h3>
                <p className="text-background/70 text-sm leading-relaxed">
                  {s.body}
                </p>
              </motion.div>
            );
          })}
        </div>

        <motion.div
          initial={{ opacity: 0 }}
          whileInView={{ opacity: 1 }}
          viewport={{ once: true }}
          transition={{ duration: 0.7, delay: 0.3 }}
          className="mt-14 md:mt-16 flex flex-col sm:flex-row sm:items-center gap-5 sm:gap-6"
        >
          <a
            href={whatsappLink(
              `Hi ${BUSINESS.name}, I'd like to book a free skincare consultation.`,
            )}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-2 bg-background text-foreground px-8 py-4 text-xs uppercase tracking-[0.3em] hover:bg-background/90 transition-colors"
          >
            Book a free consultation
          </a>
          <p className="text-xs uppercase tracking-[0.25em] text-background/60">
            WhatsApp · {BUSINESS.whatsappDisplay}
          </p>
        </motion.div>
      </div>
    </section>
  );
}
