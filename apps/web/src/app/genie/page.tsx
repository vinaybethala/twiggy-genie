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
  TimeOfDaySuggestionsResponseDto,
  ToolTraceDto,
} from '@twiggy/shared';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { BrandMark } from '@/components/BrandMark';
import { EmptyCartIllustration } from '@/components/EmptyIllustrations';
import { CuisineIcon, DietDot } from '@/components/FoodBadges';
import { formatReadableOrderStatus, LiveOrderTracker } from '@/components/OrderTracker';
import { SafeMarkdown } from '@/components/SafeMarkdown';
import { useAuth } from '@/hooks/useAuth';
import { useVoice, VOICE_LANGUAGE_OPTIONS, type VoiceLanguage } from '@/hooks/useVoice';
import { ApiClientError, apiClient, streamAgentRequest } from '@/lib/api';

const STARTER_PROMPTS = [
  'Spicy vegetarian food under ₹300',
  'High-protein lunch',
  'Jain-friendly dinner',
  'Something quick with no peanuts',
  'Mujhe kuch tasty aur spicy chahiye',
  'Show my usual order',
  'Find affordable evening snacks',
];

const STATE_LABELS: Readonly<Record<ConfirmationState, string>> = {
  IDLE: 'Ready to help',
  CART_READY: 'Cart ready',
  AWAITING_CONFIRMATION: 'Review your order',
  AWAITING_HIGH_VALUE_CONFIRMATION: 'Confirm high-value order',
  PLACING_ORDER: 'Placing order…',
  ORDER_PLACED: 'Order confirmed',
  CANCELLED: 'Preview cancelled',
};

const STATE_BADGE_CLASSES: Readonly<Record<ConfirmationState, string>> = {
  IDLE: 'bg-stone-100 text-stone-700',
  CART_READY: 'bg-brand-50 text-brand-700 border border-brand-200',
  AWAITING_CONFIRMATION: 'bg-amber-50 text-amber-800 border border-amber-200',
  AWAITING_HIGH_VALUE_CONFIRMATION: 'bg-amber-100 text-amber-900 border border-amber-300',
  PLACING_ORDER: 'bg-stone-100 text-stone-700',
  ORDER_PLACED: 'bg-emerald-50 text-ok border border-emerald-200',
  CANCELLED: 'bg-stone-100 text-stone-600',
};

interface UsageInfo {
  provider: string;
  model: string;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  latencyMs: number;
  toolCallCount: number;
}

const DELIVERY_FEE_RUPEES = 0;

function getFriendlyStateLabel(state: ConfirmationState): string {
  return STATE_LABELS[state] ?? 'Ready to help';
}

const READABLE_TOOL_LABELS: Readonly<Record<string, string>> = {
  search_restaurants: 'Searching compatible restaurants',
  get_menu: 'Checking menu availability',
  add_to_cart: 'Updating your cart',
  view_cart: 'Checking your cart',
  preview_order: 'Preparing secure order preview',
  place_order: 'Confirming simulated order',
  track_order: 'Tracking delivery status',
  cancel_order: 'Cancelling simulated order',
};

