import { randomUUID } from "node:crypto";

export type OrderItem = {
  productId: string;
  name: string;
  price: number;
  quantity: number;
  image?: string;
};

export type OrderStatus =
  | "pending"
  | "awaiting_payment"
  | "paid"
  | "failed"
  | "cancelled";

export type Order = {
  id: string;
  /** Immutable account reference set at creation time when the request is authenticated. */
  userId?: string;
  customer: {
    name: string;
    phone: string;
    email?: string;
  };
  delivery: {
    zoneId: string;
    zoneName: string;
    fee: number;
    eta: string;
    address: string;
    notes?: string;
  };
  items: OrderItem[];
  subtotal: number;
  total: number;
  status: OrderStatus;
  paymentMethod: "mpesa" | "whatsapp";
  mpesa?: {
    checkoutRequestId?: string;
    merchantRequestId?: string;
    receiptNumber?: string;
    resultCode?: number;
    resultDesc?: string;
    paidAt?: number;
  };
  createdAt: number;
  updatedAt: number;
};

const orders = new Map<string, Order>();

export function generateOrderId(): string {
  return (
    "DL-" +
    Date.now().toString(36).toUpperCase().slice(-6) +
    "-" +
    randomUUID().slice(0, 4).toUpperCase()
  );
}

export function createOrder(
  input: Omit<Order, "id" | "createdAt" | "updatedAt" | "status"> & {
    status?: OrderStatus;
  },
): Order {
  const id = generateOrderId();
  const now = Date.now();
  const order: Order = {
    ...input,
    id,
    status: input.status ?? "pending",
    createdAt: now,
    updatedAt: now,
  };
  orders.set(id, order);
  return order;
}

export function getOrder(id: string): Order | undefined {
  return orders.get(id);
}

export function listOrders(): Order[] {
  return Array.from(orders.values()).sort((a, b) => b.createdAt - a.createdAt);
}

export function updateOrder(id: string, patch: Partial<Order>): Order | null {
  const order = orders.get(id);
  if (!order) return null;
  Object.assign(order, patch, { updatedAt: Date.now() });
  return order;
}

export function findOrderByCheckoutRequest(
  checkoutRequestId: string,
): Order | null {
  for (const o of orders.values()) {
    if (o.mpesa?.checkoutRequestId === checkoutRequestId) return o;
  }
  return null;
}
