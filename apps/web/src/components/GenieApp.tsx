'use client';

import { useChat } from '@ai-sdk/react';
import type { OrderView, UserProfile, ViewCartOutput } from '@twiggy/shared';
import {
  Bot,
  Cpu,
  LogOut,
  MapPin,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  User,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  clearUserCart,
  fetchCart,
  fetchOrders,
  fetchProfile,
  updateCartQuantity,
} from '@/lib/api-client';
import { AuthModal } from './AuthModal';
import { CartSidebar } from './CartSidebar';
import { LiveOrderTracker } from './LiveOrderTracker';
import { ProfileDrawer } from './ProfileDrawer';
import { ToolCallTrace } from './ToolCallTrace';

const TOKEN_STORAGE_KEY = 'twiggy_genie_token';

const STARTER_PROMPTS = [
  'Order something spicy under ₹300 arriving within 30 mins',
  'Suggest a top-rated dinner within my budget',
  'I want something nice',
  'Order 10 biryanis for the office',
];

function extractPlacedOrderId(invocations: unknown): string | null {
  if (!Array.isArray(invocations)) return null;
  for (const inv of invocations) {
    const rec = inv as {
      toolName?: string;
      state?: string;
      result?: { order?: { order_id?: string } };
    };
    if (rec.toolName === 'place_order' && rec.state === 'result' && rec.result?.order?.order_id) {
      return rec.result.order.order_id;
    }
  }
  return null;
}

