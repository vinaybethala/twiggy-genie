'use client';

import type {
  AgentMessageDto,
  AgentSseEvent,
  CartDto,
  ConfirmationState,
  ConversationSummaryDto,
  OrderDto,
  PendingPreviewSummaryDto,
  ToolTraceDto,
} from '@twiggy/shared';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { ApiClientError, apiClient, streamAgentRequest } from '@/lib/api';

const STARTER_PROMPTS = [
  'Find something spicy under ₹300 that arrives quickly',
  'Show me Jain-friendly options near me',
  'View my current cart and total',
  'What are the best-rated open restaurants right now?',
];

export default function GeniePage() {
  const { user, loading: authLoading } = useAuth();
  const [conversations, setConversations] = useState<ConversationSummaryDto[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<AgentMessageDto[]>([]);
  const [confirmationState, setConfirmationState] = useState<ConfirmationState>('IDLE');
  const [pendingPreview, setPendingPreview] = useState<PendingPreviewSummaryDto | null>(null);
  const [cart, setCart] = useState<CartDto | null>(null);
  const [lastOrder, setLastOrder] = useState<OrderDto | null>(null);
  const [budgetNotice, setBudgetNotice] = useState<{
    requested: number;
    current: number;
  } | null>(null);

  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [streamingText, setStreamingText] = useState('');
  const [liveTools, setLiveTools] = useState<ToolTraceDto[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [usageNote, setUsageNote] = useState<string | null>(null);

  const bottomRef = useRef<HTMLDivElement | null>(null);

  const scrollToBottom = () => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, streamingText, pendingPreview, lastOrder]);

  const loadSidebarAndCart = useCallback(async () => {
    try {
      const [{ conversations: list }, { cart: currentCart }] = await Promise.all([
        apiClient.listConversations(),
        apiClient.getCart(),
      ]);
      setConversations(list);
      setCart(currentCart);
    } catch {
      // Keep UI usable even if initial fetch fails.
    }
  }, []);

  const openConversation = useCallback(async (id: string) => {
    setError(null);
    setBudgetNotice(null);
    try {
      const { conversation } = await apiClient.getConversation(id);
      setActiveId(conversation.id);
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
    setMessages([]);
    setConfirmationState('IDLE');
    setPendingPreview(null);
    setLastOrder(null);
    setLiveTools([]);
    setStreamingText('');
    setBudgetNotice(null);
    setUsageNote(null);
    setError(null);
  };

  const handleSseEvent = useCallback(
    (event: AgentSseEvent, accText: { current: string }, accTools: ToolTraceDto[]) => {
      switch (event.type) {
        case 'conversation':
          setActiveId(event.conversationId);
          setConfirmationState(event.confirmationState);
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
            if (idx >= 0) {
              copy[idx] = entry;
            } else {
              copy.push(entry);
            }
            return copy;
          });
          break;
        }
        case 'cart_updated':
          setCart(event.cart);
          break;
        case 'order_preview':
        case 'confirmation_required':
          setPendingPreview(event.preview);
          setConfirmationState('AWAITING_CONFIRMATION');
          break;
        case 'high_value_confirmation_required':
          setPendingPreview(event.preview);
          setConfirmationState('AWAITING_HIGH_VALUE_CONFIRMATION');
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
          if (event.usage) {
            setUsageNote(
              `${event.usage.provider}/${event.usage.model} · ${event.usage.totalTokens} tokens · ${(event.usage.latencyMs / 1000).toFixed(1)}s`,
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

    const tempUserMsg: AgentMessageDto = {
      id: `local-user-${Date.now()}`,
      role: 'user',
      content: trimmed,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, tempUserMsg]);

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
    if (!activeId || streaming) return;
    setError(null);
    setStreaming(true);
    setStreamingText('');
    setLiveTools([]);

    const accText = { current: '' };
    const accTools: ToolTraceDto[] = [];

    try {
      await streamAgentRequest({
        path: `/api/agent/conversations/${encodeURIComponent(activeId)}/confirm`,
        body: { action },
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
      setStreaming(false);
      setStreamingText('');
      setLiveTools([]);
    }
  };

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    void sendMessage(input);
  };

  if (authLoading) {
    return <p className="text-sm text-stone-600">Loading Genie…</p>;
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-lg rounded-2xl border border-stone-200 bg-white p-8 text-center shadow-sm">
        <h1 className="text-xl font-bold text-stone-900">Sign in to chat with Genie</h1>
        <p className="mt-2 text-sm text-stone-600">
          Genie uses your isolated dietary profile, allergens, and authorized budget via MCP tools.
        </p>
        <Link
          href="/login"
          className="mt-5 inline-block rounded-lg bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-700"
        >
          Sign in
        </Link>
      </div>
    );
  }

  return (
    <div className="grid gap-4 lg:grid-cols-12">
      {/* Sidebar */}
      <aside className="rounded-2xl border border-stone-200 bg-white p-4 lg:col-span-3">
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-stone-200">
          <h2 className="text-sm font-semibold text-stone-900">Chats</h2>
          <button
            type="button"
            onClick={startNewChat}
            className="rounded-md bg-brand-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-brand-700"
          >
            + New
          </button>
        </div>
        <div className="mt-3 space-y-1 max-h-64 lg:max-h-[520px] overflow-y-auto">
          {conversations.length === 0 ? (
            <p className="text-xs text-stone-500">No conversations yet.</p>
          ) : (
            conversations.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => void openConversation(c.id)}
                className={`w-full rounded-lg px-2.5 py-2 text-left text-xs transition-colors ${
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
      </aside>

      {/* Chat Column */}
      <section className="flex flex-col rounded-2xl border border-stone-200 bg-white shadow-sm lg:col-span-6 min-h-[580px]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 px-5 py-3">
          <div>
            <h1 className="text-base font-bold text-stone-900">Genie Assistant</h1>
            <p className="text-[11px] text-stone-500">
              {user.profile?.city} · {user.profile?.diet}
              {user.profile?.allergens.length
                ? ` · no ${user.profile.allergens.join(', ')}`
                : ''}{' '}
              · budget ₹{user.profile?.defaultBudgetRupees}
            </p>
          </div>
          <span className="rounded-full bg-stone-100 px-2.5 py-0.5 text-[10px] font-medium text-stone-700">
            {confirmationState}
          </span>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {messages.length === 0 && !streaming && (
            <div className="space-y-3 py-6 text-center">
              <p className="text-sm font-medium text-stone-700">
                Tell Genie what you want to eat (all orders &amp; ETAs are simulated).
              </p>
              <div className="flex flex-wrap justify-center gap-2">
                {STARTER_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => void sendMessage(prompt)}
                    className="rounded-full border border-stone-200 bg-stone-50 px-3 py-1.5 text-xs text-stone-700 hover:border-brand-500 hover:bg-brand-50"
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
                <div className="mb-1 flex flex-wrap gap-1">
                  {msg.toolTrace.map((t, i) => (
                    <span
                      key={`${t.toolName}-${i}`}
                      className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                        t.success
                          ? 'bg-stone-100 text-stone-600'
                          : 'bg-red-50 text-red-700'
                      }`}
                    >
                      {t.toolName} ({t.durationMs}ms)
                    </span>
                  ))}
                </div>
              )}
              <div
                className={`max-w-[88%] whitespace-pre-wrap rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                  msg.role === 'user'
                    ? 'bg-brand-600 text-white'
                    : 'bg-stone-100 text-stone-900'
                }`}
              >
                {msg.content}
              </div>
            </div>
          ))}

          {streaming && (
            <div className="flex flex-col items-start space-y-1.5">
              {liveTools.map((t, idx) => (
                <span
                  key={`${t.toolName}-${idx}`}
                  className="rounded-full border border-brand-200 bg-brand-50 px-2.5 py-0.5 text-[11px] text-brand-700"
                >
                  {t.label}
                </span>
              ))}
              {streamingText ? (
                <div className="max-w-[88%] whitespace-pre-wrap rounded-2xl bg-stone-100 px-4 py-2.5 text-sm text-stone-900">
                  {streamingText}
                </div>
              ) : (
                <p className="text-xs text-stone-500">Thinking…</p>
              )}
            </div>
          )}

          {budgetNotice && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
              <p className="font-semibold">Budget increase requires your authorization</p>
              <p className="mt-1">
                Requested ₹{budgetNotice.requested}, which exceeds your saved profile budget of ₹
                {budgetNotice.current}. Genie cannot raise your budget automatically.
              </p>
              <Link
                href="/profile"
                className="mt-2 inline-block font-semibold text-amber-950 underline"
              >
                Update budget in Profile →
              </Link>
            </div>
          )}

          {pendingPreview &&
            (confirmationState === 'AWAITING_CONFIRMATION' ||
              confirmationState === 'AWAITING_HIGH_VALUE_CONFIRMATION') && (
              <div
                className={`rounded-xl border p-4 text-xs space-y-2 ${
                  confirmationState === 'AWAITING_HIGH_VALUE_CONFIRMATION'
                    ? 'border-amber-400 bg-amber-50'
                    : 'border-brand-300 bg-brand-50/70'
                }`}
              >
                <p className="font-bold text-stone-900">
                  {confirmationState === 'AWAITING_HIGH_VALUE_CONFIRMATION'
                    ? '⚠️ Final Confirmation Required (Order > ₹2,000)'
                    : 'Order Preview — Waiting for Your Approval'}
                </p>
                <p className="text-stone-700">
                  {pendingPreview.restaurant.name} ({pendingPreview.restaurant.id}) · Total:{' '}
                  <strong>₹{pendingPreview.totalRupees.toFixed(2)}</strong> · Simulated ETA:{' '}
                  <strong>{pendingPreview.etaMinutes} min</strong>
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
                    disabled={streaming}
                    onClick={() => void handleConfirmAction('confirm')}
                    className={`rounded-lg px-4 py-1.5 font-semibold text-white disabled:opacity-50 ${
                      confirmationState === 'AWAITING_HIGH_VALUE_CONFIRMATION'
                        ? 'bg-amber-600 hover:bg-amber-700'
                        : 'bg-emerald-700 hover:bg-emerald-800'
                    }`}
                  >
                    {confirmationState === 'AWAITING_HIGH_VALUE_CONFIRMATION'
                      ? 'Confirm High-Value Order'
                      : 'Confirm Order'}
                  </button>
                  <button
                    type="button"
                    disabled={streaming}
                    onClick={() => void handleConfirmAction('cancel')}
                    className="rounded-lg border border-stone-300 bg-white px-4 py-1.5 font-medium text-stone-700 hover:bg-stone-100"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

          {error && (
            <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
              {error}
            </div>
          )}

          <div ref={bottomRef} />
        </div>

        <form onSubmit={handleSubmit} className="border-t border-stone-200 p-3 space-y-1.5">
          <div className="flex gap-2">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask Genie to find food, edit cart, preview, or track…"
              aria-label="Message Genie"
              disabled={streaming}
              maxLength={2000}
              className="flex-1 rounded-lg border border-stone-300 px-3.5 py-2 text-sm"
            />
            <button
              type="submit"
              disabled={streaming || !input.trim()}
              className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
            >
              Send
            </button>
          </div>
          {usageNote && <p className="text-[10px] text-stone-400 text-right">{usageNote}</p>}
        </form>
      </section>

      {/* Live Cart & Order Panel */}
      <aside className="space-y-4 lg:col-span-3">
        <div className="rounded-2xl border border-stone-200 bg-white p-4">
          <div className="flex items-center justify-between border-b border-stone-200 pb-2">
            <h2 className="text-sm font-semibold text-stone-900">Live Cart</h2>
            <Link href="/orders" className="text-[11px] font-medium text-brand-700 hover:underline">
              Manage →
            </Link>
          </div>
          {!cart || cart.items.length === 0 ? (
            <p className="py-4 text-xs text-stone-500">Cart is empty.</p>
          ) : (
            <div className="mt-3 space-y-2 text-xs">
              <p className="font-semibold text-stone-800">{cart.restaurant?.name}</p>
              <ul className="space-y-1 text-stone-700">
                {cart.items.map((item) => (
                  <li key={item.dishId} className="flex justify-between gap-2">
                    <span className="truncate">
                      {item.quantity}× {item.name}
                    </span>
                    <span className="font-medium">₹{item.lineTotalRupees.toFixed(0)}</span>
                  </li>
                ))}
              </ul>
              <div className="border-t border-stone-200 pt-2 flex justify-between font-semibold text-stone-900">
                <span>Total</span>
                <span>₹{cart.totalRupees.toFixed(2)}</span>
              </div>
              {cart.eta && (
                <p className="text-[11px] text-stone-500">
                  Simulated ETA: {cart.eta.totalMinutes} min
                </p>
              )}
            </div>
          )}
        </div>

        {lastOrder && (
          <div className="rounded-2xl border border-stone-200 bg-white p-4 space-y-2 text-xs">
            <h2 className="text-sm font-semibold text-stone-900">Latest Order</h2>
            <p className="text-stone-700">
              {lastOrder.restaurant.name} · <strong>{lastOrder.status}</strong>
            </p>
            <p className="text-stone-500">
              ₹{lastOrder.totalRupees.toFixed(2)} · ETA {lastOrder.etaMinutes} min
            </p>
            <div className="flex flex-wrap gap-1">
              {lastOrder.timeline.map((step) => (
                <span
                  key={step.status}
                  className="rounded border border-stone-200 bg-stone-50 px-1.5 py-0.5 text-[10px] text-stone-600"
                >
                  {step.status}
                </span>
              ))}
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}
