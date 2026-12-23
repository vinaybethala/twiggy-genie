import type {
  AddCartItemInput,
  AgentSseEvent,
  ApiErrorResponseDto,
  AuthResponseDto,
  AuthUserDto,
  CartDto,
  ConversationDetailDto,
  ConversationSummaryDto,
  HighValueConfirmationDto,
  ListOrdersResponseDto,
  LoginInput,
  MenuResponseDto,
  OrderDto,
  OrderPreviewDto,
  OrderTrackSseEvent,
  ProfileDto,
  SearchRestaurantsResponseDto,
  SignupInput,
  TimeOfDaySuggestionsResponseDto,
  UpdateProfileInput,
} from '@twiggy/shared';

const API_BASE_URL = (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000').replace(/\/$/, '');
const TOKEN_STORAGE_KEY = 'twiggy_genie_access_token';

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function getStoredToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } catch {
    // Ignore storage errors (e.g. private browsing restrictions).
  }
}

export function clearStoredToken(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(TOKEN_STORAGE_KEY);
  } catch {
    // Ignore storage errors.
  }
}

function buildQuery(params: Record<string, string | number | boolean | undefined>): string {
  const sp = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') {
      sp.set(key, String(value));
    }
  }
  const str = sp.toString();
  return str ? `?${str}` : '';
}

async function request<T>(
  path: string,
  options: RequestInit & { auth?: boolean } = {},
): Promise<T> {
  const { auth = false, headers: customHeaders, ...rest } = options;
  const headers = new Headers(customHeaders);
  if (rest.body !== undefined && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (auth) {
    const token = getStoredToken();
    if (!token) {
      throw new ApiClientError(401, 'UNAUTHORIZED', 'Please sign in to continue.');
    }
    headers.set('Authorization', `Bearer ${token}`);
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...rest,
      headers,
      cache: 'no-store',
    });
  } catch {
    throw new ApiClientError(
      0,
      'NETWORK_ERROR',
      'Could not reach the Twiggy Genie API. Confirm the backend server is running.',
    );
  }

  const text = await response.text();
  let json: unknown = null;
  if (text) {
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
  }

  if (!response.ok) {
    const errPayload = json as Partial<ApiErrorResponseDto> | null;
    const code = errPayload?.error?.code ?? 'REQUEST_FAILED';
    const message = errPayload?.error?.message ?? `Request failed (${response.status})`;
    const details = errPayload?.error?.details;
    throw new ApiClientError(response.status, code, message, details);
  }

  return json as T;
}