function ToolActivityTimeline({ traces }: { traces: ToolTraceDto[] }) {
  const [open, setOpen] = useState(false);
  if (traces.length === 0) return null;
  const anyBlocked = traces.some((t) => !t.success);

  return (
    <div className="mb-1.5 w-full max-w-[92%]">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className="inline-flex items-center gap-1.5 rounded-full border border-stone-200 bg-white px-2.5 py-0.5 text-[10px] font-medium text-stone-700 hover:border-brand-300 hover:bg-brand-50/40"
      >
        <span
          aria-hidden="true"
          className={`h-1.5 w-1.5 rounded-full ${anyBlocked ? 'bg-amber-500' : 'bg-ok'}`}
        />
        <span>
          {traces.length} verified MCP step{traces.length === 1 ? '' : 's'}
        </span>
        <span className="text-stone-400">{open ? '▲' : '▼'}</span>
      </button>

      {open && (
        <ol className="mt-1.5 space-y-1.5 rounded-xl border border-stone-200 bg-white p-2.5 text-[11px] shadow-sm">
          {traces.map((t, idx) => (
            <li key={`${t.toolName}-${idx}`} className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 items-start gap-2">
                <span
                  aria-hidden="true"
                  className={`mt-1 h-2 w-2 shrink-0 rounded-full ${
                    t.success ? 'bg-ok' : 'bg-danger'
                  }`}
                />
                <div className="min-w-0">
                  <p className="font-medium text-ink">
                    {READABLE_TOOL_LABELS[t.toolName] ?? t.label}
                  </p>
                  <p className="font-mono text-[10px] text-stone-500">{t.toolName}</p>
                </div>
              </div>
              <span
                className={`shrink-0 text-[10px] font-semibold ${
                  t.success ? 'text-ok' : 'text-danger'
                }`}
              >
                {t.success ? 'ok' : t.errorCode ?? 'rejected'}
                {t.durationMs > 0 ? ` · ${t.durationMs}ms` : ''}
              </span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

function extractRequestedPreferences(messages: AgentMessageDto[]): {
  spice: string | null;
  maxEtaMin: number | null;
} {
  let spice: string | null = null;
  let maxEtaMin: number | null = null;

  for (const m of messages) {
    if (m.role !== 'user') continue;
    const text = m.content.toLowerCase();
    if (/\b(less spicy|mild|not spicy|kam spicy)\b/.test(text)) spice = 'Mild / less spicy';
    else if (/\b(very spicy|extra spicy|teekha|bahut spicy)\b/.test(text)) spice = 'Extra spicy';
    else if (/\bspicy\b/.test(text)) spice = 'Spicy';

    const etaMatch = text.match(/(?:within|under|in|less than)\s*(\d{1,3})\s*(?:min|mins|minutes?)\b/);
    if (etaMatch?.[1]) {
      const val = Number.parseInt(etaMatch[1], 10);
      if (val >= 5 && val <= 180) maxEtaMin = val;
    }
  }
  return { spice, maxEtaMin };
}

function getRecommendationStatus(params: {
  rec: FoodRecommendationDto;
  cart: CartDto | null;
  effectiveBudgetRupees: number;
  diet: string;
  allergens: string[];
}): { compatible: boolean; label: string } {
  const { rec, cart, effectiveBudgetRupees, diet, allergens } = params;
  if (diet === 'veg' && rec.vegType !== 'veg') {
    return { compatible: false, label: 'Does not match your vegetarian preference' };
  }
  if (diet === 'jain' && (rec.vegType !== 'veg' || !rec.jainFriendly)) {
    return { compatible: false, label: 'Does not match your Jain preference' };
  }
  if (diet === 'eggetarian' && rec.vegType === 'nonveg') {
    return { compatible: false, label: 'Does not match your eggetarian preference' };
  }
  const hitAllergen = rec.allergens.find((a) => allergens.includes(a));
  if (hitAllergen) {
    return { compatible: false, label: `Contains an excluded allergen (${hitAllergen})` };
  }
  const inCart = cart?.items.some((item) => item.dishId === rec.dishId);
  if (inCart) {
    return { compatible: true, label: 'In cart' };
  }
  if (cart && cart.items.length > 0 && cart.restaurant && cart.restaurant.id !== rec.restaurantId) {
    return { compatible: false, label: 'Cart has items from another restaurant' };
  }
  const currentSubtotal = cart?.subtotalRupees ?? 0;
  const projectedTotal = currentSubtotal + rec.priceRupees + DELIVERY_FEE_RUPEES;
  if (projectedTotal > effectiveBudgetRupees) {
    return { compatible: false, label: `Exceeds your active budget (₹${effectiveBudgetRupees})` };
  }
  return { compatible: true, label: 'Matches your listed restrictions' };
}

function RecommendationGrid({
  items,
  cart,
  effectiveBudgetRupees,
  diet,
  allergens,
  addingDishId,
  onAdd,
}: {
  items: FoodRecommendationDto[];
  cart: CartDto | null;
  effectiveBudgetRupees: number;
  diet: string;
  allergens: string[];
  addingDishId: string | null;
  onAdd: (rec: FoodRecommendationDto) => void;
}) {
  return (
    <div className="mt-2 w-full max-w-[96%] space-y-1.5">
      <p className="text-[10px] font-semibold uppercase tracking-wide text-stone-500">
        Catalogue matches · listed allergen info
      </p>
      <div className="grid gap-2 sm:grid-cols-2">
        {items.slice(0, 6).map((rec) => {
          const status = getRecommendationStatus({
            rec,
            cart,
            effectiveBudgetRupees,
            diet,
            allergens,
          });
          return (
            <div
              key={rec.dishId}
              className="flex min-w-0 flex-col justify-between gap-2 rounded-xl border border-stone-200/90 bg-white p-2.5 transition-colors hover:border-stone-300"
            >
              <div className="flex items-start gap-2 min-w-0">
                <CuisineIcon
                  cuisine={rec.cuisine}
                  dishName={rec.dishName}
                  vegType={rec.vegType}
                  jainFriendly={rec.jainFriendly}
                />
                <div className="min-w-0 flex-1">
                  <p className="line-clamp-2 text-xs font-semibold leading-snug text-ink">
                    {rec.dishName}
                  </p>
                  <p className="mt-0.5 truncate text-[11px] text-stone-500">
                    {rec.restaurantName}
                  </p>
                  <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-stone-600">
                    <DietDot vegType={rec.vegType} jainFriendly={rec.jainFriendly} />
                    <span>Spice {rec.spiceLevel}/5</span>
                    <span>~{rec.etaMinutes}m</span>
                    {rec.rating !== null && <span>{rec.rating.toFixed(1)}★</span>}
                  </div>
                  {rec.allergens.length > 0 && (
                    <p className="mt-0.5 text-[10px] text-amber-800">
                      Listed: {rec.allergens.join(', ')}
                    </p>
                  )}
                </div>
              </div>
              <div className="flex items-center justify-between gap-2 border-t border-stone-100 pt-1.5">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="text-xs font-bold text-ink">₹{rec.priceRupees.toFixed(0)}</span>
                  <span
                    className={`truncate rounded-full px-1.5 py-0.5 text-[9px] font-medium ${
                      status.compatible
                        ? 'bg-emerald-50 text-ok'
                        : 'bg-amber-50 text-amber-800'
                    }`}
                  >
                    {status.label}
                  </span>
                </div>
                <button
                  type="button"
                  disabled={addingDishId === rec.dishId || !status.compatible}
                  onClick={() => onAdd(rec)}
                  aria-label={`Add ${rec.dishName} to cart`}
                  className="shrink-0 rounded-lg bg-brand-600 px-2.5 py-1 text-[11px] font-semibold text-white transition-colors hover:bg-brand-700 disabled:cursor-not-allowed disabled:bg-stone-200 disabled:text-stone-500"
                >
                  {addingDishId === rec.dishId
                    ? 'Adding…'
                    : status.label === 'In cart'
                      ? 'Add +1'
                      : 'Add'}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function GenieWorkspace() {
  const searchParams = useSearchParams();
  const { user, loading: authLoading } = useAuth();
  const promptAppliedRef = useRef(false);
  const [conversations, setConversations] = useState<ConversationSummaryDto[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [stateVersion, setStateVersion] = useState<number>(1);
  const [messages, setMessages] = useState<AgentMessageDto[]>([]);
  const [confirmationState, setConfirmationState] = useState<ConfirmationState>('IDLE');
  const [pendingPreview, setPendingPreview] = useState<PendingPreviewSummaryDto | null>(null);
  const [activeBudgetRupees, setActiveBudgetRupees] = useState<number | null>(null);
  const [activeDiet, setActiveDiet] = useState<string | null>(null);
  const [activeAllergens, setActiveAllergens] = useState<string[]>([]);
  const [cart, setCart] = useState<CartDto | null>(null);
  const [lastOrder, setLastOrder] = useState<OrderDto | null>(null);
  const [budgetNotice, setBudgetNotice] = useState<{
    requested: number;
    current: number;
  } | null>(null);

  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [previewBusy, setPreviewBusy] = useState(false);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [addingDishId, setAddingDishId] = useState<string | null>(null);
  const [streamingText, setStreamingText] = useState('');
  const [liveTools, setLiveTools] = useState<ToolTraceDto[]>([]);
  const [error, setError] = useState<string | null>(null);

  // Expandable Developer Details (hidden by default from customer view)
  const [devOpen, setDevOpen] = useState(false);
  const [lastUsage, setLastUsage] = useState<UsageInfo | null>(null);
  const [lastTraces, setLastTraces] = useState<ToolTraceDto[]>([]);

  // Phase 6.5 — Time-of-day food suggestions (zero LLM calls, real catalogue)
  const [timeSuggestions, setTimeSuggestions] = useState<TimeOfDaySuggestionsResponseDto | null>(
    null,
  );

  // Phase 6.5 — Browser-native Voice Input & Output (₹0)
  const handleFinalTranscript = useCallback((transcript: string) => {
    setInput((prev) => (prev.trim() ? `${prev.trim()} ${transcript}` : transcript));
  }, []);
  const voice = useVoice({ onFinalTranscript: handleFinalTranscript });

  // Mobile drawers
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [cartDrawerOpen, setCartDrawerOpen] = useState(false);

  const bottomRef = useRef<HTMLDivElement | null>(null);

  const profileBudgetRupees = user?.profile?.defaultBudgetRupees ?? 500;
  const effectiveBudgetRupees = useMemo(() => {
    const candidates = [profileBudgetRupees];
    if (activeBudgetRupees !== null) candidates.push(activeBudgetRupees);
    if (cart?.budgetRupees !== undefined) candidates.push(cart.budgetRupees);
    return Math.min(...candidates);
  }, [activeBudgetRupees, cart?.budgetRupees, profileBudgetRupees]);

  const isStricterConvBudget = effectiveBudgetRupees < profileBudgetRupees;
  const displayedDiet = activeDiet ?? user?.profile?.diet ?? 'veg';
  const displayedAllergens = useMemo(() => {
    const set = new Set<string>([...(user?.profile?.allergens ?? []), ...activeAllergens]);
    return Array.from(set).sort();
  }, [activeAllergens, user?.profile?.allergens]);

  const requestedPrefs = useMemo(() => extractRequestedPreferences(messages), [messages]);

  useEffect(() => {
    if (promptAppliedRef.current) return;
    const prefill = searchParams.get('prompt');
    if (prefill?.trim()) {
      promptAppliedRef.current = true;
      setInput(prefill.trim().slice(0, 2000));
    }
  }, [searchParams]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, streamingText, pendingPreview]);

  const loadSidebarAndCart = useCallback(
    async (convId?: string | null) => {
      try {
        const [{ conversations: list }, { cart: currentCart }] = await Promise.all([
          apiClient.listConversations(),
          apiClient.getCart(undefined, convId ?? undefined),
        ]);
        setConversations(list);
        setCart(currentCart);
        const targetId = convId ?? activeId;
        if (targetId) {
          const match = list.find((c) => c.id === targetId);
          if (match) {
            setActiveBudgetRupees(match.activeBudgetRupees);
            setActiveDiet(match.activeDiet);
            setActiveAllergens(match.activeAllergens);
          }
        }
      } catch {
        // Keep UI responsive.
      }
    },
    [activeId],
  );

  const openConversation = useCallback(async (id: string) => {
    setError(null);
    setBudgetNotice(null);
    setSidebarOpen(false);
    setLastUsage(null);
    setLastTraces([]);
    try {
      const [{ conversation }, { cart: currentCart }] = await Promise.all([
        apiClient.getConversation(id),
        apiClient.getCart(undefined, id),
      ]);
      setActiveId(conversation.id);
      setStateVersion(conversation.stateVersion);
      setMessages(conversation.messages);
      setConfirmationState(conversation.confirmationState);
      setPendingPreview(conversation.pendingPreview);
      setActiveBudgetRupees(conversation.activeBudgetRupees);
      setActiveDiet(conversation.activeDiet);
      setActiveAllergens(conversation.activeAllergens);
      setCart(currentCart);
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
      void loadSidebarAndCart(null);
      const localNow = new Date();
      apiClient
        .getTimeOfDaySuggestions({
          hour: localNow.getHours(),
          minute: localNow.getMinutes(),
          limit: 4,
        })
        .then((res) => setTimeSuggestions(res))
        .catch(() => setTimeSuggestions(null));
    }
  }, [authLoading, loadSidebarAndCart, user]);

  useEffect(() => {
    const onLocationUpdated = () => {
      setPendingPreview(null);
      setConfirmationState((prev) =>
        prev === 'AWAITING_CONFIRMATION' || prev === 'AWAITING_HIGH_VALUE_CONFIRMATION'
          ? 'CART_READY'
          : prev,
      );
      void loadSidebarAndCart(activeId);
    };
    window.addEventListener('twiggy:location-updated', onLocationUpdated);
    return () => window.removeEventListener('twiggy:location-updated', onLocationUpdated);
  }, [activeId, loadSidebarAndCart]);

  const startNewChat = async () => {
    setActiveId(null);
    setStateVersion(1);
    setMessages([]);
    setConfirmationState('IDLE');
    setPendingPreview(null);
    setActiveBudgetRupees(null);
    setActiveDiet(null);
    setActiveAllergens([]);
    setLastOrder(null);
    setLiveTools([]);
    setStreamingText('');
    setBudgetNotice(null);
    setLastUsage(null);
    setLastTraces([]);
    setError(null);
    setSidebarOpen(false);
    try {
      const { cart: freshCart } = await apiClient.getCart();
      setCart(freshCart);
    } catch {
      // Ignore transient cart refresh errors.
    }
  };

  const handleSseEvent = useCallback(
    (
      event: AgentSseEvent,
      accText: { current: string },
      accTools: ToolTraceDto[],
      accRecs: FoodRecommendationDto[],
      accConvId: { current: string | null },
    ) => {
      switch (event.type) {
        case 'conversation':
          accConvId.current = event.conversationId;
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
        case 'recommendations': {
          const seen = new Set(accRecs.map((r) => r.dishId));
          for (const item of event.items) {
            if (!seen.has(item.dishId)) {
              seen.add(item.dishId);
              accRecs.push(item);
            }
          }
          break;
        }
        case 'cart_updated':
          setCart(event.cart);
          if (event.cart.effectiveBudgetSource === 'conversation') {
            setActiveBudgetRupees(event.cart.budgetRupees);
          }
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
          void apiClient
            .getCart(undefined, accConvId.current ?? undefined)
            .then(({ cart: c }) => setCart(c))
            .catch(() => {});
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
            setLastUsage({
              provider: event.usage.provider,
              model: event.usage.model,
              promptTokens: event.usage.promptTokens,
              completionTokens: event.usage.completionTokens,
              totalTokens: event.usage.totalTokens,
              latencyMs: event.usage.latencyMs,
              toolCallCount: accTools.length,
            });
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
    voice.stopListening();
    voice.stopSpeaking();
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
    const accRecs: FoodRecommendationDto[] = [];
    const accConvId = { current: activeId };

    try {
      await streamAgentRequest({
        path: '/api/agent/chat',
        body: {
          ...(activeId ? { conversationId: activeId } : {}),
          message: trimmed,
        },
        onEvent: (event) => handleSseEvent(event, accText, accTools, accRecs, accConvId),
      });

      setLastTraces(accTools);

      if (accText.current.trim() || accRecs.length > 0) {
        const msgId = `local-asst-${Date.now()}`;
        setMessages((prev) => [
          ...prev,
          {
            id: msgId,
            role: 'assistant',
            content: accText.current,
            ...(accTools.length > 0 ? { toolTrace: accTools } : {}),
            ...(accRecs.length > 0 ? { recommendations: accRecs } : {}),
            createdAt: new Date().toISOString(),
          },
        ]);
        if (voice.autoSpeak && accText.current.trim()) {
          voice.speak(accText.current, msgId);
        }
      }
      await loadSidebarAndCart(accConvId.current);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to reach Genie right now.');
    } finally {
      setStreaming(false);
      setStreamingText('');
      setLiveTools([]);
    }
  };

  /**
   * Direct deterministic order preview button (1 real MCP `preview_order` call, 0 LLM tokens).
   */
  const handleDeterministicPreview = async () => {
    if (streaming || previewBusy) return;
    setError(null);
    setBudgetNotice(null);
    setPreviewBusy(true);
    setStreaming(true);
    setStreamingText('');
    setLiveTools([]);
    setCartDrawerOpen(false);

    const accText = { current: '' };
    const accTools: ToolTraceDto[] = [];
    const accRecs: FoodRecommendationDto[] = [];
    const accConvId = { current: activeId };

    try {
      let convId = activeId;
      if (!convId) {
        const { conversation } = await apiClient.createConversation();
        convId = conversation.id;
        accConvId.current = convId;
        setActiveId(convId);
        setStateVersion(conversation.stateVersion);
      }

      await streamAgentRequest({
        path: `/api/agent/conversations/${encodeURIComponent(convId)}/preview`,
        body: {},
        onEvent: (event) => handleSseEvent(event, accText, accTools, accRecs, accConvId),
      });

      setLastTraces(accTools);

      if (accText.current.trim()) {
        const msgId = `local-preview-${Date.now()}`;
        setMessages((prev) => [
          ...prev,
          {
            id: msgId,
            role: 'assistant',
            content: accText.current,
            ...(accTools.length > 0 ? { toolTrace: accTools } : {}),
            createdAt: new Date().toISOString(),
          },
        ]);
        if (voice.autoSpeak) {
          voice.speak(accText.current, msgId);
        }
      }
      await loadSidebarAndCart(convId);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to preview your order.');
    } finally {
      setPreviewBusy(false);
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
    const accRecs: FoodRecommendationDto[] = [];
    const accConvId = { current: activeId };

    try {
      await streamAgentRequest({
        path: `/api/agent/conversations/${encodeURIComponent(activeId)}/confirm`,
        body: {
          action,
          expectedStateVersion: stateVersion,
          ...(pendingPreview ? { expectedCartVersion: pendingPreview.cartVersion } : {}),
        },
        onEvent: (event) => handleSseEvent(event, accText, accTools, accRecs, accConvId),
      });

      setLastTraces(accTools);

      if (action === 'cancel') {
        setPendingPreview(null);
      }

      if (accText.current.trim()) {
        const msgId = `local-confirm-${Date.now()}`;
        setMessages((prev) => [
          ...prev,
          {
            id: msgId,
            role: 'assistant',
            content: accText.current,
            ...(accTools.length > 0 ? { toolTrace: accTools } : {}),
            createdAt: new Date().toISOString(),
          },
        ]);
        if (voice.autoSpeak) {
          voice.speak(accText.current, msgId);
        }
      }
      await loadSidebarAndCart(activeId);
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
      if (
        confirmationState === 'AWAITING_CONFIRMATION' ||
        confirmationState === 'AWAITING_HIGH_VALUE_CONFIRMATION'
      ) {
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
          ? await apiClient.removeCartItem(dishId, activeId ?? undefined)
          : await apiClient.updateCartItem(dishId, nextQty, undefined, activeId ?? undefined);
      setCart(updated);
      setPendingPreview(null);
      if (
        confirmationState === 'AWAITING_CONFIRMATION' ||
        confirmationState === 'AWAITING_HIGH_VALUE_CONFIRMATION'
      ) {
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
    return (
      <div className="flex flex-1 items-center justify-center py-12">
        <p className="text-sm text-stone-600">Loading Genie workspace…</p>
      </div>
    );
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

  const cartOverActiveBudget = Boolean(cart && cart.items.length > 0 && cart.totalRupees > effectiveBudgetRupees);
  const budgetUsedPct = cart
    ? Math.min(100, Math.round((cart.totalRupees / Math.max(1, effectiveBudgetRupees)) * 100))
    : 0;

  const CartPanelContent = (
    <div className="flex h-full min-h-0 flex-col gap-3">
      <div className="flex shrink-0 items-center justify-between border-b border-stone-200 pb-2.5">
        <div className="min-w-0">
          <h2 className="text-sm font-bold text-ink">Live Cart</h2>
          <p className="truncate text-[11px] text-stone-500">
            {cart?.itemCount ? `${cart.itemCount} item${cart.itemCount === 1 ? '' : 's'} · ` : ''}
            {user.profile?.city}
          </p>
        </div>
        <Link href="/orders" className="shrink-0 text-xs font-semibold text-brand-700 hover:underline">
          Orders →
        </Link>
      </div>

      <div className="flex shrink-0 flex-wrap gap-1.5 text-[10px]">
        <span className="rounded-full bg-emerald-50 px-2 py-0.5 font-semibold text-ok">
          {displayedDiet}
        </span>
        {displayedAllergens.map((a) => (
          <span key={a} className="rounded-full bg-amber-50 px-2 py-0.5 font-medium text-amber-800">
            no {a}
          </span>
        ))}
        {isStricterConvBudget && (
          <span className="rounded-full bg-brand-50 px-2 py-0.5 font-semibold text-brand-700">
            chat budget ₹{effectiveBudgetRupees}
          </span>
        )}
      </div>

      {!cart || cart.items.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center overflow-y-auto px-2 py-6 text-center">
          <EmptyCartIllustration />
          <p className="mt-2 text-xs font-semibold text-ink">Your cart is empty</p>
          <p className="mt-1 max-w-[210px] text-[11px] leading-relaxed text-stone-500">
            Ask Genie for suggestions or tap Add on any compatible dish card.
          </p>
          <p className="mt-3 rounded-full bg-canvas px-3 py-1 text-[11px] text-stone-600">
            Effective budget: <strong className="text-ink">₹{effectiveBudgetRupees}</strong>
            {isStricterConvBudget ? ` (default ₹${profileBudgetRupees})` : ''}
          </p>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pr-1">
          {cart.restaurant && (
            <div className="rounded-xl bg-stone-50 px-3 py-2 text-xs">
              <p className="font-semibold text-ink">{cart.restaurant.name}</p>
              <p className="text-[11px] text-stone-500">
                {cart.restaurant.cuisine} · {cart.restaurant.distanceKm} km away
              </p>
            </div>
          )}

          <ul className="divide-y divide-stone-100 text-xs">
            {cart.items.map((item) => (
              <li key={item.dishId} className="flex items-center justify-between gap-2 py-2">
                <div className="flex min-w-0 items-center gap-2">
                  <CuisineIcon
                    cuisine={cart.restaurant?.cuisine ?? ''}
                    dishName={item.name}
                    vegType={item.vegType}
                    jainFriendly={item.jainFriendly}
                    size={36}
                  />
                  <div className="min-w-0">
                    <p className="line-clamp-2 font-medium leading-snug text-ink">{item.name}</p>
                    <p className="text-[11px] text-stone-500">₹{item.unitPriceRupees.toFixed(0)} each</p>
                  </div>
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

          <div className="space-y-1 border-t border-stone-200 pt-2.5 text-xs">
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
                {cart.eta.usesCityCenterFallback ? ' · approx. city center' : ''}
              </p>
            )}
            <p className="truncate text-[11px] text-stone-500" title={user.profile?.address ?? ''}>
              Deliver to:{' '}
              <span className="font-medium text-ink">
                {user.profile?.address ?? `${user.profile?.city} (city center fallback)`}
              </span>
            </p>
            {cart.restaurant && user.profile?.city && cart.restaurant.city !== user.profile.city && (
              <p className="rounded-lg border border-amber-300 bg-amber-50 px-2 py-1 text-[10px] text-amber-900">
                Cart is from {cart.restaurant.city}, while your selected city is {user.profile.city}.
              </p>
            )}
          </div>

          <div className="space-y-1">
            <div className="flex justify-between text-[11px] text-stone-600">
              <span>{isStricterConvBudget ? 'Active budget' : 'Budget used'}</span>
              <span className={cartOverActiveBudget ? 'font-semibold text-danger' : ''}>
                ₹{cart.totalRupees.toFixed(0)} / ₹{effectiveBudgetRupees.toFixed(0)}
              </span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-stone-200">
              <div
                className={`h-full rounded-full transition-all ${
                  cartOverActiveBudget ? 'bg-danger' : budgetUsedPct > 90 ? 'bg-amber-500' : 'bg-ok'
                }`}
                style={{ width: `${budgetUsedPct}%` }}
              />
            </div>
            {isStricterConvBudget && (
              <p className="text-[10px] text-stone-500">
                Profile default: ₹{profileBudgetRupees} · Chat limit: ₹{effectiveBudgetRupees}
              </p>
            )}
            {cartOverActiveBudget && (
              <p className="rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-[11px] text-danger">
                Cart exceeds your active ₹{effectiveBudgetRupees} budget. Reduce items before previewing.
              </p>
            )}
          </div>

          {confirmationState !== 'AWAITING_CONFIRMATION' &&
            confirmationState !== 'AWAITING_HIGH_VALUE_CONFIRMATION' && (
              <button
                type="button"
                disabled={streaming || previewBusy || cartOverActiveBudget}
                onClick={() => void handleDeterministicPreview()}
                className="tg-btn-primary w-full shrink-0 py-2 text-xs"
              >
                {previewBusy ? 'Preparing preview…' : 'Review Order'}
              </button>
            )}
        </div>
      )}

      {lastOrder && (
        <div className="shrink-0 border-t border-stone-200 pt-2.5">
          <div className="mb-1.5 flex items-center justify-between">
            <h3 className="text-xs font-bold text-ink">Latest Order</h3>
            <span className="rounded-full bg-brand-50 px-2 py-0.5 text-[10px] font-semibold text-brand-700">
              {formatReadableOrderStatus(lastOrder.status)}
            </span>
          </div>
          <LiveOrderTracker initialOrder={lastOrder} onOrderUpdated={setLastOrder} />
        </div>
      )}
    </div>
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2.5 min-w-0 lg:overflow-hidden">
      {/* Mobile drawer controls */}
      <div className="flex shrink-0 items-center justify-between gap-2 lg:hidden">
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

      <div className="grid min-h-0 min-w-0 flex-1 gap-3 lg:grid-cols-12 lg:overflow-hidden">
        {/* Left Sidebar */}
        <aside
          className={`${
            sidebarOpen ? 'flex' : 'hidden'
          } tg-card min-h-0 min-w-0 flex-col p-3.5 lg:col-span-3 lg:flex lg:overflow-hidden`}
        >
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-stone-200 pb-2.5">
            <span className="text-sm font-bold text-ink">Conversations</span>
            <button
              type="button"
              onClick={() => void startNewChat()}
              className="rounded-lg bg-brand-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-brand-700"
            >
              + New
            </button>
          </div>

          <div className="mt-2 min-h-0 flex-1 space-y-1 overflow-y-auto pr-1">
            {conversations.length === 0 ? (
              <p className="py-3 text-xs text-stone-500">No chats yet. Start ordering with Genie.</p>
            ) : (
              conversations.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => void openConversation(c.id)}
                  className={`w-full rounded-xl px-2.5 py-2 text-left text-xs transition-colors ${
                    activeId === c.id
                      ? 'bg-brand-50 font-semibold text-brand-700'
                      : 'text-stone-700 hover:bg-stone-100'
                  }`}
                >
                  <p className="truncate">{c.title || 'Order chat'}</p>
                  <p className="mt-0.5 text-[10px] font-normal text-stone-500">
                    {getFriendlyStateLabel(c.confirmationState)}
                  </p>
                </button>
              ))
            )}
          </div>

          <div className="mt-2 shrink-0 space-y-0.5 border-t border-stone-200 pt-2.5 text-xs">
            <Link
              href="/restaurants"
              className="block rounded-lg px-2.5 py-1.5 text-stone-700 hover:bg-stone-100"
            >
              Explore restaurants
            </Link>
            <Link
              href="/orders"
              className="block rounded-lg px-2.5 py-1.5 text-stone-700 hover:bg-stone-100"
            >
              Orders &amp; live tracking
            </Link>
            <Link
              href="/profile"
              className="block rounded-lg px-2.5 py-1.5 text-stone-700 hover:bg-stone-100"
            >
              Dietary preferences
            </Link>
          </div>
        </aside>

        {/* Central Chat Workspace */}
        <section className="tg-card flex min-h-[500px] min-w-0 flex-col overflow-hidden lg:col-span-6 lg:min-h-0">
          {/* Header */}
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-stone-200 px-4 py-2.5">
            <div className="min-w-0">
              <h1 className="truncate text-sm font-bold text-ink">Genie Assistant</h1>
              <p className="truncate text-[11px] text-stone-500">
                {user.profile?.city} · {displayedDiet} ·{' '}
                {isStricterConvBudget
                  ? `Active budget ₹${effectiveBudgetRupees} (Profile ₹${profileBudgetRupees})`
                  : `Budget ₹${effectiveBudgetRupees}`}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${STATE_BADGE_CLASSES[confirmationState]}`}
              >
                {getFriendlyStateLabel(confirmationState)}
              </span>
              <button
                type="button"
                aria-expanded={devOpen}
                onClick={() => setDevOpen((prev) => !prev)}
                className="rounded-full border border-stone-200 bg-white px-2.5 py-0.5 text-[11px] font-medium text-stone-600 hover:bg-stone-50"
              >
                {devOpen ? 'Hide details' : 'Developer details'}
              </button>
            </div>
          </div>

          {/* Interactive Safety Indicators Strip */}
          <div
            aria-label="Active safety restrictions and preferences"
            className="flex shrink-0 flex-wrap items-center gap-1.5 border-b border-stone-100 bg-canvas/70 px-4 py-1.5 text-[10px]"
          >
            <span className="font-semibold text-stone-500">Enforced:</span>
            <span className="rounded-full bg-emerald-50 px-2 py-0.5 font-semibold text-ok">
              {displayedDiet}
            </span>
            {displayedAllergens.length > 0 ? (
              displayedAllergens.map((a) => (
                <span
                  key={a}
                  className="rounded-full bg-amber-50 px-2 py-0.5 font-medium text-amber-900"
                >
                  no {a}
                </span>
              ))
            ) : (
              <span className="rounded-full bg-stone-100 px-2 py-0.5 text-stone-600">
                no listed allergens
              </span>
            )}
            <span className="rounded-full bg-brand-50 px-2 py-0.5 font-semibold text-brand-700">
              ₹{effectiveBudgetRupees} cap
            </span>
            {(requestedPrefs.spice || requestedPrefs.maxEtaMin) && (
              <>
                <span className="ml-1 font-semibold text-stone-500">Requested:</span>
                {requestedPrefs.spice && (
                  <span className="rounded-full border border-stone-200 bg-white px-2 py-0.5 text-stone-700">
                    {requestedPrefs.spice}
                  </span>
                )}
                {requestedPrefs.maxEtaMin && (
                  <span className="rounded-full border border-stone-200 bg-white px-2 py-0.5 text-stone-700">
                    ≤{requestedPrefs.maxEtaMin}m ETA
                  </span>
                )}
              </>
            )}
          </div>

          {/* Collapsible Developer Details Panel */}
          {devOpen && (
            <div className="shrink-0 border-b border-stone-200 bg-stone-50 px-4 py-2.5 text-[11px] text-stone-700">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                <span>
                  <strong className="text-ink">State:</strong>{' '}
                  <code className="font-mono">{confirmationState}</code>
                </span>
                <span>
                  <strong className="text-ink">Cart v:</strong>{' '}
                  <code className="font-mono">{cart?.version ?? 1}</code>
                </span>
                {lastUsage && (
                  <>
                    <span>
                      <strong className="text-ink">Model:</strong>{' '}
                      <code className="font-mono">{lastUsage.model}</code>
                    </span>
                    <span>
                      <strong className="text-ink">Tokens:</strong>{' '}
                      <code className="font-mono">{lastUsage.totalTokens}</code> (
                      {lastUsage.promptTokens}p/{lastUsage.completionTokens}c)
                    </span>
                    <span>
                      <strong className="text-ink">Latency:</strong>{' '}
                      <code className="font-mono">{(lastUsage.latencyMs / 1000).toFixed(2)}s</code>
                    </span>
                  </>
                )}
              </div>
              {lastTraces.length > 0 && (
                <ul className="mt-2 space-y-0.5 border-t border-stone-200 pt-1.5">
                  {lastTraces.map((t, i) => (
                    <li key={`${t.toolName}-${i}`} className="flex items-center justify-between gap-2">
                      <span className="font-mono text-ink">{t.toolName}</span>
                      <span className={t.success ? 'text-ok font-medium' : 'text-danger font-medium'}>
                        {t.success ? 'ok' : t.errorCode ?? 'error'} · {t.durationMs}ms
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {/* Scrollable Messages Area */}
          <div className="min-h-0 flex-1 space-y-3.5 overflow-y-auto px-4 py-3.5">
            {messages.length === 0 && !streaming && (
              <div className="flex flex-col items-center justify-center space-y-3.5 py-4 text-center">
                <div className="relative flex h-20 w-20 items-center justify-center rounded-full border-2 border-accent/80 bg-gradient-to-br from-canvas to-white shadow-[0_8px_28px_rgba(244,93,1,0.14)]">
                  <span
                    aria-hidden="true"
                    className="absolute inset-1.5 rounded-full border border-brand-200/70"
                  />
                  <BrandMark size={44} />
                </div>
                <div className="max-w-md">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-brand-700">
                    {(() => {
                      const hour = new Date().getHours();
                      return hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
                    })()}{' '}
                    · Your personal AI food concierge
                  </p>
                  <h2 className="mt-1 font-display text-2xl font-bold tracking-tight text-ink">
                    What are you craving{' '}
                    <em className="italic text-brand-600">today?</em>
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-stone-500">
                    Type or tap the mic (English or Hinglish). Real MCP tools enforce your diet,
                    listed allergen exclusions, and budget.
                  </p>
                </div>
                <div className="flex max-w-lg flex-wrap justify-center gap-1.5">
                  {STARTER_PROMPTS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => void sendMessage(prompt)}
                      className="rounded-full border border-stone-200 bg-canvas px-3 py-1 text-[11px] text-stone-700 transition-colors hover:border-brand-400 hover:bg-brand-50 hover:text-brand-700"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>

                {timeSuggestions && timeSuggestions.results.length > 0 && (
                  <div className="w-full pt-2 text-left">
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <p className="text-[11px] font-semibold text-ink">
                        {timeSuggestions.label}{' '}
                        <span className="font-normal text-stone-500">
                          · {timeSuggestions.timeRangeLabel}
                        </span>
                      </p>
                      <span className="text-[10px] text-stone-500">
                        {timeSuggestions.appliedSafetyProfile.city} · open now
                      </span>
                    </div>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {timeSuggestions.results.slice(0, 4).map((rec) => {
                        const status = getRecommendationStatus({
                          rec,
                          cart,
                          effectiveBudgetRupees,
                          diet: displayedDiet,
                          allergens: displayedAllergens,
                        });
                        return (
                          <div
                            key={rec.dishId}
                            className="flex items-center justify-between gap-2 rounded-xl border border-stone-200 bg-white px-2.5 py-2"
                          >
                            <div className="flex min-w-0 items-center gap-2">
                              <CuisineIcon
                  cuisine={rec.cuisine}
                  dishName={rec.dishName}
                  vegType={rec.vegType}
                  jainFriendly={rec.jainFriendly}
                />
                              <div className="min-w-0">
                                <p className="line-clamp-1 text-xs font-semibold text-ink">
                                  {rec.dishName}
                                </p>
                                <p className="truncate text-[10px] text-stone-500">
                                  {rec.restaurantName} · ₹{rec.priceRupees.toFixed(0)} · ~
                                  {rec.etaMinutes}m
                                </p>
                              </div>
                            </div>
                            <button
                              type="button"
                              disabled={addingDishId === rec.dishId || !status.compatible}
                              onClick={() => void handleQuickAdd(rec)}
                              aria-label={`Add ${rec.dishName} to cart`}
                              className="shrink-0 rounded-lg bg-brand-600 px-2 py-1 text-[10px] font-semibold text-white hover:bg-brand-700 disabled:bg-stone-200 disabled:text-stone-500"
                            >
                              {addingDishId === rec.dishId ? '…' : 'Add'}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex min-w-0 flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
              >
                {msg.role === 'assistant' && msg.toolTrace && msg.toolTrace.length > 0 && (
                  <ToolActivityTimeline traces={msg.toolTrace} />
                )}
                <div
                  className={`flex max-w-[92%] items-start gap-2 ${
                    msg.role === 'user' ? 'flex-row-reverse' : 'flex-row'
                  }`}
                >
                  {msg.role === 'assistant' && (
                    <div className="mt-0.5 shrink-0">
                      <BrandMark size={24} />
                    </div>
                  )}
                  <div className="min-w-0">
                    <div
                      className={`rounded-2xl px-3.5 py-2.5 text-sm ${
                        msg.role === 'user'
                          ? 'bg-brand-600 text-white whitespace-pre-wrap leading-relaxed rounded-tr-sm'
                          : 'border border-stone-200/80 bg-white text-ink rounded-tl-sm shadow-sm'
                      }`}
                    >
                      {msg.role === 'assistant' ? (
                        <SafeMarkdown content={msg.content} />
                      ) : (
                        msg.content
                      )}
                    </div>
                    <p
                      className={`mt-0.5 text-[10px] text-stone-400 ${
                        msg.role === 'user' ? 'text-right' : 'text-left'
                      }`}
                    >
                      {new Date(msg.createdAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </p>
                  </div>
                </div>

                {msg.role === 'assistant' && voice.synthesisSupported && msg.content.trim() && (
                  <button
                    type="button"
                    onClick={() =>
                      voice.speakingMessageId === msg.id
                        ? voice.stopSpeaking()
                        : voice.speak(msg.content, msg.id)
                    }
                    aria-label={
                      voice.speakingMessageId === msg.id
                        ? 'Stop reading response'
                        : 'Speak assistant response'
                    }
                    className="mt-1 inline-flex items-center gap-1 rounded-full border border-stone-200 bg-white px-2 py-0.5 text-[10px] font-medium text-stone-600 hover:bg-stone-50"
                  >
                    <span aria-hidden="true">
                      {voice.speakingMessageId === msg.id ? '■' : '🔊'}
                    </span>
                    <span>{voice.speakingMessageId === msg.id ? 'Stop' : 'Speak'}</span>
                  </button>
                )}

                {msg.role === 'assistant' && msg.recommendations && msg.recommendations.length > 0 && (
                  <RecommendationGrid
                    items={msg.recommendations}
                    cart={cart}
                    effectiveBudgetRupees={effectiveBudgetRupees}
                    diet={displayedDiet}
                    allergens={displayedAllergens}
                    addingDishId={addingDishId}
                    onAdd={(rec) => void handleQuickAdd(rec)}
                  />
                )}
              </div>
            ))}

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
                  <div className="max-w-[92%] rounded-2xl border border-stone-200/80 bg-canvas px-3.5 py-2.5 text-sm text-ink">
                    <SafeMarkdown content={streamingText} />
                  </div>
                ) : (
                  <p className="text-xs text-stone-500">
                    {previewBusy ? 'Preparing your order preview…' : 'Thinking…'}
                  </p>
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
                  className={`space-y-2.5 rounded-2xl border p-3.5 text-xs ${
                    confirmationState === 'AWAITING_HIGH_VALUE_CONFIRMATION'
                      ? 'border-amber-400 bg-amber-50'
                      : 'border-brand-300 bg-brand-50/60'
                  }`}
                >
                  <p className="text-sm font-bold text-ink">
                    {confirmationState === 'AWAITING_HIGH_VALUE_CONFIRMATION'
                      ? 'Final Confirmation Required (Above ₹2,000)'
                      : 'Review & Confirm Simulated Order'}
                  </p>
                  <p className="text-stone-700">
                    <strong>{pendingPreview.restaurant.name}</strong> · Total{' '}
                    <strong>₹{pendingPreview.totalRupees.toFixed(2)}</strong> · Active budget{' '}
                    <strong>₹{effectiveBudgetRupees}</strong> · Simulated ETA{' '}
                    <strong>{pendingPreview.etaMinutes} min</strong>
                  </p>
                  <p className="text-[11px] text-stone-600">
                    Deliver to:{' '}
                    <strong>
                      {pendingPreview.deliveryAddress ??
                        user.profile?.address ??
                        `${user.profile?.city} (city center fallback)`}
                    </strong>
                    {pendingPreview.usesCityCenterFallback ? ' · approximate coords' : ''}
                  </p>
                  <p className="rounded-lg border border-stone-200 bg-white/80 px-2.5 py-1 text-[11px] font-medium text-stone-700">
                    Demo order — no real payment or delivery occurs.
                  </p>
                  <p className="text-[11px] text-stone-600">
                    Safety checks applied: {pendingPreview.dietSnapshot}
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

          {/* Sticky Composer + Zero-Cost Browser Voice Controls */}
          <form onSubmit={handleSubmit} className="shrink-0 space-y-1.5 border-t border-stone-200 bg-white p-2.5">
            {voice.listening && (
              <div
                role="status"
                aria-live="polite"
                className="flex items-center justify-between gap-2.5 rounded-xl border border-brand-200 bg-canvas px-3 py-1.5 text-[11px] text-ink shadow-sm"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <span aria-hidden="true" className="inline-flex h-4 shrink-0 items-center gap-[2px]">
                    <span className="tg-wave-bar h-2" style={{ animationDelay: '0ms' }} />
                    <span className="tg-wave-bar h-3.5" style={{ animationDelay: '120ms' }} />
                    <span className="tg-wave-bar h-4" style={{ animationDelay: '240ms' }} />
                    <span className="tg-wave-bar h-3" style={{ animationDelay: '360ms' }} />
                    <span className="tg-wave-bar h-2" style={{ animationDelay: '480ms' }} />
                  </span>
                  <span className="truncate font-medium">
                    {voice.interimTranscript
                      ? `Listening: “${voice.interimTranscript}”`
                      : `Listening (${voice.language})… Speak now, then review and press Send.`}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={voice.stopListening}
                  className="shrink-0 rounded-full bg-brand-600 px-2.5 py-0.5 text-[10px] font-semibold text-white hover:bg-brand-700"
                >
                  Stop
                </button>
              </div>
            )}

            {voice.voiceError && (
              <div
                role="alert"
                className="flex items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] text-amber-900"
              >
                <span className="min-w-0">{voice.voiceError}</span>
                <button
                  type="button"
                  onClick={voice.clearVoiceError}
                  aria-label="Dismiss voice notice"
                  className="shrink-0 font-semibold underline"
                >
                  Dismiss
                </button>
              </div>
            )}

            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => (voice.listening ? voice.stopListening() : voice.startListening())}
                disabled={streaming}
                aria-pressed={voice.listening}
                aria-label={
                  voice.listening
                    ? 'Stop voice input'
                    : voice.recognitionSupported
                      ? 'Start voice input'
                      : 'Voice input unavailable in this browser'
                }
                title={
                  voice.recognitionSupported
                    ? `Voice input (${voice.language}) — transcript stays editable before sending`
                    : 'Voice input not supported in this browser; type below instead'
                }
                className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition-colors disabled:opacity-50 ${
                  voice.listening
                    ? 'border-danger bg-red-50 text-danger'
                    : voice.recognitionSupported
                      ? 'border-stone-300 bg-white text-stone-700 hover:border-brand-400 hover:bg-brand-50 hover:text-brand-700'
                      : 'border-stone-200 bg-stone-100 text-stone-400'
                }`}
              >
                <svg
                  className="h-4 w-4"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth={2}
                  aria-hidden="true"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M12 1a3 3 0 00-3 3v8a3 3 0 006 0V4a3 3 0 00-3-3z"
                  />
                  <path strokeLinecap="round" strokeLinejoin="round" d="M19 10v2a7 7 0 01-14 0v-2" />
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 19v4m-4 0h8" />
                </svg>
              </button>
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Type or speak in English / Hinglish…"
                aria-label="Message Genie"
                disabled={streaming}
                maxLength={2000}
                className="tg-input min-w-0 flex-1 py-2"
              />
              <button
                type="submit"
                disabled={streaming || !input.trim()}
                className="tg-btn-primary shrink-0 px-4 py-2"
              >
                Send
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-stone-500">
              <div className="flex items-center gap-2">
                <label className="inline-flex items-center gap-1">
                  <span>Voice:</span>
                  <select
                    aria-label="Voice language"
                    value={voice.language}
                    onChange={(e) => voice.setLanguage(e.target.value as VoiceLanguage)}
                    className="rounded-md border border-stone-200 bg-canvas px-1.5 py-0.5 text-[10px] font-medium text-ink"
                  >
                    {VOICE_LANGUAGE_OPTIONS.map((opt) => (
                      <option key={opt.code} value={opt.code}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </label>
                {voice.synthesisSupported && (
                  <label className="inline-flex cursor-pointer items-center gap-1">
                    <input
                      type="checkbox"
                      checked={voice.autoSpeak}
                      onChange={(e) => voice.setAutoSpeak(e.target.checked)}
                      className="h-3 w-3 rounded border-stone-300 text-brand-600"
                    />
                    <span>Auto-speak</span>
                  </label>
                )}
              </div>
              {voice.speaking ? (
                <button
                  type="button"
                  onClick={voice.stopSpeaking}
                  className="font-semibold text-brand-700 underline"
                >
                  Stop speaking
                </button>
              ) : (
                <span>Voice stays editable · explicit confirm required</span>
              )}
            </div>
          </form>
        </section>

        {/* Right Live Cart Panel */}
        <aside
          className={`${
            cartDrawerOpen ? 'block' : 'hidden'
          } tg-card min-h-0 min-w-0 p-3.5 lg:col-span-3 lg:flex lg:flex-col lg:overflow-hidden`}
        >
          {CartPanelContent}
        </aside>
      </div>
    </div>
  );
}

export default function GeniePage() {
  return (
    <Suspense
      fallback={
        <div className="flex flex-1 items-center justify-center py-12">
          <p className="text-sm text-stone-600">Loading Genie workspace…</p>
        </div>
      }
    >
      <GenieWorkspace />
    </Suspense>
  );
}
