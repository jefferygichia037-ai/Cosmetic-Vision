import { useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "wouter";
import { motion } from "framer-motion";
import {
  ArrowLeft,
  Check,
  Copy,
  Loader2,
  MessageCircle,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { useCart } from "@/lib/cart";
import { useAuth } from "@/lib/auth";
import { BUSINESS, formatKES, whatsappLink } from "@/lib/business";
import { api, type DeliveryZone, type ApiOrder } from "@/lib/api";
import { resolveProductImage } from "@/lib/productImage";

const DELIVERY_NOTE =
  "Delivery fee is confirmed via WhatsApp with our team after you place the order — paid separately to the rider.";

type Step = "form" | "processing" | "result";

export default function CheckoutPage() {
  const [, navigate] = useLocation();
  const { items, subtotal, remove, setQuantity, clear } = useCart();
  const { user, token } = useAuth();

  const [zones, setZones] = useState<DeliveryZone[] | null>(null);
  const [zoneId, setZoneId] = useState<string>("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [address, setAddress] = useState("");
  const [notes, setNotes] = useState("");

  const [step, setStep] = useState<Step>("form");
  const [error, setError] = useState<string | null>(null);
  const [order, setOrder] = useState<ApiOrder | null>(null);
  const [whatsappUrl, setWhatsappUrl] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api
      .getDeliveryZones()
      .then((res) => {
        if (cancelled) return;
        setZones(res.zones);
        if (!zoneId && res.zones[0]) setZoneId(res.zones[0].id);
      })
      .catch(() => {
        if (cancelled) return;
        setError("Could not load delivery zones. Please refresh.");
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!user) return;
    setName((prev) => prev || user.name);
    setEmail((prev) => prev || user.email);
    if (user.phone) {
      setPhone((prev) => prev || user.phone!);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  const selectedZone = useMemo(
    () => zones?.find((z) => z.id === zoneId) || null,
    [zones, zoneId],
  );
  // Delivery fee is settled directly via WhatsApp with the rider, so the
  // displayed total stays equal to the product subtotal.
  const total = subtotal;
  const isPickup = zoneId === "pickup";

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (items.length === 0) {
      setError("Your bag is empty.");
      return;
    }
    if (!name.trim() || !phone.trim()) {
      setError("Please enter your name and phone number.");
      return;
    }
    if (!zoneId) {
      setError("Please select a delivery zone.");
      return;
    }
    if (zoneId !== "pickup" && !address.trim()) {
      setError("Please enter your delivery address.");
      return;
    }

    setStep("processing");
    try {
      const res = await api.createOrder(
        {
          customer: {
            name: name.trim(),
            phone: phone.trim(),
            email: email.trim() || undefined,
          },
          delivery: {
            zoneId,
            address: address.trim(),
            notes: notes.trim() || undefined,
          },
          items: items.map((it) => ({
            productId: it.productId,
            name: it.name,
            price: it.price,
            quantity: it.quantity,
            image: it.image,
          })),
        },
        token,
      );
      setOrder(res.order);
      setWhatsappUrl(res.whatsappUrl);
      setStep("result");
      clear();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Order failed.");
      setStep("form");
    }
  };

  if (step === "result" && order) {
    return (
      <ResultView
        order={order}
        whatsappUrl={whatsappUrl}
        onBack={() => navigate("/")}
      />
    );
  }

  return (
    <div className="min-h-screen bg-background pt-24 pb-20 px-6">
      <div className="max-w-6xl mx-auto">
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-xs uppercase tracking-[0.25em] text-muted-foreground hover:text-foreground transition-colors mb-8"
        >
          <ArrowLeft className="w-4 h-4" />
          Continue shopping
        </Link>

        <h1 className="font-serif text-4xl md:text-5xl text-foreground mb-2">
          Checkout
        </h1>
        <p className="text-muted-foreground mb-12">
          Pay via M-Pesa Paybill, then confirm your order on WhatsApp.
        </p>

        {items.length === 0 ? (
          <div className="border border-border p-12 text-center">
            <p className="text-foreground mb-6">Your bag is empty.</p>
            <Link
              href="/"
              className="inline-block px-8 py-3 bg-foreground text-background text-xs uppercase tracking-[0.3em] hover:bg-primary transition-colors"
            >
              Browse Products
            </Link>
          </div>
        ) : (
          <form
            onSubmit={submit}
            className="grid grid-cols-1 lg:grid-cols-[1fr_420px] gap-12"
          >
            {/* Left column: forms */}
            <div className="space-y-10">
              <Section title="Contact">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <Field label="Full name" required>
                    <input
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className={inputClass}
                      placeholder="Jane Doe"
                      required
                    />
                  </Field>
                  <Field label="Phone" required>
                    <input
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      className={inputClass}
                      placeholder="0712 345 678"
                      required
                    />
                  </Field>
                  <Field label="Email (optional)">
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className={inputClass}
                      placeholder="you@example.com"
                    />
                  </Field>
                </div>
              </Section>

              <Section title="Delivery">
                <div className="space-y-4">
                  <Field label="Delivery zone" required>
                    {!zones ? (
                      <div className="text-sm text-muted-foreground">
                        Loading zones…
                      </div>
                    ) : (
                      <select
                        value={zoneId}
                        onChange={(e) => setZoneId(e.target.value)}
                        className={inputClass}
                        required
                      >
                        {zones.map((z) => (
                          <option key={z.id} value={z.id}>
                            {z.name}
                          </option>
                        ))}
                      </select>
                    )}
                    {selectedZone && (
                      <p className="text-xs text-muted-foreground mt-2">
                        ETA: {selectedZone.eta}
                      </p>
                    )}
                    {!isPickup && (
                      <div className="mt-3 border border-border bg-muted/30 px-3 py-2.5 text-[11px] text-muted-foreground inline-flex items-start gap-2">
                        <MessageCircle className="w-3.5 h-3.5 mt-0.5 text-primary flex-shrink-0" />
                        <span>{DELIVERY_NOTE}</span>
                      </div>
                    )}
                  </Field>

                  {zoneId !== "pickup" && (
                    <Field label="Delivery address" required>
                      <textarea
                        value={address}
                        onChange={(e) => setAddress(e.target.value)}
                        rows={3}
                        className={inputClass}
                        placeholder="Building / estate, street, area, landmark"
                        required
                      />
                    </Field>
                  )}

                  <Field label="Notes for the rider (optional)">
                    <input
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      className={inputClass}
                      placeholder="Gate code, preferred time…"
                    />
                  </Field>
                </div>
              </Section>

              <Section title="Payment">
                <PaybillCard total={total} />
              </Section>

              {error && (
                <div className="border border-destructive bg-destructive/10 text-destructive px-4 py-3 text-sm">
                  {error}
                </div>
              )}
            </div>

            {/* Right column: order summary */}
            <aside className="lg:sticky lg:top-24 self-start">
              <div className="border border-border bg-muted/20">
                <div className="px-6 py-5 border-b border-border">
                  <h2 className="text-xs uppercase tracking-[0.25em] text-foreground">
                    Order summary
                  </h2>
                </div>

                <div className="px-6 py-4 max-h-72 overflow-y-auto divide-y divide-border">
                  {items.map((it) => (
                    <div key={it.productId} className="flex gap-4 py-4">
                      <div className="w-16 h-20 bg-background flex-shrink-0">
                        <img
                          src={resolveProductImage(it.image)}
                          alt={it.name}
                          className="w-full h-full object-contain p-2"
                        />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-[11px] uppercase tracking-[0.15em] text-foreground leading-snug">
                          {it.name}
                        </p>
                        <p className="text-xs text-primary mt-1">
                          {formatKES(it.price)}
                        </p>
                        <div className="mt-2 flex items-center gap-3 text-xs">
                          <input
                            type="number"
                            min={1}
                            value={it.quantity}
                            onChange={(e) =>
                              setQuantity(it.productId, Number(e.target.value))
                            }
                            className="w-14 px-2 py-1 border border-border bg-transparent rounded-none text-center"
                          />
                          <button
                            type="button"
                            onClick={() => remove(it.productId)}
                            className="text-muted-foreground hover:text-destructive"
                            aria-label="Remove"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                      <div className="text-xs text-foreground tabular-nums">
                        {formatKES(it.price * it.quantity)}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="px-6 py-5 border-t border-border space-y-2 text-sm">
                  <Row label="Subtotal" value={formatKES(subtotal)} />
                  <Row
                    label={`Delivery${selectedZone ? ` (${selectedZone.name.split(" (")[0]})` : ""}`}
                    value={isPickup ? "Free pickup" : "Via WhatsApp"}
                  />
                  <div className="pt-3 border-t border-border flex justify-between items-baseline">
                    <span className="text-xs uppercase tracking-[0.25em] text-foreground">
                      Total
                    </span>
                    <span className="text-xl font-medium text-foreground">
                      {formatKES(total)}
                    </span>
                  </div>
                  {!isPickup && (
                    <p className="text-[11px] text-muted-foreground pt-1 leading-relaxed">
                      Delivery is settled separately on WhatsApp once we
                      confirm your area.
                    </p>
                  )}
                </div>

                <div className="px-6 pb-6">
                  <button
                    type="submit"
                    disabled={step === "processing"}
                    className="w-full px-6 py-4 bg-foreground text-background text-xs uppercase tracking-[0.3em] hover:bg-primary transition-colors disabled:opacity-60 inline-flex items-center justify-center gap-2"
                  >
                    {step === "processing" ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Placing order…
                      </>
                    ) : (
                      <>Place order via WhatsApp</>
                    )}
                  </button>
                  <div className="mt-4 flex items-center justify-center gap-2 text-[11px] text-muted-foreground">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    Secure checkout · Delivery quoted on WhatsApp
                  </div>
                </div>
              </div>
            </aside>
          </form>
        )}
      </div>
    </div>
  );
}

const inputClass =
  "w-full px-4 py-3 bg-transparent border border-border text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-foreground transition-colors rounded-none";

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section>
      <h2 className="text-xs uppercase tracking-[0.25em] text-foreground mb-5 pb-3 border-b border-border">
        {title}
      </h2>
      {children}
    </section>
  );
}

function Field({
  label,
  required,
  children,
}: {
  label: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="block text-[11px] uppercase tracking-[0.2em] text-muted-foreground mb-2">
        {label} {required && <span className="text-primary">*</span>}
      </span>
      {children}
    </label>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between text-muted-foreground">
      <span className="text-xs">{label}</span>
      <span className="text-foreground tabular-nums">{value}</span>
    </div>
  );
}

function PaybillCard({ total }: { total: number }) {
  return (
    <div className="border border-border bg-muted/30">
      <div className="px-5 py-4 border-b border-border">
        <p className="text-[10px] uppercase tracking-[0.3em] text-primary mb-1">
          Pay by M-Pesa Paybill
        </p>
        <p className="text-sm text-foreground">
          Send {" "}
          <span className="font-semibold text-primary">{formatKES(total)}</span>
          {" "} using the details below, then place your order so we can confirm
          on WhatsApp.
        </p>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-px bg-border">
        <CopyRow label="Paybill (Business no.)" value={BUSINESS.paybill} />
        <CopyRow label="Account number" value={BUSINESS.accountNumber} />
      </div>
      <ol className="px-5 py-4 text-xs text-muted-foreground leading-relaxed list-decimal list-inside space-y-1">
        <li>On M-Pesa, choose Lipa Na M-Pesa → Pay Bill.</li>
        <li>
          Enter Business no. <strong>{BUSINESS.paybill}</strong> and Account{" "}
          <strong>{BUSINESS.accountNumber}</strong>.
        </li>
        <li>
          Pay <strong>{formatKES(total)}</strong> and approve with your M-Pesa PIN.
        </li>
        <li>
          Click "Place order via WhatsApp" below — we'll receive the confirmation
          along with your M-Pesa receipt.
        </li>
      </ol>
    </div>
  );
}

function CopyRow({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="bg-muted/30 px-5 py-3 flex items-center justify-between gap-3">
      <div className="min-w-0">
        <p className="text-[10px] uppercase tracking-[0.25em] text-muted-foreground">
          {label}
        </p>
        <p className="text-base font-medium text-foreground tabular-nums truncate">
          {value}
        </p>
      </div>
      <button
        type="button"
        aria-label={`Copy ${label}`}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          } catch {
            // ignore
          }
        }}
        className="inline-flex items-center gap-1.5 text-[10px] uppercase tracking-[0.2em] px-2.5 py-1.5 border border-border hover:border-foreground hover:bg-background transition-colors"
      >
        {copied ? (
          <>
            <Check className="w-3 h-3" /> Copied
          </>
        ) : (
          <>
            <Copy className="w-3 h-3" /> Copy
          </>
        )}
      </button>
    </div>
  );
}

function ResultView({
  order,
  whatsappUrl,
  onBack,
}: {
  order: ApiOrder;
  whatsappUrl: string | null;
  onBack: () => void;
}) {
  return (
    <div className="min-h-screen bg-background pt-24 pb-20 px-6">
      <div className="max-w-2xl mx-auto">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5 }}
          className="text-center mb-10"
        >
          <div className="mx-auto w-16 h-16 rounded-full flex items-center justify-center mb-6 bg-primary text-primary-foreground">
            <Check className="w-7 h-7" strokeWidth={2.5} />
          </div>
          <h1 className="font-serif text-4xl md:text-5xl text-foreground mb-3">
            Order received
          </h1>
          <p className="text-muted-foreground">
            Send the WhatsApp confirmation below — share your M-Pesa receipt
            and we'll finalise your order.
          </p>
        </motion.div>

        <div className="border border-border bg-muted/20">
          <div className="px-6 py-5 border-b border-border flex justify-between items-center">
            <div>
              <p className="text-[11px] uppercase tracking-[0.2em] text-muted-foreground">
                Order
              </p>
              <p className="text-foreground font-medium">{order.id}</p>
            </div>
            <StatusPill status={order.status} />
          </div>

          <div className="px-6 py-5 space-y-2 text-sm">
            {order.items.map((it) => (
              <div
                key={it.productId}
                className="flex justify-between text-foreground"
              >
                <span className="truncate pr-3">
                  {it.name} × {it.quantity}
                </span>
                <span className="tabular-nums text-muted-foreground">
                  {formatKES(it.price * it.quantity)}
                </span>
              </div>
            ))}
          </div>

          <div className="px-6 py-4 border-t border-border space-y-1.5 text-sm">
            <Row label="Subtotal" value={formatKES(order.subtotal)} />
            <Row
              label={`Delivery (${order.delivery.zoneName.split(" (")[0]})`}
              value={
                order.delivery.fee === 0 ? "Via WhatsApp" : formatKES(order.delivery.fee)
              }
            />
            <div className="pt-2 border-t border-border flex justify-between items-baseline">
              <span className="text-xs uppercase tracking-[0.25em] text-foreground">
                Total
              </span>
              <span className="text-lg font-medium text-foreground">
                {formatKES(order.total)}
              </span>
            </div>
          </div>

          <div className="px-6 py-5 border-t border-border bg-muted/10">
            <p className="text-[10px] uppercase tracking-[0.25em] text-primary mb-2">
              Pay by M-Pesa Paybill
            </p>
            <p className="text-xs text-muted-foreground leading-relaxed">
              Use Paybill <strong className="text-foreground">{BUSINESS.paybill}</strong>,
              account <strong className="text-foreground">{BUSINESS.accountNumber}</strong>,
              amount <strong className="text-foreground">{formatKES(order.total)}</strong>.
              Then share your M-Pesa receipt on WhatsApp below.
            </p>
          </div>

          <div className="px-6 py-5 border-t border-border space-y-3">
            {whatsappUrl && (
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="block w-full text-center px-6 py-4 bg-[#25D366] text-white text-xs uppercase tracking-[0.3em] hover:opacity-90 transition-opacity"
              >
                Send WhatsApp Confirmation
              </a>
            )}

            <button
              type="button"
              onClick={onBack}
              className="block w-full text-center px-6 py-3 border border-foreground text-foreground text-xs uppercase tracking-[0.3em] hover:bg-foreground hover:text-background transition-colors"
            >
              Back to shop
            </button>
          </div>
        </div>

        <p className="mt-6 text-center text-xs text-muted-foreground">
          Need help?{" "}
          <a
            href={whatsappLink(`Hi, I have a question about order ${order.id}.`)}
            target="_blank"
            rel="noopener noreferrer"
            className="text-foreground underline hover:no-underline"
          >
            Chat with us on WhatsApp
          </a>
          {" "}· {BUSINESS.phoneDisplay}
        </p>
      </div>
    </div>
  );
}

function StatusPill({ status }: { status: ApiOrder["status"] }) {
  const map: Record<ApiOrder["status"], { label: string; cls: string }> = {
    pending: {
      label: "Pending",
      cls: "bg-muted text-foreground",
    },
    awaiting_payment: {
      label: "Awaiting payment",
      cls: "bg-accent text-accent-foreground",
    },
    paid: {
      label: "Paid",
      cls: "bg-primary text-primary-foreground",
    },
    failed: { label: "Failed", cls: "bg-destructive/20 text-destructive" },
    cancelled: {
      label: "Cancelled",
      cls: "bg-muted text-muted-foreground",
    },
  };
  const m = map[status];
  return (
    <span
      className={`px-3 py-1 text-[10px] uppercase tracking-[0.2em] ${m.cls}`}
    >
      {m.label}
    </span>
  );
}
