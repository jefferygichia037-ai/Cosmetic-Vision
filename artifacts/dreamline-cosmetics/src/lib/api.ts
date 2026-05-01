export const API_BASE = "/api";

async function request<T>(
  path: string,
  init?: RequestInit & { json?: unknown },
): Promise<T> {
  const headers = new Headers(init?.headers);
  let body = init?.body;
  if (init?.json !== undefined) {
    headers.set("Content-Type", "application/json");
    headers.set("Accept", "application/json");
    body = JSON.stringify(init.json);
  } else if (!headers.has("Accept")) {
    headers.set("Accept", "application/json");
  }
  const res = await fetch(`${API_BASE}${path}`, { ...init, headers, body });
  const text = await res.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }
  if (!res.ok) {
    const msg =
      (data && typeof data === "object" && "error" in data
        ? (data as { error: string }).error
        : null) || `Request failed (${res.status})`;
    throw new Error(msg);
  }
  return data as T;
}

export type DeliveryZone = {
  id: string;
  name: string;
  fee: number;
  eta: string;
};

export type ApiOrderItem = {
  productId: string;
  name: string;
  price: number;
  quantity: number;
  image?: string;
};

export type ApiProduct = {
  id: string;
  name: string;
  price: number;
  pcs: number;
  description?: string;
  image: string;
  images: string[];
  createdAt: number;
  updatedAt: number;
};

export type ProductInput = {
  name: string;
  price: number;
  pcs: number;
  description?: string;
  image?: string;
  images?: string[];
  imageDataUrl?: string;
  imageDataUrls?: string[];
};

export type ApiOrder = {
  id: string;
  customer: { name: string; phone: string; email?: string };
  delivery: {
    zoneId: string;
    zoneName: string;
    fee: number;
    eta: string;
    address: string;
    notes?: string;
  };
  items: ApiOrderItem[];
  subtotal: number;
  total: number;
  status:
    | "pending"
    | "awaiting_payment"
    | "paid"
    | "failed"
    | "cancelled";
  paymentMethod: "mpesa" | "whatsapp";
  mpesa?: {
    checkoutRequestId?: string;
    receiptNumber?: string;
    resultCode?: number;
    resultDesc?: string;
  };
  createdAt: number;
  updatedAt: number;
};

export type CreateOrderResponse = {
  order: ApiOrder;
  whatsappUrl: string;
};

export type GetOrderResponse = { order: ApiOrder; whatsappUrl: string };

export type InvestorMetrics = {
  revenue: number;
  grossMerchandise: number;
  orders: number;
  paidOrders: number;
  activeUsers: number;
  repeatCustomers: number;
  avgOrderValue: number;
  retentionRate: number;
  weekOverWeekGrowth: number;
  growthScore: number;
  currency: string;
};

export type StoryResponse = {
  stage: "EARLY" | "VALIDATED" | "SCALING";
  insight: string;
  positioning: string;
  metrics: InvestorMetrics;
};

export type PitchResponse = {
  company: string;
  tagline: string;
  founded: number;
  location: string;
  contact: { whatsapp: string; instagram: string; paybill: string; account: string };
  problem: string;
  solution: string;
  why_now: string;
  market: string;
  business_model: string;
  traction: {
    revenue: number;
    grossMerchandise: number;
    orders: number;
    paidOrders: number;
    activeUsers: number;
    retentionRate: number;
    avgOrderValue: number;
    weekOverWeekGrowth: number;
    growthScore: number;
  };
  bestSellers: { name: string; units: number; revenue: number }[];
  scalability: string;
  ask: string;
};

function adminHeaders(token: string | null): HeadersInit | undefined {
  return token ? { Authorization: `Bearer ${token}` } : undefined;
}

function bearer(token: string | null): HeadersInit | undefined {
  return token ? { Authorization: `Bearer ${token}` } : undefined;
}

export type AuthUser = {
  id: string;
  name: string;
  email: string;
  phone?: string;
  createdAt: number;
  isAdmin: boolean;
};

export type AuthResponse = { token: string; user: AuthUser };

