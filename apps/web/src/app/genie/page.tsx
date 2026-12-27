'use client';

import { useChat, type Message } from '@ai-sdk/react';
import type { ChatMessageView, ChatSessionSummary, ChatToolInvocation } from '@twiggy/shared';
import {
  ArrowRight,
  ArrowUp,
  CakeSlice,
  Clock,
  CloudRain,
  CloudSun,
  Flame,
  History,
  IndianRupee,
  Languages,
  Leaf,
  Loader2,
  Mic,
  MicOff,
  PanelRightClose,
  PanelRightOpen,
  RefreshCw,
  Salad,
  ShieldCheck,
  ShoppingBag,
  Snowflake,
  SquarePen,
  Sun,
  Volume2,
  VolumeX,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CartSidebar } from '@/components/CartSidebar';
import { ChatMarkdown } from '@/components/genie/ChatMarkdown';
import { ContextualActions } from '@/components/genie/ContextualActions';
import {
  GenieDishCards,
  GenieRecommendationSkeleton,
  extractRecommendedDishes,
  extractRecommendedRestaurants,
} from '@/components/genie/GenieDishCards';
import { PastChatsDrawer } from '@/components/genie/PastChatsDrawer';
import { useVoiceOrdering } from '@/components/genie/useVoiceOrdering';
import { LiveOrderTracker } from '@/components/LiveOrderTracker';
import { ProtectedRoute } from '@/components/NavigationChrome';
import { ToolCallTrace } from '@/components/ToolCallTrace';
import { TwiggyLogoMark } from '@/components/TwiggyLogo';
import { YourUsualsStrip } from '@/components/YourUsualsStrip';
import { useApp } from '@/context/AppContext';
import {
  createChatSession,
  deleteChatSession,
  fetchChatSession,
  fetchChatSessions,
  syncChatSessionMessages,
} from '@/lib/api-client';
import { getTimeOfDayMealContext } from '@/lib/time-of-day';
import { useCityWeather } from '@/lib/use-city-weather';
import { getWeatherMealContext, type WeatherMood } from '@/lib/weather';

function GenieWeatherIcon({ mood, className }: { mood: WeatherMood; className?: string }) {
  if (mood === 'rainy') return <CloudRain className={className} aria-hidden="true" />;
  if (mood === 'hot') return <Sun className={className} aria-hidden="true" />;
  if (mood === 'cool') return <Snowflake className={className} aria-hidden="true" />;
  return <CloudSun className={className} aria-hidden="true" />;
}

const WELCOME_SUGGESTIONS = [
  {
    label: 'Something spicy',
    prompt: 'Find something spicy within my budget that arrives soon.',
    icon: Flame,
  },
  {
    label: 'Healthy meals',
    prompt: 'Suggest healthy, light meal options available in my city.',
    icon: Salad,
  },
  {
    label: 'Under ₹300',
    prompt: 'Show me tasty dishes under ₹300 that match my preferences.',
    icon: IndianRupee,
  },
  {
    label: 'Jain-friendly',
    prompt: 'Find delicious Jain-friendly meals near me.',
    icon: Leaf,
  },
  {
    label: 'Quick delivery',
    prompt: 'Suggest a great meal with the fastest delivery time.',
    icon: Clock,
  },
  {
    label: 'Something sweet',
    prompt: 'Recommend popular desserts I can order right now.',
    icon: CakeSlice,
  },
] as const;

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
    const msg = parsed.error?.message || parsed.message || raw;
    if (/^network error$/i.test(msg.trim()) || /failed to fetch/i.test(msg)) {
      return 'Connection to Genie was interrupted. Click Retry to continue.';
    }
    return msg;
  } catch {
    if (/^network error$/i.test(raw.trim()) || /failed to fetch/i.test(raw)) {
      return 'Connection to Genie was interrupted. Click Retry to continue.';
    }
    return raw;
  }
}

function activeChatStorageKey(userId: string): string {
  return `twiggy_active_chat_${userId}`;
}

function serializeToolInvocations(invocations: Message['toolInvocations']): ChatToolInvocation[] {
  if (!Array.isArray(invocations)) return [];
  const out: ChatToolInvocation[] = [];
  for (const inv of invocations) {
    if (!inv || typeof inv.toolCallId !== 'string' || typeof inv.toolName !== 'string') continue;
    const state =
      inv.state === 'result' || inv.state === 'call' || inv.state === 'partial-call'
        ? inv.state
        : 'result';
    out.push({
      toolCallId: inv.toolCallId,
      toolName: inv.toolName,
      state,
      args: inv.args,
      result: 'result' in inv ? inv.result : undefined,
    });
  }
  return out;
}