export const apiClient = {
  signup(input: SignupInput): Promise<AuthResponseDto> {
    return request<AuthResponseDto>('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },
  login(input: LoginInput): Promise<AuthResponseDto> {
    return request<AuthResponseDto>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },
  getMe(): Promise<{ user: AuthUserDto }> {
    return request<{ user: AuthUserDto }>('/api/auth/me', {
      method: 'GET',
      auth: true,
    });
  },
  getProfile(): Promise<{ profile: ProfileDto }> {
    return request<{ profile: ProfileDto }>('/api/profile', {
      method: 'GET',
      auth: true,
    });
  },
  updateProfile(input: UpdateProfileInput): Promise<{ profile: ProfileDto }> {
    return request<{ profile: ProfileDto }>('/api/profile', {
      method: 'PATCH',
      auth: true,
      body: JSON.stringify(input),
    });
  },

  // Phase 2 — Commerce
  searchRestaurants(params: {
    q?: string;
    cuisine?: string;
    diet?: string;
    maxPriceRupees?: number;
    maxEtaMinutes?: number;
    minRating?: number;
    minSpiceLevel?: number;
    maxSpiceLevel?: number;
    jainOnly?: boolean;
    openOnly?: boolean;
    limit?: number;
    offset?: number;
  }): Promise<SearchRestaurantsResponseDto> {
    return request<SearchRestaurantsResponseDto>(`/api/restaurants${buildQuery(params)}`, {
      method: 'GET',
      auth: true,
    });
  },
  getTimeOfDaySuggestions(params: {
    hour: number;
    minute?: number;
    limit?: number;
    budgetRupees?: number;
    conversationId?: string;
  }): Promise<TimeOfDaySuggestionsResponseDto> {
    return request<TimeOfDaySuggestionsResponseDto>(
      `/api/restaurants/suggestions${buildQuery(params)}`,
      { method: 'GET', auth: true },
    );
  },
  getMenu(restaurantId: string, params: { q?: string; maxPriceRupees?: number } = {}): Promise<MenuResponseDto> {
    return request<MenuResponseDto>(
      `/api/restaurants/${encodeURIComponent(restaurantId)}/menu${buildQuery(params)}`,
      { method: 'GET', auth: true },
    );
  },
  getCart(budgetRupees?: number, conversationId?: string): Promise<{ cart: CartDto }> {
    return request<{ cart: CartDto }>(
      `/api/cart${buildQuery({ budgetRupees, conversationId })}`,
      {
        method: 'GET',
        auth: true,
      },
    );
  },
  addToCart(input: AddCartItemInput): Promise<{ cart: CartDto }> {
    return request<{ cart: CartDto }>('/api/cart/items', {
      method: 'POST',
      auth: true,
      body: JSON.stringify(input),
    });
  },
  updateCartItem(
    dishId: string,
    quantity: number,
    budgetRupees?: number,
    conversationId?: string,
  ): Promise<{ cart: CartDto }> {
    return request<{ cart: CartDto }>(`/api/cart/items/${encodeURIComponent(dishId)}`, {
      method: 'PATCH',
      auth: true,
      body: JSON.stringify({
        quantity,
        ...(budgetRupees !== undefined ? { budgetRupees } : {}),
        ...(conversationId ? { conversationId } : {}),
      }),
    });
  },
  removeCartItem(dishId: string, conversationId?: string): Promise<{ cart: CartDto }> {
    return request<{ cart: CartDto }>(
      `/api/cart/items/${encodeURIComponent(dishId)}${buildQuery({ conversationId })}`,
      {
        method: 'DELETE',
        auth: true,
      },
    );
  },
  clearCart(conversationId?: string): Promise<{ cart: CartDto }> {
    return request<{ cart: CartDto }>(`/api/cart${buildQuery({ conversationId })}`, {
      method: 'DELETE',
      auth: true,
    });
  },
  previewOrder(budgetRupees?: number): Promise<{ preview: OrderPreviewDto }> {
    return request<{ preview: OrderPreviewDto }>('/api/orders/preview', {
      method: 'POST',
      auth: true,
      body: JSON.stringify(budgetRupees !== undefined ? { budgetRupees } : {}),
    });
  },
  confirmHighValueOrder(
    confirmationId: string,
  ): Promise<{ confirmation: HighValueConfirmationDto }> {
    return request<{ confirmation: HighValueConfirmationDto }>('/api/orders/confirm-high-value', {
      method: 'POST',
      auth: true,
      body: JSON.stringify({ confirmationId }),
    });
  },
  placeOrder(confirmationId: string, budgetRupees?: number): Promise<{ order: OrderDto }> {
    return request<{ order: OrderDto }>('/api/orders/place', {
      method: 'POST',
      auth: true,
      body: JSON.stringify({
        confirmationId,
        ...(budgetRupees !== undefined ? { budgetRupees } : {}),
      }),
    });
  },
  listOrders(limit = 20, offset = 0): Promise<ListOrdersResponseDto> {
    return request<ListOrdersResponseDto>(`/api/orders${buildQuery({ limit, offset })}`, {
      method: 'GET',
      auth: true,
    });
  },
  trackOrder(orderId: string): Promise<{ order: OrderDto }> {
    return request<{ order: OrderDto }>(`/api/orders/${encodeURIComponent(orderId)}`, {
      method: 'GET',
      auth: true,
    });
  },
  cancelOrder(orderId: string): Promise<{ order: OrderDto }> {
    return request<{ order: OrderDto }>(`/api/orders/${encodeURIComponent(orderId)}/cancel`, {
      method: 'POST',
      auth: true,
    });
  },

  // Phase 4 — Genie Agent
  listConversations(): Promise<{ conversations: ConversationSummaryDto[] }> {
    return request<{ conversations: ConversationSummaryDto[] }>('/api/agent/conversations', {
      method: 'GET',
      auth: true,
    });
  },
  createConversation(): Promise<{ conversation: ConversationSummaryDto }> {
    return request<{ conversation: ConversationSummaryDto }>('/api/agent/conversations', {
      method: 'POST',
      auth: true,
    });
  },
  getConversation(conversationId: string): Promise<{ conversation: ConversationDetailDto }> {
    return request<{ conversation: ConversationDetailDto }>(
      `/api/agent/conversations/${encodeURIComponent(conversationId)}`,
      { method: 'GET', auth: true },
    );
  },
};

export async function streamAgentRequest(params: {
  path: string;
  body: Record<string, unknown>;
  onEvent: (event: AgentSseEvent) => void;
  signal?: AbortSignal;
}): Promise<void> {
  const token = getStoredToken();
  if (!token) {
    throw new ApiClientError(401, 'UNAUTHORIZED', 'Please sign in to chat with Genie.');
  }

  const response = await fetch(`${API_BASE_URL}${params.path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      Accept: 'text/event-stream',
    },
    body: JSON.stringify(params.body),
    signal: params.signal,
    cache: 'no-store',
  });

  if (!response.ok || !response.body) {
    const text = await response.text().catch(() => '');
    throw new ApiClientError(
      response.status,
      'STREAM_ERROR',
      text || `Streaming request failed (${response.status}).`,
    );
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const parts = buffer.split('\n\n');
    buffer = parts.pop() ?? '';

    for (const chunk of parts) {
      const line = chunk.split('\n').find((l) => l.startsWith('data: '));
      if (!line) continue;
      const jsonStr = line.slice(6).trim();
      if (!jsonStr) continue;
      try {
        params.onEvent(JSON.parse(jsonStr) as AgentSseEvent);
      } catch {
        // Ignore malformed partial event frames safely.
      }
    }
  }
}

export async function streamOrderTrack(params: {
  orderId: string;
  onEvent: (event: OrderTrackSseEvent) => void;
  signal?: AbortSignal;
}): Promise<void> {
  const token = getStoredToken();
  if (!token) {
    throw new ApiClientError(401, 'UNAUTHORIZED', 'Please sign in to track orders.');
  }

  const response = await fetch(
    `${API_BASE_URL}/api/orders/${encodeURIComponent(params.orderId)}/stream`,
    {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'text/event-stream',
      },
      signal: params.signal,
      cache: 'no-store',
    },
  );

  if (!response.ok || !response.body) {
    throw new ApiClientError(response.status, 'STREAM_ERROR', 'Unable to open live tracking stream.');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const parts = buffer.split('\n\n');
    buffer = parts.pop() ?? '';

    for (const chunk of parts) {
      const line = chunk.split('\n').find((l) => l.startsWith('data: '));
      if (!line) continue;
      try {
        params.onEvent(JSON.parse(line.slice(6).trim()) as OrderTrackSseEvent);
      } catch {
        // Ignore malformed frame safely.
      }
    }
  }
}
