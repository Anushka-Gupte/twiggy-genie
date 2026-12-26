'use client';

import { useChat } from '@ai-sdk/react';
import type { OrderView, UserProfile, ViewCartOutput } from '@twiggy/shared';
import { Bot, Cpu, Send, ShieldCheck, User } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { CartSidebar } from '../CartSidebar';
import { LiveOrderTracker } from '../LiveOrderTracker';
import { ToolCallTrace } from '../ToolCallTrace';
import { TwiggyLogoMark } from '../TwiggyLogo';

interface GenieChatViewProps {
  token: string;
  profile: UserProfile;
  cartData: ViewCartOutput | null;
  orders: OrderView[];
  cartBusy: boolean;
  pendingPrompt: string | null;
  configuredProviders: string[];
  onConsumePendingPrompt: () => void;
  onRefreshCartAndOrders: () => void;
  onUpdateCartQty: (dishId: string, qty: number) => void;
  onClearCart: () => void;
}

const STARTER_PROMPTS = [
  'Find spicy vegetarian food under ₹300.',
  'I want Jain-friendly dinner.',
  'Suggest something less spicy.',
  'Find something without peanuts.',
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

function formatChatError(raw: string): string {
  try {
    const parsed = JSON.parse(raw) as { error?: { message?: string }; message?: string };
    return parsed.error?.message || parsed.message || raw;
  } catch {
    return raw;
  }
}

export function GenieChatView({
  token,
  profile,
  cartData,
  orders,
  cartBusy,
  pendingPrompt,
  configuredProviders,
  onConsumePendingPrompt,
  onRefreshCartAndOrders,
  onUpdateCartQty,
  onClearCart,
}: GenieChatViewProps) {
  const [provider, setProvider] = useState<'auto' | 'gemini' | 'groq'>('auto');
  const chatScrollRef = useRef<HTMLDivElement>(null);

  const {
    messages,
    input,
    handleInputChange,
    handleSubmit,
    append,
    status,
    error: chatError,
  } = useChat({
    api: '/api/chat',
    headers: { Authorization: `Bearer ${token}` },
    body: { provider },
    onFinish: () => {
      onRefreshCartAndOrders();
    },
  });

  const isStreaming = status === 'submitted' || status === 'streaming';

  useEffect(() => {
    if (pendingPrompt && !isStreaming) {
      const prompt = pendingPrompt;
      onConsumePendingPrompt();
      void append({ role: 'user', content: prompt });
    }
  }, [pendingPrompt, isStreaming, append, onConsumePendingPrompt]);

  useEffect(() => {
    chatScrollRef.current?.scrollTo({
      top: chatScrollRef.current.scrollHeight,
      behavior: 'smooth',
    });
  }, [messages, isStreaming]);

  return (
    <div className="h-[calc(100vh-4rem)] flex flex-col lg:flex-row bg-[#FFF8F1] pb-14 md:pb-0">
      {/* Main Conversational Column */}
      <div className="flex-1 flex flex-col min-h-0">
        {/* Sub-bar: Safety Context + LLM Selector */}
        <div className="bg-white border-b border-[#E9E2DA] px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs text-[#6B6560]">
            <ShieldCheck className="w-4 h-4 text-[#26845B] shrink-0" />
            <span>
              MCP Guardrails active: <strong className="text-[#252525]">{profile.diet.toUpperCase()}</strong>
              {profile.allergens.length > 0 ? ` · No ${profile.allergens.join(', ')}` : ''} · Budget ₹
              {profile.budget}
            </span>
          </div>

          <div className="flex items-center gap-1.5 rounded-full border border-[#E9E2DA] bg-[#FFF8F1] px-3 py-1 text-xs">
            <Cpu className="w-3.5 h-3.5 text-[#858585]" />
            <select
              aria-label="LLM Provider"
              value={provider}
              onChange={(e) => setProvider(e.target.value as 'auto' | 'gemini' | 'groq')}
              className="bg-transparent font-semibold text-[#252525] focus:outline-none"
            >
              <option value="auto">Auto (Gemini → Groq)</option>
              <option value="gemini">Gemini 3.5 Flash-Lite</option>
              <option value="groq">Groq GPT-OSS 120B</option>
            </select>
          </div>
        </div>

        {configuredProviders.length === 0 && (
          <div className="bg-amber-50 border-b border-amber-200 px-4 py-2 text-xs text-amber-900 text-center">
            Add <code className="font-mono font-semibold">GOOGLE_GENERATIVE_AI_API_KEY</code> and/or{' '}
            <code className="font-mono font-semibold">GROQ_API_KEY</code> to{' '}
            <code className="font-mono">apps/web/.env.local</code> to enable live Genie chat.
          </div>
        )}

        {/* Messages Area */}
        <div ref={chatScrollRef} className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
          {messages.length === 0 && (
            <div className="max-w-2xl mx-auto py-8 text-center space-y-5">
              <div className="inline-flex">
                <TwiggyLogoMark className="w-12 h-12 rounded-2xl shadow-md shadow-[#F36B43]/25" />
              </div>
              <div className="space-y-1.5">
                <h1 className="font-display text-2xl font-bold text-[#252525]">
                  Hey {profile.name}, what are you craving in {profile.city}?
                </h1>
                <p className="text-sm text-[#6B6560]">
                  Ask naturally — Genie searches menus, checks allergens &amp; diet, previews every
                  order, and waits for your confirmation.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-left">
                {STARTER_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => void append({ role: 'user', content: prompt })}
                    className="rounded-xl border border-[#E9E2DA] bg-white hover:border-[#F36B43] hover:bg-[#FFF0EB]/50 px-4 py-3 text-xs font-medium text-[#252525] transition-colors"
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
                    <div className="w-8 h-8 rounded-full bg-[#F36B43] text-white flex items-center justify-center shrink-0 mt-0.5">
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
                            ? 'bg-[#F36B43] text-white rounded-br-sm'
                            : 'bg-white border border-[#E9E2DA] text-[#252525] rounded-bl-sm shadow-2xs'
                        }`}
                      >
                        {message.content}
                      </div>
                    )}

                    {placedOrderId && (
                      <LiveOrderTracker
                        orderId={placedOrderId}
                        token={token}
                        onOrderChanged={onRefreshCartAndOrders}
                      />
                    )}
                  </div>

                  {isUser && (
                    <div className="w-8 h-8 rounded-full bg-[#E9E2DA] text-[#252525] flex items-center justify-center shrink-0 mt-0.5">
                      <User className="w-4 h-4" />
                    </div>
                  )}
                </div>
              );
            })}

            {chatError && (
              <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-xs text-red-700">
                {formatChatError(chatError.message)}
              </div>
            )}
          </div>
        </div>

        {/* Chat Composer */}
        <form onSubmit={handleSubmit} className="border-t border-[#E9E2DA] bg-white p-3 sm:p-4">
          <div className="max-w-3xl mx-auto flex gap-2">
            <input
              type="text"
              value={input}
              onChange={handleInputChange}
              disabled={isStreaming}
              placeholder='Ask Genie... e.g. "spicy veg under ₹300 in 30 mins" or "make it two"'
              className="flex-1 rounded-xl border border-[#E9E2DA] px-4 py-2.5 text-sm text-[#252525] placeholder:text-[#858585] focus:outline-none focus:border-[#F36B43] focus:ring-2 focus:ring-[#F36B43]/20 disabled:bg-stone-50"
            />
            <button
              type="submit"
              disabled={isStreaming || !input.trim()}
              className="rounded-xl bg-[#F36B43] hover:bg-[#E25B34] disabled:opacity-50 text-white px-4 py-2.5 text-sm font-semibold inline-flex items-center gap-1.5 transition-colors"
            >
              <Send className="w-4 h-4" />
              {isStreaming ? 'Thinking...' : 'Send'}
            </button>
          </div>
        </form>
      </div>

      {/* Live Cart & Active Orders Panel */}
      <CartSidebar
        token={token}
        cartData={cartData}
        orders={orders}
        busy={cartBusy}
        onUpdateQty={onUpdateCartQty}
        onClearCart={onClearCart}
        onRefreshOrders={onRefreshCartAndOrders}
      />
    </div>
  );
}