export async function fetchAdminSseToken(token: string): Promise<string> {
  const res = await fetch(`${API_BASE}/admin/events/token`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/json",
    },
  });
  if (!res.ok) throw new Error(`Failed to obtain SSE token (${res.status})`);
  const data = (await res.json()) as { token: string };
  return data.token;
}

export function adminEventStreamUrl(sseToken: string): string {
  return `${API_BASE}/admin/events?token=${encodeURIComponent(sseToken)}`;
}

export const api = {
  getDeliveryZones: () =>
    request<{ zones: DeliveryZone[] }>("/delivery-zones"),
  createOrder: (
    input: {
      customer: { name: string; phone: string; email?: string };
      delivery: { zoneId: string; address: string; notes?: string };
      items: ApiOrderItem[];
    },
    token?: string | null,
  ) =>
    request<CreateOrderResponse>("/orders", {
      method: "POST",
      json: input,
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    }),
  getOrder: (id: string) => request<GetOrderResponse>(`/orders/${id}`),
  getInvestorMetrics: (token: string | null) =>
    request<InvestorMetrics>("/admin/investor-metrics", { headers: adminHeaders(token) }),
  getStory: (token: string | null) =>
    request<StoryResponse>("/admin/story", { headers: adminHeaders(token) }),
  getPitch: (token: string | null) =>
    request<PitchResponse>("/admin/pitch", { headers: adminHeaders(token) }),
  signup: (input: {
    name: string;
    email: string;
    password: string;
    phone?: string;
  }) => request<AuthResponse>("/auth/signup", { method: "POST", json: input }),
  login: (input: { email: string; password: string }) =>
    request<AuthResponse>("/auth/login", { method: "POST", json: input }),
  me: (token: string) =>
    request<{ user: AuthUser }>("/auth/me", { headers: bearer(token) }),
  myOrders: (token: string) =>
    request<{ orders: ApiOrder[] }>("/auth/orders", { headers: bearer(token) }),
  // Products
  listProducts: () => request<{ products: ApiProduct[] }>("/products"),
  getProduct: (id: string) =>
    request<{ product: ApiProduct }>(`/products/${id}`),
  createProduct: (input: ProductInput, token: string | null) =>
    request<{ product: ApiProduct }>("/products", {
      method: "POST",
      json: input,
      headers: bearer(token),
    }),
  updateProduct: (
    id: string,
    input: Partial<ProductInput>,
    token: string | null,
  ) =>
    request<{ product: ApiProduct }>(`/products/${id}`, {
      method: "PATCH",
      json: input,
      headers: bearer(token),
    }),
  deleteProduct: (id: string, token: string | null) =>
    request<{ ok: true }>(`/products/${id}`, {
      method: "DELETE",
      headers: bearer(token),
    }),
  uploadProductImage: (dataUrl: string, token: string | null) =>
    request<{ url: string; filename: string }>("/products/upload", {
      method: "POST",
      json: { dataUrl },
      headers: bearer(token),
    }),
  bulkUploadProductImages: (
    files: { filename: string; dataUrl: string }[],
    token: string | null,
  ) =>
    request<{
      results: BulkImageUploadResult[];
      summary: {
        total: number;
        updated: number;
        unmatched: number;
        failed: number;
      };
    }>("/products/bulk-image-upload", {
      method: "POST",
      json: { files },
      headers: bearer(token),
    }),
  bulkCreateProducts: (
    products: {
      name: string;
      price: number;
      pcs: number;
      description?: string;
    }[],
    token: string | null,
  ) =>
    request<{
      results: BulkCreateResult[];
      summary: { total: number; created: number; failed: number };
    }>("/products/bulk-create", {
      method: "POST",
      json: { products },
      headers: bearer(token),
    }),
};

export type BulkImageUploadResult = {
  filename: string;
  matched: boolean;
  productId?: string;
  productName?: string;
  newUrl?: string;
  error?: string;
};

export type BulkCreateResult = {
  index: number;
  ok: boolean;
  product?: ApiProduct;
  error?: string;
  rowName?: string;
};
