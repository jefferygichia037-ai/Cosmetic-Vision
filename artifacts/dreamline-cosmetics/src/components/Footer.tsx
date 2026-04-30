import { Link } from "wouter";
import { Instagram, MapPin, Phone, MessageCircle } from "lucide-react";
import { BUSINESS, whatsappLink } from "@/lib/business";

export function Footer() {
  return (
    <footer
      id="contact"
      className="bg-background pt-24 pb-12 px-6 border-t border-border"
    >
      <div className="max-w-7xl mx-auto">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-12 mb-20">
          <div className="md:col-span-2">
            <Link
              href="/"
              className="text-3xl font-serif tracking-widest uppercase mb-6 block text-foreground"
            >
              Dreamline
            </Link>
            <p className="text-muted-foreground font-light max-w-sm mb-6">
              Elevating the everyday to the extraordinary. Botanical luxury
              formulated for the modern ritual.
            </p>
            <div className="space-y-3 text-sm text-muted-foreground">
              <div className="flex items-start gap-3">
                <MapPin className="w-4 h-4 mt-0.5 flex-shrink-0 text-primary" />
                <div>
                  <p className="text-foreground">{BUSINESS.address.line1}</p>
                  <p>{BUSINESS.address.line2}</p>
                  <p>{BUSINESS.address.city}</p>
                </div>
              </div>
              <a
                href={`tel:${BUSINESS.whatsappNumber}`}
                className="flex items-center gap-3 hover:text-foreground transition-colors"
              >
                <Phone className="w-4 h-4 text-primary" />
                <span>{BUSINESS.phoneDisplay}</span>
              </a>
              <a
                href={whatsappLink(`Hi ${BUSINESS.name}, I'd like to ask about your products.`)}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-3 hover:text-foreground transition-colors"
              >
                <MessageCircle className="w-4 h-4 text-primary" />
                <span>WhatsApp us</span>
              </a>
              <a
                href={BUSINESS.instagramUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-3 hover:text-foreground transition-colors"
              >
                <Instagram className="w-4 h-4 text-primary" />
                <span>{BUSINESS.instagram}</span>
              </a>
            </div>
          </div>

          <div>
            <h4 className="font-semibold text-xs uppercase tracking-widest text-foreground mb-6">
              Shop
            </h4>
            <ul className="space-y-4 text-muted-foreground font-light">
              <li>
                <a
                  href="#shop"
                  className="hover:text-foreground transition-colors"
                >
                  All Products
                </a>
              </li>
              <li>
                <a
                  href="#shop"
                  className="hover:text-foreground transition-colors"
                >
                  Skincare
                </a>
              </li>
              <li>
                <a
                  href="#shop"
                  className="hover:text-foreground transition-colors"
                >
                  Color
                </a>
              </li>
              <li>
                <a
                  href="#shop"
                  className="hover:text-foreground transition-colors"
                >
                  Sets & Gifts
                </a>
              </li>
            </ul>
          </div>

          <div>
            <h4 className="font-semibold text-xs uppercase tracking-widest text-foreground mb-6">
              Visit
            </h4>
            <ul className="space-y-4 text-muted-foreground font-light text-sm">
              <li>
                <p className="text-foreground mb-1">Mon – Sat</p>
                <p>9:00 AM – 7:00 PM</p>
              </li>
              <li>
                <p className="text-foreground mb-1">Sunday</p>
              </li>
              <li className="pt-2">
                <p className="text-xs uppercase tracking-widest text-foreground mb-2">
                  Pay
                </p>
                <p>Paybill: {BUSINESS.paybill}</p>
                <p>Account: {BUSINESS.accountNumber}</p>
              </li>
            </ul>
          </div>
        </div>

        <div className="flex flex-col md:flex-row justify-between items-center pt-8 border-t border-border text-xs text-muted-foreground">
          <p>
            &copy; {new Date().getFullYear()} {BUSINESS.name}. All rights
            reserved.
          </p>
          <div className="flex gap-6 mt-4 md:mt-0">
            <Link href="/" className="hover:text-foreground transition-colors">
              Privacy Policy
            </Link>
            <Link href="/" className="hover:text-foreground transition-colors">
              Terms of Service
            </Link>
            <a
              href={BUSINESS.instagramUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-foreground transition-colors"
            >
              Instagram
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
}
