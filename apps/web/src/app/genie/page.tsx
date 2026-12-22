'use client';

import type {
  AgentMessageDto,
  AgentSseEvent,
  CartDto,
  ConfirmationState,
  ConversationSummaryDto,
  FoodRecommendationDto,
  OrderDto,
  PendingPreviewSummaryDto,
  ToolTraceDto,
} from '@twiggy/shared';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { CuisineIcon, DietDot } from '@/components/FoodBadges';
import { LiveOrderTracker } from '@/components/OrderTracker';
import { useAuth } from '@/hooks/useAuth';
import { ApiClientError, apiClient, streamAgentRequest } from '@/lib/api';

const STARTER_PROMPTS = [
  'Find something spicy under ₹300 that arrives quickly',
  'Show me Jain-friendly options near me',
  'What are the top-rated open restaurants right now?',
  'Check my current cart and total',
];

function ToolTraceAccordion({ traces }: { traces: ToolTraceDto[] }) {
  const [open, setOpen] = useState(false);
  if (traces.length === 0) return null;

  return (
    <div className="mb-1.5 w-full max-w-[92%]">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="inline-flex items-center gap-1.5 rounded-full border border-stone-200 bg-white px-2.5 py-0.5 text-[11px] font-medium text-stone-600 hover:bg-stone-50"
      >
        <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-ok" />
        <span>
          {traces.length} MCP tool call{traces.length === 1 ? '' : 's'}
        </span>
        <span className="text-stone-400">{open ? '▲' : '▼'}</span>
      </button>
      {open && (
        <ul className="mt-1.5 space-y-1 rounded-xl border border-stone-200 bg-stone-50 p-2.5 text-[11px] text-stone-700">
          {traces.map((t, i) => (
            <li key={`${t.toolName}-${i}`} className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono font-medium text-ink">{t.toolName}</span>
              <span className={t.success ? 'text-ok font-medium' : 'text-danger font-medium'}>
                {t.success ? 'ok' : t.errorCode ?? 'error'} · {t.durationMs}ms
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function GeniePage() {
  const { user, loading: authLoading } = useAuth();
  const [conversations, setConversations] = useState<ConversationSummaryDto[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [stateVersion, setStateVersion] = useState<number>(1);
  const [messages, setMessages] = useState<AgentMessageDto[]>([]);
  const [confirmationState, setConfirmationState] = useState<ConfirmationState>('IDLE');
  const [pendingPreview, setPendingPreview] = useState<PendingPreviewSummaryDto | null>(null);
  const [recommendations, setRecommendations] = useState<FoodRecommendationDto[]>([]);
  const [cart, setCart] = useState<CartDto | null>(null);
  const [lastOrder, setLastOrder] = useState<OrderDto | null>(null);
  const [budgetNotice, setBudgetNotice] = useState<{
    requested: number;
    current: number;
  } | null>(null);

  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [addingDishId, setAddingDishId] = useState<string | null>(null);
  const [streamingText, setStreamingText] = useState('');
  const [liveTools, setLiveTools] = useState<ToolTraceDto[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [usageNote, setUsageNote] = useState<string | null>(null);

  // Mobile drawers
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [cartDrawerOpen, setCartDrawerOpen] = useState(false);

  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streamingText, pendingPreview]);

  const loadSidebarAndCart = useCallback(async () => {
    try {
      const [{ conversations: list }, { cart: currentCart }] = await Promise.all([
        apiClient.listConversations(),
        apiClient.getCart(),
      ]);
      setConversations(list);
      setCart(currentCart);
    } catch {
      // Keep UI responsive.
    }
  }, []);

  const openConversation = useCallback(async (id: string) => {
    setError(null);
    setBudgetNotice(null);
    setSidebarOpen(false);
    setRecommendations([]);
    try {
      const { conversation } = await apiClient.getConversation(id);
      setActiveId(conversation.id);
      setStateVersion(conversation.stateVersion);
      setMessages(conversation.messages);
      setConfirmationState(conversation.confirmationState);
      setPendingPreview(conversation.pendingPreview);
      if (conversation.lastOrderId) {
        apiClient
          .trackOrder(conversation.lastOrderId)
          .then(({ order }) => setLastOrder(order))
          .catch(() => setLastOrder(null));
      } else {
        setLastOrder(null);
      }
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load conversation.');
    }
  }, []);

  useEffect(() => {
    if (!authLoading && user) {
      void loadSidebarAndCart();
    }
  }, [authLoading, loadSidebarAndCart, user]);

  const startNewChat = () => {
    setActiveId(null);
    setStateVersion(1);
    setMessages([]);
    setConfirmationState('IDLE');
    setPendingPreview(null);
    setRecommendations([]);
    setLastOrder(null);
    setLiveTools([]);
    setStreamingText('');
    setBudgetNotice(null);
    setUsageNote(null);
    setError(null);
    setSidebarOpen(false);
  };

  const handleSseEvent = useCallback(
    (event: AgentSseEvent, accText: { current: string }, accTools: ToolTraceDto[]) => {
      switch (event.type) {
        case 'conversation':
          setActiveId(event.conversationId);
          setConfirmationState(event.confirmationState);
          setStateVersion(event.stateVersion);
          break;
        case 'text_delta':
          accText.current += event.delta;
          setStreamingText(accText.current);
          break;
        case 'tool_started':
          setLiveTools((prev) => [
            ...prev,
            { toolName: event.toolName, label: event.label, success: true, durationMs: 0 },
          ]);
          break;
        case 'tool_completed': {
          const entry: ToolTraceDto = {
            toolName: event.toolName,
            label: event.label,
            success: event.success,
            durationMs: event.durationMs,
            ...(event.errorCode ? { errorCode: event.errorCode } : {}),
          };
          accTools.push(entry);
          setLiveTools((prev) => {
            const copy = [...prev];
            const idx = copy.findLastIndex(
              (t) => t.toolName === event.toolName && t.durationMs === 0,
            );
            if (idx >= 0) copy[idx] = entry;
            else copy.push(entry);
            return copy;
          });
          break;
        }
        case 'recommendations':
          setRecommendations(event.items);
          break;
        case 'cart_updated':
          setCart(event.cart);
          break;
        case 'order_preview':
        case 'confirmation_required':
          setPendingPreview(event.preview);
          setConfirmationState('AWAITING_CONFIRMATION');
          setStateVersion(event.stateVersion);
          break;
        case 'high_value_confirmation_required':
          setPendingPreview(event.preview);
          setConfirmationState('AWAITING_HIGH_VALUE_CONFIRMATION');
          setStateVersion(event.stateVersion);
          break;
        case 'order_placed':
          setLastOrder(event.order);
          setPendingPreview(null);
          setConfirmationState('ORDER_PLACED');
          void apiClient.getCart().then(({ cart: c }) => setCart(c)).catch(() => {});
          break;
        case 'budget_authorization_required':
          setBudgetNotice({
            requested: event.requestedBudgetRupees,
            current: event.currentBudgetRupees,
          });
          break;
        case 'error':
          setError(event.message);
          break;
        case 'done':
          setConfirmationState(event.confirmationState);
          if (event.stateVersion !== undefined) setStateVersion(event.stateVersion);
          if (event.usage) {
            setUsageNote(
              `${event.usage.model} · ${event.usage.totalTokens} tokens · ${(event.usage.latencyMs / 1000).toFixed(1)}s`,
            );
          }
          break;
      }
    },
    [],
  );

  const sendMessage = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || streaming) return;

    setError(null);
    setBudgetNotice(null);
    setInput('');
    setStreaming(true);
    setStreamingText('');
    setLiveTools([]);

    setMessages((prev) => [
      ...prev,
      {
        id: `local-user-${Date.now()}`,
        role: 'user',
        content: trimmed,
        createdAt: new Date().toISOString(),
      },
    ]);

    const accText = { current: '' };
    const accTools: ToolTraceDto[] = [];

    try {
      await streamAgentRequest({
        path: '/api/agent/chat',
        body: {
          ...(activeId ? { conversationId: activeId } : {}),
          message: trimmed,
        },
        onEvent: (event) => handleSseEvent(event, accText, accTools),
      });

      if (accText.current.trim()) {
        setMessages((prev) => [
          ...prev,
          {
            id: `local-asst-${Date.now()}`,
            role: 'assistant',
            content: accText.current,
            ...(accTools.length > 0 ? { toolTrace: accTools } : {}),
            createdAt: new Date().toISOString(),
          },
        ]);
      }
      await loadSidebarAndCart();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to reach Genie right now.');
    } finally {
      setStreaming(false);
      setStreamingText('');
      setLiveTools([]);
    }
  };

  const handleConfirmAction = async (action: 'confirm' | 'cancel') => {
    if (!activeId || streaming || confirmBusy) return;
    setError(null);
    setConfirmBusy(true);
    setStreaming(true);
    setStreamingText('');
    setLiveTools([]);

    const accText = { current: '' };
    const accTools: ToolTraceDto[] = [];

    try {
      await streamAgentRequest({
        path: `/api/agent/conversations/${encodeURIComponent(activeId)}/confirm`,
        body: {
          action,
          expectedStateVersion: stateVersion,
          ...(pendingPreview ? { expectedCartVersion: pendingPreview.cartVersion } : {}),
        },
        onEvent: (event) => handleSseEvent(event, accText, accTools),
      });

      if (action === 'cancel') {
        setPendingPreview(null);
      }

      if (accText.current.trim()) {
        setMessages((prev) => [
          ...prev,
          {
            id: `local-confirm-${Date.now()}`,
            role: 'assistant',
            content: accText.current,
            ...(accTools.length > 0 ? { toolTrace: accTools } : {}),
            createdAt: new Date().toISOString(),
          },
        ]);
      }
      await loadSidebarAndCart();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Confirmation failed.');
    } finally {
      setConfirmBusy(false);
      setStreaming(false);
      setStreamingText('');
      setLiveTools([]);
    }
  };

  const handleQuickAdd = async (rec: FoodRecommendationDto) => {
    setAddingDishId(rec.dishId);
    setError(null);
    try {
      const { cart: updated } = await apiClient.addToCart({
        dishId: rec.dishId,
        quantity: 1,
        ...(activeId ? { conversationId: activeId } : {}),
      });
      setCart(updated);
      setPendingPreview(null);
      if (confirmationState === 'AWAITING_CONFIRMATION' || confirmationState === 'AWAITING_HIGH_VALUE_CONFIRMATION') {
        setConfirmationState('CART_READY');
      }
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Could not add dish to cart.');
    } finally {
      setAddingDishId(null);
    }
  };

  const handleCartQty = async (dishId: string, nextQty: number) => {
    setError(null);
    try {
      const { cart: updated } =
        nextQty <= 0
          ? await apiClient.removeCartItem(dishId)
          : await apiClient.updateCartItem(dishId, nextQty);
      setCart(updated);
      setPendingPreview(null);
      if (confirmationState === 'AWAITING_CONFIRMATION' || confirmationState === 'AWAITING_HIGH_VALUE_CONFIRMATION') {
        setConfirmationState(updated.items.length > 0 ? 'CART_READY' : 'IDLE');
      }
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Could not update cart.');
    }
  };

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    void sendMessage(input);
  };

  if (authLoading) {
    return <p className="py-12 text-center text-sm text-stone-600">Loading Genie workspace…</p>;
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-lg py-10">
        <div className="tg-card p-8 text-center">
          <h1 className="text-xl font-bold text-ink">Sign in to use Genie</h1>
          <p className="mt-2 text-sm text-stone-600">
            Genie applies your saved diet, listed allergen exclusions, delivery city, and authorized
            budget across every MCP tool call.
          </p>
          <div className="mt-6 flex justify-center gap-3">
            <Link href="/login" className="tg-btn-primary">
              Sign in
            </Link>
            <Link href="/signup" className="tg-btn-secondary">
              Create account
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const budgetUsedPct = cart
    ? Math.min(100, Math.round((cart.totalPaise / Math.max(1, cart.budgetPaise)) * 100))
    : 0;

  const CartPanelContent = (
    <div className="flex h-full flex-col gap-4">
      <div className="flex items-center justify-between border-b border-stone-200 pb-3">
        <div>
          <h2 className="text-sm font-bold text-ink">Live Cart</h2>
          {cart && <p className="text-[11px] text-stone-500">v{cart.version} · {user.profile?.city}</p>}
        </div>
        <Link href="/orders" className="text-xs font-semibold text-brand-700 hover:underline">
          Full view →
        </Link>
      </div>

      <div className="flex flex-wrap gap-1.5 text-[10px]">
        <span className="rounded-full bg-emerald-50 px-2 py-0.5 font-semibold text-ok">
          {user.profile?.diet}
        </span>
        {(user.profile?.allergens ?? []).map((a) => (
          <span key={a} className="rounded-full bg-amber-50 px-2 py-0.5 font-medium text-amber-800">
            no {a}
          </span>
        ))}
      </div>

      {!cart || cart.items.length === 0 ? (
        <p className="py-6 text-xs text-stone-500">
          Your cart is empty. Ask Genie for suggestions or tap Add on any recommendation card.
        </p>
      ) : (
        <div className="flex-1 space-y-3 overflow-y-auto pr-1">
          {cart.restaurant && (
            <div className="rounded-xl bg-stone-50 px-3 py-2 text-xs">
              <p className="font-semibold text-ink">{cart.restaurant.name}</p>
              <p className="text-[11px] text-stone-500">
                {cart.restaurant.cuisine} · {cart.restaurant.distanceKm} km
              </p>
            </div>
          )}

          <ul className="divide-y divide-stone-100 text-xs">
            {cart.items.map((item) => (
              <li key={item.dishId} className="flex items-center justify-between gap-2 py-2">
                <div className="min-w-0">
                  <p className="truncate font-medium text-ink">{item.name}</p>
                  <p className="text-[11px] text-stone-500">₹{item.unitPriceRupees.toFixed(0)} each</p>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    aria-label={`Decrease quantity of ${item.name}`}
                    onClick={() => void handleCartQty(item.dishId, item.quantity - 1)}
                    className="h-6 w-6 rounded-md border border-stone-300 text-xs hover:bg-stone-100"
                  >
                    −
                  </button>
                  <span className="w-4 text-center font-medium">{item.quantity}</span>
                  <button
                    type="button"
                    aria-label={`Increase quantity of ${item.name}`}
                    onClick={() => void handleCartQty(item.dishId, item.quantity + 1)}
                    className="h-6 w-6 rounded-md border border-stone-300 text-xs hover:bg-stone-100"
                  >
                    +
                  </button>
                </div>
              </li>
            ))}
          </ul>

          <div className="space-y-1.5 border-t border-stone-200 pt-3 text-xs">
            <div className="flex justify-between text-stone-600">
              <span>Subtotal</span>
              <span>₹{cart.subtotalRupees.toFixed(2)}</span>
            </div>
            <div className="flex justify-between text-stone-600">
              <span>Simulated delivery fee</span>
              <span>₹{cart.deliveryFeeRupees.toFixed(2)}</span>
            </div>
            <div className="flex justify-between text-sm font-bold text-ink">
              <span>Total</span>
              <span>₹{cart.totalRupees.toFixed(2)}</span>
            </div>
            {cart.eta && (
              <p className="text-[11px] text-stone-500">
                Simulated ETA: ~{cart.eta.totalMinutes} min ({cart.eta.prepMinutes} prep +{' '}
                {cart.eta.travelMinutes} travel)
              </p>
            )}
          </div>

          <div className="space-y-1">
            <div className="flex justify-between text-[11px] text-stone-600">
              <span>Budget used</span>
              <span>
                ₹{cart.totalRupees.toFixed(0)} / ₹{cart.budgetRupees.toFixed(0)}
              </span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-stone-200">
              <div
                className={`h-full rounded-full ${budgetUsedPct > 90 ? 'bg-amber-500' : 'bg-ok'}`}
                style={{ width: `${budgetUsedPct}%` }}
              />
            </div>
          </div>

          {confirmationState !== 'AWAITING_CONFIRMATION' &&
            confirmationState !== 'AWAITING_HIGH_VALUE_CONFIRMATION' && (
              <button
                type="button"
                disabled={streaming}
                onClick={() => void sendMessage('Preview my order')}
                className="tg-btn-primary w-full py-2 text-xs"
              >
                Preview order
              </button>
            )}
        </div>
      )}

      {lastOrder && (
        <div className="border-t border-stone-200 pt-3">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="text-xs font-bold text-ink">Latest Order</h3>
            <span className="rounded-full bg-stone-100 px-2 py-0.5 text-[10px] font-semibold text-ink">
              {lastOrder.status}
            </span>
          </div>
          <LiveOrderTracker initialOrder={lastOrder} onOrderUpdated={setLastOrder} />
        </div>
      )}
    </div>
  );

  return (
    <div className="space-y-3">
      {/* Mobile drawer controls */}
      <div className="flex items-center justify-between gap-2 lg:hidden">
        <button
          type="button"
          onClick={() => setSidebarOpen((p) => !p)}
          className="tg-btn-secondary py-1.5 px-3 text-xs"
        >
          Chats ({conversations.length})
        </button>
        <button
          type="button"
          onClick={() => setCartDrawerOpen((p) => !p)}
          className="tg-btn-secondary py-1.5 px-3 text-xs"
        >
          Cart ({cart?.itemCount ?? 0}) · ₹{(cart?.totalRupees ?? 0).toFixed(0)}
        </button>
      </div>

      <div className="grid gap-4 lg:grid-cols-12 lg:h-[calc(100vh-9.5rem)] min-h-[560px]">
        {/* Left Sidebar */}
        <aside
          className={`${
            sidebarOpen ? 'flex' : 'hidden'
          } tg-card flex-col p-4 lg:col-span-3 lg:flex lg:h-full overflow-hidden`}
        >
          <div className="flex items-center justify-between gap-2 border-b border-stone-200 pb-3">
            <span className="text-sm font-bold text-ink">Conversations</span>
            <button
              type="button"
              onClick={startNewChat}
              className="rounded-lg bg-brand-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-brand-700"
            >
              + New
            </button>
          </div>

          <div className="mt-3 flex-1 space-y-1 overflow-y-auto pr-1">
            {conversations.length === 0 ? (
              <p className="text-xs text-stone-500 py-3">No chats yet. Start ordering below.</p>
            ) : (
              conversations.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => void openConversation(c.id)}
                  className={`w-full rounded-xl px-3 py-2 text-left text-xs transition-colors ${
                    activeId === c.id
                      ? 'bg-brand-50 font-semibold text-brand-700'
                      : 'text-stone-700 hover:bg-stone-100'
                  }`}
                >
                  <p className="truncate">{c.title || 'Order chat'}</p>
                  <p className="text-[10px] text-stone-500">{c.confirmationState}</p>
                </button>
              ))
            )}
          </div>

          <div className="mt-3 space-y-1 border-t border-stone-200 pt-3 text-xs">
            <Link href="/restaurants" className="block rounded-lg px-2.5 py-1.5 text-stone-700 hover:bg-stone-100">
              Explore restaurants
            </Link>
            <Link href="/orders" className="block rounded-lg px-2.5 py-1.5 text-stone-700 hover:bg-stone-100">
              Orders &amp; tracking
            </Link>
            <Link href="/profile" className="block rounded-lg px-2.5 py-1.5 text-stone-700 hover:bg-stone-100">
              Dietary preferences
            </Link>
          </div>
        </aside>

        {/* Central Chat Workspace */}
        <section className="tg-card flex flex-col overflow-hidden lg:col-span-6 h-[70vh] lg:h-full">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 px-5 py-3">
            <div className="min-w-0">
              <h1 className="text-sm font-bold text-ink truncate">Genie Assistant</h1>
              <p className="text-[11px] text-stone-500 truncate">
                {user.profile?.city} · {user.profile?.diet} · budget ₹{user.profile?.defaultBudgetRupees}
              </p>
            </div>
            <span className="shrink-0 rounded-full bg-stone-100 px-2.5 py-0.5 text-[10px] font-semibold text-stone-700">
              {confirmationState}
            </span>
          </div>

          <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4 sm:px-5">
            {messages.length === 0 && !streaming && (
              <div className="space-y-4 py-8 text-center">
                <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-50 text-base font-bold text-brand-600 border border-brand-100">
                  TG
                </div>
                <div>
                  <h2 className="text-base font-bold text-ink">What are you craving today?</h2>
                  <p className="mt-1 text-xs text-stone-500">
                    Real MCP tools enforce your diet, listed allergens, and budget. Simulated orders only.
                  </p>
                </div>
                <div className="flex flex-wrap justify-center gap-2">
                  {STARTER_PROMPTS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => void sendMessage(prompt)}
                      className="rounded-full border border-stone-200 bg-canvas px-3.5 py-1.5 text-xs text-stone-700 transition-colors hover:border-brand-500 hover:bg-brand-50 hover:text-brand-700"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
              >
                {msg.toolTrace && msg.toolTrace.length > 0 && (
                  <ToolTraceAccordion traces={msg.toolTrace} />
                )}
                <div
                  className={`max-w-[90%] whitespace-pre-wrap rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                    msg.role === 'user'
                      ? 'bg-brand-600 text-white'
                      : 'border border-stone-200/80 bg-canvas text-ink'
                  }`}
                >
                  {msg.content}
                </div>
              </div>
            ))}

            {recommendations.length > 0 && !streaming && (
              <div className="space-y-2 pt-1">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-stone-500">
                  From MCP Catalogue (listed allergen info)
                </p>
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {recommendations.slice(0, 4).map((rec) => (
                    <div
                      key={rec.dishId}
                      className="flex flex-col justify-between gap-2.5 rounded-xl border border-stone-200 bg-white p-3"
                    >
                      <div className="flex items-start gap-2.5">
                        <CuisineIcon cuisine={rec.cuisine} />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-bold text-ink">{rec.dishName}</p>
                          <p className="truncate text-[11px] text-stone-500">
                            {rec.restaurantName} · {rec.cuisine}
                          </p>
                          <div className="mt-1 flex flex-wrap items-center gap-2 text-[10px] text-stone-600">
                            <DietDot vegType={rec.vegType} jainFriendly={rec.jainFriendly} />
                            <span>Spice {rec.spiceLevel}/5</span>
                            <span>~{rec.etaMinutes}m</span>
                            {rec.rating !== null && <span>{rec.rating.toFixed(1)}★</span>}
                          </div>
                          {rec.allergens.length > 0 && (
                            <p className="mt-1 text-[10px] text-amber-800">
                              Listed allergens: {rec.allergens.join(', ')}
                            </p>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center justify-between gap-2 border-t border-stone-100 pt-2">
                        <span className="text-xs font-bold text-ink">₹{rec.priceRupees.toFixed(0)}</span>
                        <button
                          type="button"
                          disabled={addingDishId === rec.dishId}
                          onClick={() => void handleQuickAdd(rec)}
                          className="rounded-lg bg-brand-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
                        >
                          {addingDishId === rec.dishId ? 'Adding…' : 'Add'}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {streaming && (
              <div className="flex flex-col items-start space-y-1.5">
                {liveTools.map((t, idx) => (
                  <span
                    key={`${t.toolName}-${idx}`}
                    className="rounded-full border border-brand-200 bg-brand-50 px-2.5 py-0.5 text-[11px] font-medium text-brand-700"
                  >
                    {t.label}
                  </span>
                ))}
                {streamingText ? (
                  <div className="max-w-[90%] whitespace-pre-wrap rounded-2xl border border-stone-200/80 bg-canvas px-4 py-2.5 text-sm text-ink">
                    {streamingText}
                  </div>
                ) : (
                  <p className="text-xs text-stone-500">Thinking…</p>
                )}
              </div>
            )}

            {budgetNotice && (
              <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
                <p className="font-semibold">Explicit budget authorization required</p>
                <p className="mt-1">
                  Requested ₹{budgetNotice.requested}, above your authorized profile budget of ₹
                  {budgetNotice.current}. Genie never raises budgets automatically.
                </p>
                <Link href="/profile" className="mt-1.5 inline-block font-semibold underline">
                  Update authorized budget in Preferences →
                </Link>
              </div>
            )}

            {pendingPreview &&
              (confirmationState === 'AWAITING_CONFIRMATION' ||
                confirmationState === 'AWAITING_HIGH_VALUE_CONFIRMATION') && (
                <div
                  role="region"
                  aria-label="Order confirmation"
                  className={`rounded-2xl border p-4 text-xs space-y-2.5 ${
                    confirmationState === 'AWAITING_HIGH_VALUE_CONFIRMATION'
                      ? 'border-amber-400 bg-amber-50'
                      : 'border-brand-300 bg-brand-50/70'
                  }`}
                >
                  <p className="text-sm font-bold text-ink">
                    {confirmationState === 'AWAITING_HIGH_VALUE_CONFIRMATION'
                      ? 'Final Confirmation Required (Above ₹2,000)'
                      : 'Review & Confirm Simulated Order'}
                  </p>
                  <p className="text-stone-700">
                    <strong>{pendingPreview.restaurant.name}</strong> · Total{' '}
                    <strong>₹{pendingPreview.totalRupees.toFixed(2)}</strong> · Simulated ETA{' '}
                    <strong>{pendingPreview.etaMinutes} min</strong>
                  </p>
                  <p className="text-[11px] text-stone-600">
                    Profile applied: {pendingPreview.dietSnapshot}
                    {pendingPreview.allergensSnapshot.length
                      ? ` · excluding listed ${pendingPreview.allergensSnapshot.join(', ')}`
                      : ''}
                  </p>
                  <ul className="space-y-0.5 text-stone-700">
                    {pendingPreview.items.map((item) => (
                      <li key={item.dishId}>
                        {item.quantity}× {item.name} — ₹{item.lineTotalRupees.toFixed(0)}
                      </li>
                    ))}
                  </ul>
                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      type="button"
                      disabled={streaming || confirmBusy}
                      onClick={() => void handleConfirmAction('confirm')}
                      className={`rounded-xl px-4 py-2 text-xs font-semibold text-white disabled:opacity-50 ${
                        confirmationState === 'AWAITING_HIGH_VALUE_CONFIRMATION'
                          ? 'bg-amber-600 hover:bg-amber-700'
                          : 'bg-ok hover:bg-emerald-700'
                      }`}
                    >
                      {confirmBusy
                        ? 'Processing…'
                        : confirmationState === 'AWAITING_HIGH_VALUE_CONFIRMATION'
                          ? 'Confirm High-Value Order'
                          : 'Confirm Order'}
                    </button>
                    <button
                      type="button"
                      disabled={streaming || confirmBusy}
                      onClick={() => void handleConfirmAction('cancel')}
                      className="rounded-xl border border-stone-300 bg-white px-4 py-2 text-xs font-semibold text-ink hover:bg-stone-50"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}

            {error && (
              <div
                role="alert"
                className="rounded-xl border border-danger/30 bg-red-50 px-3.5 py-2.5 text-xs text-danger"
              >
                {error}
              </div>
            )}

            <div ref={bottomRef} />
          </div>

          <form onSubmit={handleSubmit} className="border-t border-stone-200 bg-white p-3 space-y-1.5">
            <div className="flex gap-2">
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Ask Genie for food, edit cart, preview, or track…"
                aria-label="Message Genie"
                disabled={streaming}
                maxLength={2000}
                className="tg-input py-2"
              />
              <button
                type="submit"
                disabled={streaming || !input.trim()}
                className="tg-btn-primary shrink-0 px-5 py-2"
              >
                Send
              </button>
            </div>
            {usageNote && <p className="text-[10px] text-stone-400 text-right">{usageNote}</p>}
          </form>
        </section>

        {/* Right Live Cart Panel */}
        <aside
          className={`${
            cartDrawerOpen ? 'block' : 'hidden'
          } tg-card p-4 lg:col-span-3 lg:block lg:h-full overflow-y-auto`}
        >
          {CartPanelContent}
        </aside>
      </div>
    </div>
  );
}
