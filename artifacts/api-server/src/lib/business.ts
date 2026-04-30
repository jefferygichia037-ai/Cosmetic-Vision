export const BUSINESS = {
  name: "Dreamline Cosmetics",
  whatsappNumber: "254748750338",
  whatsappDisplay: "+254 748 750 338",
  phoneDisplay: "0748 750 338",
  instagram: "@ks_dreamline",
  instagramUrl: "https://instagram.com/ks_dreamline",
  address: {
    line1: "Muindi Mbingu Street, Opposite City Market",
    line2: "Shop No. E6",
    city: "Nairobi, Kenya",
  },
  paybill: "400200",
  accountNumber: "1139754",
  currency: "KES",
};

export type DeliveryZone = {
  id: string;
  name: string;
  fee: number;
  eta: string;
};

// Note: All delivery fees are 0 here because the actual fee is communicated
// to the customer via WhatsApp after they place the order. The M-Pesa STK
// push only charges the product subtotal; the rider's fee is settled on
// chat with the admin.
export const DELIVERY_ZONES: DeliveryZone[] = [
  { id: "pickup", name: "Pickup at shop (Muindi Mbingu, E6)", fee: 0, eta: "Same day" },
  { id: "cbd", name: "Nairobi CBD", fee: 0, eta: "Same day" },
  {
    id: "nairobi-suburbs",
    name: "Nairobi suburbs (Westlands, Karen, Lavington, Kilimani)",
    fee: 0,
    eta: "Same day / next day",
  },
  {
    id: "nairobi-metro",
    name: "Greater Nairobi (Kasarani, Embakasi, Ruiru, Kikuyu)",
    fee: 0,
    eta: "1-2 days",
  },
  {
    id: "kiambu-machakos",
    name: "Kiambu / Thika / Machakos / Kajiado",
    fee: 0,
    eta: "2-3 days",
  },
  {
    id: "major-towns",
    name: "Mombasa, Kisumu, Eldoret, Nakuru, Nyeri",
    fee: 0,
    eta: "3-5 days",
  },
  { id: "other", name: "Other locations in Kenya", fee: 0, eta: "5-7 days" },
];

export function findZone(id: string): DeliveryZone | undefined {
  return DELIVERY_ZONES.find((z) => z.id === id);
}