export function GenieApp() {
  const [token, setToken] = useState<string | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [cartData, setCartData] = useState<ViewCartOutput | null>(null);
  const [orders, setOrders] = useState<OrderView[]>([]);
  const [bootstrapping, setBootstrapping] = useState(true);
  const [cartBusy, setCartBusy] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  const [provider, setProvider] = useState<'auto' | 'gemini' | 'groq'>('auto');
  const [configuredProviders, setConfiguredProviders] = useState<string[]>([]);

  const chatScrollRef = useRef<HTMLDivElement>(null);

  const refreshCartAndOrders = useCallback(async (activeToken: string) => {
    try {
      const [c, o] = await Promise.all([fetchCart(activeToken), fetchOrders(activeToken)]);
      setCartData(c);
      setOrders(o);
    } catch {
      // Ignore transient refresh errors
    }
  }, []);

  useEffect(() => {
    fetch('/api/providers')
      .then((r) => r.json())
      .then((data: { configured?: string[] }) => {
        setConfiguredProviders(data.configured ?? []);
      })
      .catch(() => {});

    const stored = window.localStorage.getItem(TOKEN_STORAGE_KEY);
    if (!stored) {
      setBootstrapping(false);
      return;
    }

    fetchProfile(stored)
      .then((prof) => {
        setToken(stored);
        setProfile(prof);
        return refreshCartAndOrders(stored);
      })
      .catch(() => {
        window.localStorage.removeItem(TOKEN_STORAGE_KEY);
      })
      .finally(() => setBootstrapping(false));
  }, [refreshCartAndOrders]);

  const {
    messages,
    input,
    handleInputChange,
    handleSubmit,
    append,
    status,
    error: chatError,
    setMessages,
  } = useChat({
    api: '/api/chat',
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    body: { provider },
    onFinish: () => {
      if (token) {
        void refreshCartAndOrders(token);
      }
    },
  });

  const isStreaming = status === 'submitted' || status === 'streaming';

  useEffect(() => {
    chatScrollRef.current?.scrollTo({
      top: chatScrollRef.current.scrollHeight,
      behavior: 'smooth',
    });
  }, [messages, isStreaming]);

  function handleAuthenticated(nextToken: string, nextProfile: UserProfile) {
    window.localStorage.setItem(TOKEN_STORAGE_KEY, nextToken);
    setToken(nextToken);
    setProfile(nextProfile);
    setMessages([]);
    void refreshCartAndOrders(nextToken);
  }

  function handleLogout() {
    window.localStorage.removeItem(TOKEN_STORAGE_KEY);
    setToken(null);
    setProfile(null);
    setCartData(null);
    setOrders([]);
    setMessages([]);
  }

  async function handleCartQtyChange(dishId: string, qty: number) {
    if (!token) return;
    setCartBusy(true);
    try {
      await updateCartQuantity(token, dishId, Math.max(0, qty));
      await refreshCartAndOrders(token);
    } finally {
      setCartBusy(false);
    }
  }

  async function handleClearCart() {
    if (!token) return;
    setCartBusy(true);
    try {
      await clearUserCart(token);
      await refreshCartAndOrders(token);
    } finally {
      setCartBusy(false);
    }
  }

  if (bootstrapping) {
    return (
      <div className="min-h-screen flex items-center justify-center text-sm text-stone-500">
        Loading Twiggy Genie...
      </div>
    );
  }

  if (!token || !profile) {
    return <AuthModal onAuthenticated={handleAuthenticated} />;
  }

  return (
    <div className="h-screen flex flex-col bg-[#faf8f5]">
      {/* Header */}
      <header className="border-b border-stone-200 bg-white px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-orange-600 text-white shadow-sm">
            <Sparkles className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="font-bold text-base text-stone-900 leading-tight">Twiggy Genie</h1>
              <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
                <ShieldCheck className="w-3 h-3" /> MCP Guardrails On
              </span>
            </div>
            <div className="flex items-center gap-2 text-xs text-stone-500">
              <span className="inline-flex items-center gap-1">
                <MapPin className="w-3 h-3" /> {profile.city}
              </span>
              <span>·</span>
              <span className="uppercase font-medium text-stone-700">{profile.diet}</span>
              <span>·</span>
              <span>Budget ₹{profile.budget}</span>
              {profile.allergens.length > 0 && (
                <>
                  <span>·</span>
                  <span className="text-red-600 font-medium">
                    No {profile.allergens.join(', ')}
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5 rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1.5 text-xs">
            <Cpu className="w-3.5 h-3.5 text-stone-500" />
            <select
              aria-label="LLM Provider"
              value={provider}
              onChange={(e) => setProvider(e.target.value as 'auto' | 'gemini' | 'groq')}
              className="bg-transparent font-medium text-stone-700 focus:outline-none"
            >
              <option value="auto">Auto (Gemini → Groq)</option>
              <option value="gemini">Gemini Flash (Free)</option>
              <option value="groq">Groq Llama 3.3 (Free)</option>
            </select>
          </div>

          <button
            type="button"
            onClick={() => setProfileOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 bg-white hover:bg-stone-50 px-3 py-1.5 text-xs font-medium text-stone-700"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" /> Profile
          </button>

          <button
            type="button"
            onClick={handleLogout}
            title="Sign out"
            className="p-1.5 rounded-lg border border-stone-200 bg-white hover:bg-stone-50 text-stone-500 hover:text-stone-900"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Warning banner if no LLM API keys are configured yet */}
      {configuredProviders.length === 0 && (
        <div className="bg-amber-50 border-b border-amber-200 px-4 py-2 text-xs text-amber-900 text-center">
          Add <code className="font-mono font-semibold">GOOGLE_GENERATIVE_AI_API_KEY</code> and/or{' '}
          <code className="font-mono font-semibold">GROQ_API_KEY</code> to your root{' '}
          <code className="font-mono">.env</code> to enable live Gemini &amp; Groq chat.
        </div>
      )}

      {/* Main Split Workspace */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-0">
        {/* Chat Column */}
        <main className="flex-1 flex flex-col min-h-0">
          <div ref={chatScrollRef} className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
            {messages.length === 0 && (
              <div className="max-w-2xl mx-auto py-8 text-center space-y-5">
                <div className="inline-flex p-3 rounded-2xl bg-orange-100 text-orange-600">
                  <Sparkles className="w-6 h-6" />
                </div>
                <div className="space-y-1">
                  <h2 className="text-xl font-bold text-stone-900">
                    Hey {profile.name}, what are you craving in {profile.city}?
                  </h2>
                  <p className="text-sm text-stone-500">
                    Genie uses Twiggy MCP tools with code-enforced {profile.diet.toUpperCase()} diet
                    {profile.allergens.length > 0
                      ? ` and ${profile.allergens.join(', ')} allergen`
                      : ''}{' '}
                    protection.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-left">
                  {STARTER_PROMPTS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => void append({ role: 'user', content: prompt })}
                      className="rounded-xl border border-stone-200 bg-white hover:border-orange-300 hover:bg-orange-50/40 px-3.5 py-2.5 text-xs text-stone-700 transition"
                    >
                      “{prompt}”
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="max-w-3xl mx-auto space-y-4">
              {messages.map((message) => {
                const isUser = message.role === 'user';
                const placedOrderId = !isUser
                  ? extractPlacedOrderId(message.toolInvocations)
                  : null;

                return (
                  <div
                    key={message.id}
                    className={`flex gap-3 ${isUser ? 'justify-end' : 'justify-start'}`}
                  >
                    {!isUser && (
                      <div className="w-8 h-8 rounded-full bg-orange-600 text-white flex items-center justify-center shrink-0 mt-0.5">
                        <Bot className="w-4 h-4" />
                      </div>
                    )}

                    <div className={`max-w-[85%] space-y-2 ${isUser ? 'items-end' : 'items-start'}`}>
                      {!isUser && message.toolInvocations && message.toolInvocations.length > 0 && (
                        <ToolCallTrace invocations={message.toolInvocations} />
                      )}

                      {message.content && (
                        <div
                          className={`rounded-2xl px-4 py-2.5 text-sm leading-relaxed whitespace-pre-wrap ${
                            isUser
                              ? 'bg-orange-600 text-white rounded-br-sm'
                              : 'bg-white border border-stone-200 text-stone-800 rounded-bl-sm shadow-xs'
                          }`}
                        >
                          {message.content}
                        </div>
                      )}

                      {placedOrderId && (
                        <LiveOrderTracker
                          orderId={placedOrderId}
                          token={token}
                          onOrderChanged={() => void refreshCartAndOrders(token)}
                        />
                      )}
                    </div>

                    {isUser && (
                      <div className="w-8 h-8 rounded-full bg-stone-200 text-stone-700 flex items-center justify-center shrink-0 mt-0.5">
                        <User className="w-4 h-4" />
                      </div>
                    )}
                  </div>
                );
              })}

              {chatError && (
                <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-xs text-red-700">
                  {chatError.message}
                </div>
              )}
            </div>
          </div>

          {/* Composer */}
          <form
            onSubmit={handleSubmit}
            className="border-t border-stone-200 bg-white p-3 sm:p-4"
          >
            <div className="max-w-3xl mx-auto flex gap-2">
              <input
                type="text"
                value={input}
                onChange={handleInputChange}
                disabled={isStreaming}
                placeholder='Ask Genie... e.g. "spicy veg under ₹300 in 30 mins" or "make it two"'
                className="flex-1 rounded-xl border border-stone-300 px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500 disabled:bg-stone-50"
              />
              <button
                type="submit"
                disabled={isStreaming || !input.trim()}
                className="rounded-xl bg-orange-600 hover:bg-orange-700 disabled:opacity-50 text-white px-4 py-2.5 text-sm font-semibold inline-flex items-center gap-1.5 transition"
              >
                <Send className="w-4 h-4" />
                {isStreaming ? 'Thinking...' : 'Send'}
              </button>
            </div>
          </form>
        </main>

        {/* Live Cart & Active Orders Sidebar */}
        <CartSidebar
          token={token}
          cartData={cartData}
          orders={orders}
          busy={cartBusy}
          onUpdateQty={(dishId, qty) => void handleCartQtyChange(dishId, qty)}
          onClearCart={() => void handleClearCart()}
          onRefreshOrders={() => void refreshCartAndOrders(token)}
        />
      </div>

      {profileOpen && (
        <ProfileDrawer
          token={token}
          profile={profile}
          onClose={() => setProfileOpen(false)}
          onUpdated={(updated) => {
            setProfile(updated);
            void refreshCartAndOrders(token);
          }}
        />
      )}
    </div>
  );
}