function hydrateStoredMessages(stored: readonly ChatMessageView[]): Message[] {
  return stored.map((m) => {
    const toolInvocations =
      m.tool_invocations.length > 0
        ? m.tool_invocations.map((inv) =>
            inv.state === 'result'
              ? {
                  state: 'result' as const,
                  toolCallId: inv.toolCallId,
                  toolName: inv.toolName,
                  args: inv.args ?? {},
                  result: inv.result ?? null,
                }
              : {
                  state: 'call' as const,
                  toolCallId: inv.toolCallId,
                  toolName: inv.toolName,
                  args: inv.args ?? {},
                },
          )
        : undefined;

    return {
      id: m.id,
      role: m.role,
      content: m.content,
      createdAt: new Date(m.created_at),
      ...(toolInvocations ? { toolInvocations } : {}),
    };
  });
}

function buildMessagesFingerprint(msgs: readonly Message[]): string {
  return msgs
    .filter((m) => m.role === 'user' || m.role === 'assistant')
    .map(
      (m) =>
        `${m.role}:${m.content.length}:${m.content.slice(-24)}:${m.toolInvocations?.length ?? 0}`,
    )
    .join('|');
}

function GenieChatWorkspace() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const {
    token,
    profile,
    cartData,
    cartQtyByDish,
    orders,
    cartBusy,
    configuredProviders,
    refreshCartAndOrders,
    addDish,
    updateCartQty,
    clearCart,
    showToast,
  } = useApp();

  const [desktopHistoryOpen, setDesktopHistoryOpen] = useState(false);
  const [mobileHistoryOpen, setMobileHistoryOpen] = useState(false);
  const [chatSessions, setChatSessions] = useState<ChatSessionSummary[]>([]);
  const [sessionsLoading, setSessionsLoading] = useState(true);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [loadingSessionId, setLoadingSessionId] = useState<string | null>(null);
  const [deletingSessionId, setDeletingSessionId] = useState<string | null>(null);

  const [desktopCartOpen, setDesktopCartOpen] = useState<boolean>(
    () => (cartData?.cart.item_count ?? 0) > 0,
  );
  const [mobileCartOpen, setMobileCartOpen] = useState(false);
  const prevCartCountRef = useRef<number>(cartData?.cart.item_count ?? 0);
  const chatScrollRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const consumedQueryRef = useRef<string | null>(null);
  const lastSyncedFingerprintRef = useRef<string>('');
  const activeSessionIdRef = useRef<string | null>(null);
  activeSessionIdRef.current = activeSessionId;

  const activeToken = token || '';
  const activeProfile = profile!;
  const timeOfDay = useMemo(() => getTimeOfDayMealContext(), []);
  const cityWeather = useCityWeather(activeProfile.city);
  const weatherContext = useMemo(
    () => (cityWeather ? getWeatherMealContext(cityWeather) : null),
    [cityWeather],
  );
  const speakTextRef = useRef<(text: string) => void>(() => {});

  const {
    messages,
    setMessages,
    input,
    setInput,
    handleInputChange,
    handleSubmit,
    append,
    reload,
    status,
    error: chatError,
  } = useChat({
    api: '/api/chat',
    headers: { Authorization: `Bearer ${activeToken}` },
    body: { provider: 'auto' },
    onFinish: (message) => {
      void refreshCartAndOrders();
      if (message?.content) {
        speakTextRef.current(message.content);
      }
    },
  });

  const voice = useVoiceOrdering({
    onTranscript: (text) => {
      setInput(text);
    },
  });
  speakTextRef.current = voice.speakText;

  const isStreaming = status === 'submitted' || status === 'streaming';
  const queryPrompt = searchParams.get('q');

  // Load persisted chat sessions from Neon Postgres & auto-resume active session on refresh
  useEffect(() => {
    if (!activeToken || !activeProfile?.user_id) return;
    let cancelled = false;
    setSessionsLoading(true);

    fetchChatSessions(activeToken)
      .then(async (sessions) => {
        if (cancelled) return;
        setChatSessions(sessions);

        // If user navigated with a fresh ?q=... prompt, start a fresh chat instead of resuming
        if (queryPrompt) return;

        const savedId = window.sessionStorage.getItem(activeChatStorageKey(activeProfile.user_id));
        if (savedId && sessions.some((s) => s.id === savedId)) {
          setLoadingSessionId(savedId);
          try {
            const detail = await fetchChatSession(activeToken, savedId);
            if (!cancelled) {
              const hydrated = hydrateStoredMessages(detail.messages);
              lastSyncedFingerprintRef.current = buildMessagesFingerprint(hydrated);
              setActiveSessionId(detail.id);
              setMessages(hydrated);
            }
          } catch {
            window.sessionStorage.removeItem(activeChatStorageKey(activeProfile.user_id));
          } finally {
            if (!cancelled) setLoadingSessionId(null);
          }
        }
      })
      .catch(() => {
        // Non-blocking: chat still works even if history table is temporarily unreachable
      })
      .finally(() => {
        if (!cancelled) setSessionsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeToken, activeProfile.user_id]); // intentionally mount/user-scoped

  // Persist conversation to Neon Postgres whenever a turn completes
  useEffect(() => {
    if (!activeToken || !activeProfile?.user_id) return;
    if (status !== 'ready' || messages.length === 0) return;

    const persistable = messages.flatMap((m) => {
      if (m.role !== 'user' && m.role !== 'assistant') return [];
      return [
        {
          id: m.id,
          role: m.role as 'user' | 'assistant',
          content: m.content ?? '',
          tool_invocations: serializeToolInvocations(m.toolInvocations),
        },
      ];
    });

    if (persistable.length === 0) return;
    const fingerprint = buildMessagesFingerprint(messages);
    if (fingerprint === lastSyncedFingerprintRef.current) return;
    lastSyncedFingerprintRef.current = fingerprint;

    let cancelled = false;
    (async () => {
      try {
        let sessionId = activeSessionIdRef.current;
        if (!sessionId) {
          const created = await createChatSession(activeToken);
          sessionId = created.id;
          if (!cancelled) {
            setActiveSessionId(sessionId);
            window.sessionStorage.setItem(activeChatStorageKey(activeProfile.user_id), sessionId);
          }
        }
        const saved = await syncChatSessionMessages(activeToken, sessionId, {
          messages: persistable,
        });
        if (!cancelled) {
          const summary: ChatSessionSummary = {
            id: saved.id,
            title: saved.title,
            message_count: saved.message_count,
            last_message_preview: saved.last_message_preview,
            created_at: saved.created_at,
            updated_at: saved.updated_at,
          };
          setChatSessions((prev) => [summary, ...prev.filter((s) => s.id !== summary.id)]);
        }
      } catch {
        // Non-blocking: never interrupt ordering flow if background save hiccups
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [status, messages, activeToken, activeProfile.user_id]);

  const handleSelectPastSession = useCallback(
    async (sessionId: string) => {
      if (!activeToken || isStreaming) return;
      if (sessionId === activeSessionId) {
        setMobileHistoryOpen(false);
        return;
      }
      setLoadingSessionId(sessionId);
      try {
        const detail = await fetchChatSession(activeToken, sessionId);
        const hydrated = hydrateStoredMessages(detail.messages);
        lastSyncedFingerprintRef.current = buildMessagesFingerprint(hydrated);
        setActiveSessionId(detail.id);
        setMessages(hydrated);
        window.sessionStorage.setItem(activeChatStorageKey(activeProfile.user_id), detail.id);
        setMobileHistoryOpen(false);
      } catch {
        showToast('Could not load that conversation.', 'error');
      } finally {
        setLoadingSessionId(null);
      }
    },
    [activeToken, activeProfile.user_id, activeSessionId, isStreaming, setMessages, showToast],
  );

  const handleStartNewChat = useCallback(() => {
    if (isStreaming) return;
    lastSyncedFingerprintRef.current = '';
    setActiveSessionId(null);
    setMessages([]);
    window.sessionStorage.removeItem(activeChatStorageKey(activeProfile.user_id));
    setMobileHistoryOpen(false);
    setTimeout(() => textareaRef.current?.focus(), 50);
  }, [isStreaming, setMessages, activeProfile.user_id]);

  const handleDeletePastSession = useCallback(
    async (sessionId: string) => {
      if (!activeToken) return;
      setDeletingSessionId(sessionId);
      try {
        await deleteChatSession(activeToken, sessionId);
        setChatSessions((prev) => prev.filter((s) => s.id !== sessionId));
        if (activeSessionId === sessionId) {
          lastSyncedFingerprintRef.current = '';
          setActiveSessionId(null);
          setMessages([]);
          window.sessionStorage.removeItem(activeChatStorageKey(activeProfile.user_id));
        }
        showToast('Conversation deleted');
      } catch {
        showToast('Could not delete conversation.', 'error');
      } finally {
        setDeletingSessionId(null);
      }
    },
    [activeToken, activeProfile.user_id, activeSessionId, setMessages, showToast],
  );

  useEffect(() => {
    if (queryPrompt && consumedQueryRef.current !== queryPrompt && !isStreaming) {
      consumedQueryRef.current = queryPrompt;
      lastSyncedFingerprintRef.current = '';
      setActiveSessionId(null);
      setMessages([]);
      window.sessionStorage.removeItem(activeChatStorageKey(activeProfile.user_id));
      router.replace('/genie', { scroll: false });
      void append({ role: 'user', content: queryPrompt });
    }
  }, [queryPrompt, isStreaming, append, router, setMessages, activeProfile.user_id]);

  useEffect(() => {
    chatScrollRef.current?.scrollTo({
      top: chatScrollRef.current.scrollHeight,
      behavior: 'smooth',
    });
  }, [messages, isStreaming]);

  // Auto-resize multiline composer textarea cleanly up to 120px
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
  }, [input]);

  const sendMessageText = useCallback(
    (text: string) => {
      const cleaned = text.trim();
      if (!cleaned || isStreaming) return;
      void append({ role: 'user', content: cleaned });
    },
    [append, isStreaming],
  );

  function handleComposerKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (!isStreaming && input.trim()) {
        handleSubmit(e as unknown as React.FormEvent<HTMLFormElement>);
      }
    }
  }

  // Auto-expand Live Cart on desktop when first item is added to an empty cart
  useEffect(() => {
    const nextCount = cartData?.cart.item_count ?? 0;
    if (prevCartCountRef.current === 0 && nextCount > 0) {
      setDesktopCartOpen(true);
    }
    prevCartCountRef.current = nextCount;
  }, [cartData?.cart.item_count]);

  const handleOpenCartFromChat = useCallback(() => {
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      setMobileCartOpen(true);
    } else {
      setDesktopCartOpen(true);
    }
  }, []);

  const handleUndoAdd = useCallback(
    (dishId: string) => {
      const currentQty = cartQtyByDish[dishId] ?? 0;
      if (currentQty > 0) {
        void updateCartQty(dishId, currentQty - 1);
      } else {
        sendMessageText('Please undo the last item added to my cart.');
      }
    },
    [cartQtyByDish, updateCartQty, sendMessageText],
  );

  const cartItemCount = cartData?.cart.item_count ?? 0;
  const cartTotal = cartData?.cart.total ?? 0;
  const formattedAllergens =
    activeProfile.allergens.length > 0
      ? activeProfile.allergens.map((a) => a.replace(/_/g, ' ')).join(', ')
      : null;

  const lastAssistantId = [...messages].reverse().find((m) => m.role === 'assistant')?.id;

  return (
    <div className="h-[calc(100dvh-4rem-3.5rem)] lg:h-[calc(100dvh-4rem)] overflow-hidden flex bg-[#FFF8F1]">
      {/* Collapsible Past Chats Drawer (Desktop Left Sidebar & Mobile Slide-Over) */}
      <PastChatsDrawer
        sessions={chatSessions}
        activeSessionId={activeSessionId}
        loading={sessionsLoading}
        loadingSessionId={loadingSessionId}
        deletingSessionId={deletingSessionId}
        desktopOpen={desktopHistoryOpen}
        mobileOpen={mobileHistoryOpen}
        onCollapseDesktop={() => setDesktopHistoryOpen(false)}
        onCloseMobile={() => setMobileHistoryOpen(false)}
        onSelectSession={(id) => void handleSelectPastSession(id)}
        onNewChat={handleStartNewChat}
        onDeleteSession={(id) => void handleDeletePastSession(id)}
      />

      {/* Main Conversational Concierge Column */}
      <div className="flex-1 min-w-0 flex flex-col h-full">
        {/* Compact Concierge Context Bar */}
        <div className="shrink-0 bg-[#FFF8F1]/95 backdrop-blur-xs border-b border-[#EFE3D7] px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            {/* Past Chats Drawer Toggle (Desktop) */}
            <button
              type="button"
              onClick={() => setDesktopHistoryOpen((v) => !v)}
              aria-expanded={desktopHistoryOpen}
              className={`hidden lg:inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-colors shrink-0 ${
                desktopHistoryOpen
                  ? 'bg-[#FFEFE6] border-[#F3D2BE] text-[#E0562F]'
                  : 'bg-white hover:bg-[#FFEFE6] border-[#E7DACD] hover:border-[#F36B43] text-[#252525] hover:text-[#E0562F]'
              }`}
            >
              <History className="w-3.5 h-3.5 text-[#F36B43]" />
              <span>Past Chats</span>
              {chatSessions.length > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-[#F3ECE4] text-[#57534E] text-[10px] font-bold leading-none">
                  {chatSessions.length}
                </span>
              )}
            </button>

            {/* Past Chats Drawer Toggle (Mobile/Tablet) */}
            <button
              type="button"
              onClick={() => setMobileHistoryOpen(true)}
              className="lg:hidden inline-flex items-center gap-1.5 rounded-full bg-white hover:bg-[#FFEFE6] border border-[#E7DACD] px-2.5 py-1 text-xs font-semibold text-[#252525] shrink-0"
            >
              <History className="w-3.5 h-3.5 text-[#F36B43]" />
              <span className="hidden sm:inline">Past Chats</span>
              {chatSessions.length > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-[#F3ECE4] text-[#57534E] text-[10px] font-bold leading-none">
                  {chatSessions.length}
                </span>
              )}
            </button>

            {messages.length > 0 && (
              <button
                type="button"
                disabled={isStreaming}
                onClick={handleStartNewChat}
                title="Start a new chat"
                className="inline-flex items-center gap-1 rounded-full bg-white hover:bg-[#FFEFE6] border border-[#E7DACD] hover:border-[#F36B43] px-2.5 py-1 text-xs font-semibold text-[#57534E] hover:text-[#E0562F] transition-colors shrink-0 disabled:opacity-50"
              >
                <SquarePen className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">New</span>
              </button>
            )}

            <Link
              href="/profile/preferences"
              className="inline-flex items-center gap-1.5 text-xs text-[#57534E] hover:text-[#111111] transition-colors min-w-0 ml-1"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-[#26845B] shrink-0" />
              <span className="truncate">
                <strong className="text-[#111111]">{activeProfile.diet.toUpperCase()}</strong>
                {formattedAllergens ? ` · No ${formattedAllergens}` : ''} · Budget ₹
                {activeProfile.budget}
              </span>
            </Link>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Voice Replies Toggle (Speech-Out) */}
            {voice.speechOutSupported && (
              <button
                type="button"
                onClick={voice.isSpeaking ? voice.stopSpeaking : voice.toggleVoiceOutput}
                aria-pressed={voice.voiceOutputEnabled}
                title={
                  voice.isSpeaking
                    ? 'Stop speaking'
                    : voice.voiceOutputEnabled
                      ? 'Voice replies ON (click to mute)'
                      : 'Read Genie replies aloud'
                }
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold transition-colors ${
                  voice.isSpeaking
                    ? 'bg-[#F36B43] border-[#F36B43] text-white'
                    : voice.voiceOutputEnabled
                      ? 'bg-[#FFEFE6] border-[#F3D2BE] text-[#E0562F]'
                      : 'bg-white hover:bg-[#FFEFE6] border-[#E7DACD] text-[#57534E] hover:text-[#111111]'
                }`}
              >
                {voice.voiceOutputEnabled ? (
                  <Volume2 className="w-3.5 h-3.5" />
                ) : (
                  <VolumeX className="w-3.5 h-3.5" />
                )}
                <span className="hidden sm:inline">
                  {voice.isSpeaking ? 'Speaking...' : voice.voiceOutputEnabled ? 'Voice On' : 'Voice'}
                </span>
              </button>
            )}

            {/* Desktop Collapsible Live Cart Toggle */}
            <button
              type="button"
              onClick={() => setDesktopCartOpen((v) => !v)}
              aria-expanded={desktopCartOpen}
              className={`hidden lg:inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
                desktopCartOpen
                  ? 'bg-[#FFEFE6] border-[#F3D2BE] text-[#E0562F]'
                  : 'bg-white hover:bg-[#FFEFE6] border-[#E7DACD] hover:border-[#F36B43] text-[#252525] hover:text-[#E0562F]'
              }`}
            >
              <ShoppingBag className="w-3.5 h-3.5 text-[#F36B43]" />
              <span>Live Cart</span>
              <span
                className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold leading-none ${
                  cartItemCount > 0
                    ? 'bg-[#F36B43] text-white'
                    : 'bg-[#F3ECE4] text-[#6B6560]'
                }`}
              >
                {cartItemCount}
              </span>
              {cartTotal > 0 && <span>· ₹{cartTotal}</span>}
              {desktopCartOpen ? (
                <PanelRightClose className="w-3.5 h-3.5 opacity-80" />
              ) : (
                <PanelRightOpen className="w-3.5 h-3.5 opacity-80" />
              )}
            </button>

            {/* Mobile / Tablet Live Cart Drawer Trigger */}
            <button
              type="button"
              onClick={() => setMobileCartOpen(true)}
              className="lg:hidden inline-flex items-center gap-1.5 rounded-full bg-[#FFEFE6] hover:bg-[#F36B43] text-[#E0562F] hover:text-white border border-[#F3D2BE] px-3 py-1 text-xs font-semibold transition-colors"
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              <span>Cart</span>
              <span className="px-1.5 py-0.5 rounded-full bg-[#F36B43] text-white text-[10px] font-bold leading-none">
                {cartItemCount}
              </span>
              {cartTotal > 0 && <span className="hidden sm:inline">· ₹{cartTotal}</span>}
            </button>
          </div>
        </div>

        {configuredProviders.length === 0 && (
          <div className="shrink-0 bg-amber-50 border-b border-amber-200 px-4 py-2 text-xs text-amber-900 text-center">
            Add <code className="font-mono font-semibold">GOOGLE_GENERATIVE_AI_API_KEY</code> and/or{' '}
            <code className="font-mono font-semibold">GROQ_API_KEY</code> to{' '}
            <code className="font-mono">apps/web/.env.local</code> to enable live Genie chat.
          </div>
        )}

        {/* Scrollable Conversation Area */}
        <div ref={chatScrollRef} className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 sm:py-6">
          {messages.length === 0 ? (
            /* 1. Inviting Welcome Screen — Big Bold Outline Logo -> Headline -> Info & Chips */
            <div className="min-h-full max-w-2xl mx-auto flex flex-col items-center justify-start sm:justify-center text-center py-6 sm:py-10 space-y-6 animate-genie-in">
              <div className="flex flex-col items-center space-y-4">
                <img
                  src="/twiggy-chef-hero.png"
                  alt="Twiggy Genie chef illustration"
                  width={136}
                  height={136}
                  className="w-28 h-28 sm:w-36 sm:h-36 object-contain select-none"
                />

                <h1 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight text-[#111111]">
                  What are you craving today?
                </h1>
              </div>

              <div className="space-y-5 w-full flex flex-col items-center">
                <p className="text-sm text-[#57534E] max-w-lg mx-auto leading-relaxed">
                  Tell Genie your mood, budget, or spice level — I&apos;ll explore live menus in{' '}
                  <strong className="text-[#252525]">{activeProfile.city}</strong>, check your{' '}
                  <strong className="text-[#252525]">{activeProfile.diet.toUpperCase()}</strong>
                  {formattedAllergens ? ` & ${formattedAllergens}-free` : ''} preferences, and
                  preview every order before you confirm.
                </p>

                {/* Suggestion Chips (Core + Weather + Time-of-Day + Hinglish) */}
                <div className="w-full max-w-xl flex flex-wrap items-center justify-center gap-2.5">
                  {cityWeather && weatherContext?.quickChips[0] && (
                    <button
                      type="button"
                      disabled={isStreaming}
                      onClick={() => sendMessageText(weatherContext.quickChips[0]!.prompt)}
                      className="inline-flex items-center gap-2 rounded-full bg-[#FFEFE6] hover:bg-[#F36B43] border border-[#F3D2BE] hover:border-[#F36B43] px-4 py-2.5 text-xs sm:text-[13px] font-semibold text-[#D94E26] hover:text-white shadow-[0_2px_8px_rgba(37,37,37,0.03)] transition-all disabled:opacity-50"
                    >
                      <GenieWeatherIcon mood={cityWeather.mood} className="w-3.5 h-3.5" />
                      {Math.round(cityWeather.temperatureC)}°C · {weatherContext.quickChips[0].label}
                    </button>
                  )}

                  {timeOfDay.quickChips[0] && (
                    <button
                      type="button"
                      disabled={isStreaming}
                      onClick={() => sendMessageText(timeOfDay.quickChips[0]!.prompt)}
                      className="inline-flex items-center gap-2 rounded-full bg-[#FFEFE6] hover:bg-[#F36B43] border border-[#F3D2BE] hover:border-[#F36B43] px-4 py-2.5 text-xs sm:text-[13px] font-semibold text-[#D94E26] hover:text-white shadow-[0_2px_8px_rgba(37,37,37,0.03)] transition-all disabled:opacity-50"
                    >
                      <Sun className="w-3.5 h-3.5" />
                      {timeOfDay.quickChips[0].label}
                    </button>
                  )}

                  {WELCOME_SUGGESTIONS.map((item) => {
                    const Icon = item.icon;
                    return (
                      <button
                        key={item.label}
                        type="button"
                        disabled={isStreaming}
                        onClick={() => sendMessageText(item.prompt)}
                        className="inline-flex items-center gap-2 rounded-full bg-white hover:bg-[#FFEFE6] border border-[#E7DACD] hover:border-[#F36B43] px-4 py-2.5 text-xs sm:text-[13px] font-semibold text-[#252525] hover:text-[#D94E26] shadow-[0_2px_8px_rgba(37,37,37,0.03)] transition-all disabled:opacity-50"
                      >
                        <Icon className="w-3.5 h-3.5 text-[#F36B43]" />
                        {item.label}
                      </button>
                    );
                  })}

                  <button
                    type="button"
                    disabled={isStreaming}
                    onClick={() =>
                      sendMessageText('Kuch chatpata aur tasty 300 ke andar suggest karo')
                    }
                    className="inline-flex items-center gap-2 rounded-full bg-white hover:bg-[#FFEFE6] border border-[#E7DACD] hover:border-[#F36B43] px-4 py-2.5 text-xs sm:text-[13px] font-semibold text-[#252525] hover:text-[#D94E26] shadow-[0_2px_8px_rgba(37,37,37,0.03)] transition-all disabled:opacity-50"
                  >
                    <Languages className="w-3.5 h-3.5 text-[#F36B43]" />
                    Hinglish: Kuch chatpata under ₹300
                  </button>
                </div>

                {/* G2 Preference Memory: Your Usuals One-Tap Smart Reorder */}
                <YourUsualsStrip variant="genie" onAskGenieUsual={sendMessageText} />
              </div>
            </div>
          ) : (
            /* 2. Polished Multi-Turn Conversation Feed */
            <div className="max-w-3xl mx-auto space-y-6 pb-4">
              {messages.map((message) => {
                const isUser = message.role === 'user';
                const isLatestAssistant = !isUser && message.id === lastAssistantId;
                const invocations = !isUser ? message.toolInvocations : undefined;
                const placedOrderId = !isUser ? extractPlacedOrderId(invocations) : null;

                const recommendedDishes = !isUser
                  ? extractRecommendedDishes(invocations, message.content || '')
                  : [];
                const recommendedRestaurants = !isUser
                  ? extractRecommendedRestaurants(invocations, message.content || '')
                  : [];

                const isSearchingMenuNow =
                  isLatestAssistant &&
                  isStreaming &&
                  Boolean(
                    invocations?.some(
                      (i) =>
                        (i.toolName === 'search_restaurants' || i.toolName === 'get_menu') &&
                        i.state !== 'result',
                    ),
                  );

                if (isUser) {
                  return (
                    <div
                      key={message.id}
                      className="flex justify-end animate-genie-in"
                    >
                      <div className="max-w-[82%] sm:max-w-[75%] rounded-2xl rounded-br-sm bg-[#FFEFE6] border border-[#F4D5C1] px-4 py-2.5 text-[14.5px] leading-relaxed text-[#111111] shadow-2xs whitespace-pre-wrap">
                        {message.content}
                      </div>
                    </div>
                  );
                }

                return (
                  <div
                    key={message.id}
                    className="flex items-start gap-3 animate-genie-in"
                  >
                    {/* Genie Avatar */}
                    <div className="w-8 h-8 rounded-full bg-[#FFEFE6] border border-[#F4D5C1] flex items-center justify-center shrink-0 mt-0.5">
                      <TwiggyLogoMark className="w-6 h-6" />
                    </div>

                    {/* Genie Content Stack (clean open typography, no heavy outer card) */}
                    <div className="flex-1 min-w-0 space-y-3">
                      {invocations && invocations.length > 0 && (
                        <ToolCallTrace invocations={invocations} />
                      )}

                      {message.content && <ChatMarkdown content={message.content} />}

                      {/* Skeleton while searching menus / recommendations */}
                      {isSearchingMenuNow && recommendedDishes.length === 0 && (
                        <GenieRecommendationSkeleton />
                      )}

                      {!message.content && isLatestAssistant && isStreaming && !isSearchingMenuNow && (
                        <div className="inline-flex items-center gap-2 text-xs text-[#6B6560] py-1">
                          <Loader2 className="w-3.5 h-3.5 text-[#F36B43] animate-spin" />
                          <span>Genie is preparing your reply...</span>
                        </div>
                      )}

                      {/* Rich Inline Food / Restaurant Recommendation Cards */}
                      {(recommendedDishes.length > 0 || recommendedRestaurants.length > 0) && (
                        <GenieDishCards
                          dishes={recommendedDishes}
                          restaurants={recommendedRestaurants}
                          userDiet={activeProfile.diet}
                          cartQtyByDish={cartQtyByDish}
                          cartBusy={cartBusy}
                          onAddDish={(d) => void addDish(d)}
                          onUpdateQty={(id, q) => void updateCartQty(id, q)}
                          onExploreRestaurantInChat={(restName) =>
                            sendMessageText(`Show me the best dishes from ${restName}.`)
                          }
                        />
                      )}

                      {/* Live Order Tracker when an order is placed */}
                      {placedOrderId && (
                        <div className="space-y-2.5 pt-1 max-w-xl">
                          <LiveOrderTracker
                            orderId={placedOrderId}
                            token={activeToken}
                            onOrderChanged={() => void refreshCartAndOrders()}
                          />
                          <div className="flex flex-wrap gap-2">
                            <Link
                              href={`/orders/${encodeURIComponent(placedOrderId)}/track`}
                              className="inline-flex items-center gap-1 rounded-full bg-[#F36B43] hover:bg-[#E25B34] text-white px-3.5 py-1.5 text-xs font-semibold transition-colors"
                            >
                              Track Order Live <ArrowRight className="w-3.5 h-3.5" />
                            </Link>
                            <Link
                              href={`/orders/${encodeURIComponent(placedOrderId)}`}
                              className="inline-flex items-center gap-1 rounded-full bg-white border border-[#E5D9CC] hover:border-[#111111] text-[#252525] px-3.5 py-1.5 text-xs font-semibold transition-colors"
                            >
                              View Order Details
                            </Link>
                          </div>
                        </div>
                      )}

                      {/* Contextual Quick Action Chips (only on latest completed Genie message) */}
                      {isLatestAssistant && !isStreaming && (
                        <ContextualActions
                          invocations={invocations}
                          userDiet={activeProfile.diet}
                          cartItemCount={cartItemCount}
                          disabled={isStreaming || cartBusy}
                          onSendPrompt={sendMessageText}
                          onOpenCart={handleOpenCartFromChat}
                          onUndoAdd={handleUndoAdd}
                        />
                      )}
                    </div>
                  </div>
                );
              })}

              {chatError && (
                <div className="rounded-2xl bg-red-50 border border-red-200 px-4 py-3 text-xs text-red-800 flex flex-wrap items-center justify-between gap-3">
                  <span className="flex-1 min-w-[200px]">{formatChatError(chatError.message)}</span>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={isStreaming}
                      onClick={() => void reload()}
                      className="inline-flex items-center gap-1 rounded-full bg-[#F36B43] hover:bg-[#E25B34] text-white px-3 py-1 font-semibold transition-colors disabled:opacity-50"
                    >
                      <RefreshCw className="w-3 h-3" /> Retry
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* 6. Fixed Bottom Chat Composer with Voice Ordering (Speech-In) */}
        <div className="shrink-0 border-t border-[#EFE3D7] bg-[#FFF8F1] px-4 sm:px-6 pt-3 pb-3 sm:pb-4">
          <form onSubmit={handleSubmit} className="max-w-3xl mx-auto">
            {voice.isListening && (
              <div className="mb-2 flex items-center justify-center gap-2 text-xs font-medium text-[#D94E26]">
                <span className="w-2 h-2 rounded-full bg-[#F36B43] animate-ping" />
                <span>Listening... speak in English or Hinglish</span>
              </div>
            )}
            {voice.voiceError && !voice.isListening && (
              <p className="mb-2 text-center text-xs text-red-700">{voice.voiceError}</p>
            )}
            <div className="flex items-end gap-2 rounded-2xl border border-[#E5D8CA] bg-white px-3.5 py-2 shadow-[0_6px_20px_rgba(37,37,37,0.05)] focus-within:border-[#F36B43] focus-within:ring-2 focus-within:ring-[#F36B43]/15 transition-all">
              <textarea
                ref={textareaRef}
                rows={1}
                value={input}
                onChange={handleInputChange}
                onKeyDown={handleComposerKeyDown}
                disabled={isStreaming}
                placeholder="Tell Genie what you're craving (English or Hinglish)..."
                aria-label="Tell Genie what you're craving"
                className="flex-1 resize-none bg-transparent py-1.5 text-sm text-[#111111] placeholder:text-[#8C847C] focus:outline-none disabled:opacity-60 max-h-[120px] leading-relaxed"
              />
              {voice.speechInSupported && (
                <button
                  type="button"
                  disabled={isStreaming}
                  onClick={voice.toggleListening}
                  aria-label={voice.isListening ? 'Stop voice input' : 'Start voice ordering'}
                  title={
                    voice.isListening
                      ? 'Stop listening'
                      : 'Speak your order (English or Hinglish)'
                  }
                  className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 transition-all disabled:opacity-45 ${
                    voice.isListening
                      ? 'bg-[#F36B43] text-white ring-4 ring-[#F36B43]/25'
                      : 'bg-[#FFF3EA] hover:bg-[#FFE6D6] text-[#E0562F]'
                  }`}
                >
                  {voice.isListening ? (
                    <MicOff className="w-4 h-4" />
                  ) : (
                    <Mic className="w-4 h-4" />
                  )}
                </button>
              )}
              <button
                type="submit"
                disabled={isStreaming || !input.trim()}
                aria-label={isStreaming ? 'Genie is responding' : 'Send message'}
                className="w-9 h-9 rounded-xl bg-[#F36B43] hover:bg-[#E25B34] active:scale-95 disabled:opacity-45 disabled:hover:bg-[#F36B43] text-white flex items-center justify-center shrink-0 shadow-xs transition-all"
              >
                {isStreaming ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <ArrowUp className="w-4 h-4 stroke-[2.5]" />
                )}
              </button>
            </div>
            <p className="hidden sm:block text-[11px] text-[#9A9188] text-center mt-1.5">
              Press <kbd className="font-sans font-semibold text-[#6B6560]">Enter</kbd> to send ·{' '}
              <kbd className="font-sans font-semibold text-[#6B6560]">Shift + Enter</kbd> for a new
              line · English, Hinglish &amp; Voice supported
            </p>
          </form>
        </div>
      </div>

      {/* 7. Collapsible Live Cart Sidebar (Desktop) & Slide-Over Drawer (Mobile/Tablet) */}
      <CartSidebar
        token={activeToken}
        cartData={cartData}
        orders={orders}
        busy={cartBusy}
        onUpdateQty={(id, q) => void updateCartQty(id, q)}
        onClearCart={() => void clearCart()}
        onRefreshOrders={() => void refreshCartAndOrders()}
        desktopOpen={desktopCartOpen}
        onCollapseDesktop={() => setDesktopCartOpen(false)}
        mobileOpen={mobileCartOpen}
        onCloseMobile={() => setMobileCartOpen(false)}
      />
    </div>
  );
}

export default function GeniePage() {
  return (
    <ProtectedRoute>
      <Suspense fallback={<div className="p-8 text-sm text-[#858585]">Opening Genie...</div>}>
        <GenieChatWorkspace />
      </Suspense>
    </ProtectedRoute>
  );
}
