'use client';

import type { ChatSessionSummary } from '@twiggy/shared';
import { History, Loader2, MessageSquare, Plus, Trash2, X } from 'lucide-react';

interface PastChatsDrawerProps {
  sessions: ChatSessionSummary[];
  activeSessionId: string | null;
  loading: boolean;
  loadingSessionId: string | null;
  deletingSessionId: string | null;
  desktopOpen: boolean;
  mobileOpen: boolean;
  onCollapseDesktop: () => void;
  onCloseMobile: () => void;
  onSelectSession: (sessionId: string) => void;
  onNewChat: () => void;
  onDeleteSession: (sessionId: string) => void;
}

function formatRelativeDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMins = Math.floor(diffMs / 60_000);
  if (diffMins < 1) return 'Just now';
  if (diffMins < 60) return `${diffMins}m ago`;

  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const yesterdayStart = todayStart - 86_400_000;
  const t = date.getTime();

  if (t >= todayStart) {
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  if (t >= yesterdayStart) {
    return 'Yesterday';
  }
  return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

function DrawerInner({
  sessions,
  activeSessionId,
  loading,
  loadingSessionId,
  deletingSessionId,
  onClose,
  onSelectSession,
  onNewChat,
  onDeleteSession,
}: Omit<PastChatsDrawerProps, 'desktopOpen' | 'mobileOpen' | 'onCollapseDesktop' | 'onCloseMobile'> & {
  onClose: () => void;
}) {
  return (
    <div className="flex flex-col h-full bg-[#FFFDFB]">
      {/* Drawer Header */}
      <div className="shrink-0 px-4 py-3.5 border-b border-[#EFE3D7] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <History className="w-4 h-4 text-[#F36B43] shrink-0" />
          <h2 className="font-display font-bold text-sm text-[#111111] truncate">Past Chats</h2>
          {sessions.length > 0 && (
            <span className="px-1.5 py-0.5 rounded-full bg-[#FFEFE6] text-[#D94E26] text-[10px] font-bold leading-none">
              {sessions.length}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close past chats"
          className="p-1.5 rounded-lg text-[#78716C] hover:text-[#111111] hover:bg-[#F4E9DC]/70 transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* New Chat CTA */}
      <div className="shrink-0 p-3 border-b border-[#F3ECE4]">
        <button
          type="button"
          onClick={onNewChat}
          className="w-full rounded-xl bg-[#F36B43] hover:bg-[#E25B34] text-white font-semibold py-2 px-3 text-xs inline-flex items-center justify-center gap-1.5 shadow-xs transition-colors"
        >
          <Plus className="w-3.5 h-3.5" />
          New Chat
        </button>
      </div>

      {/* Session List */}
      <div className="flex-1 overflow-y-auto p-2.5 space-y-1.5">
        {loading ? (
          <div className="py-10 flex flex-col items-center justify-center gap-2 text-xs text-[#858585]">
            <Loader2 className="w-5 h-5 animate-spin text-[#F36B43]" />
            <span>Loading past chats...</span>
          </div>
        ) : sessions.length === 0 ? (
          <div className="px-3 py-8 text-center space-y-2">
            <div className="w-10 h-10 rounded-xl bg-[#FFF0EB] text-[#F36B43] flex items-center justify-center mx-auto">
              <MessageSquare className="w-5 h-5" />
            </div>
            <p className="text-xs font-semibold text-[#252525]">No past chats yet</p>
            <p className="text-[11px] text-[#858585] leading-relaxed">
              Your Genie conversations are saved automatically so you can resume or reorder anytime.
            </p>
          </div>
        ) : (
          sessions.map((session) => {
            const isActive = session.id === activeSessionId;
            const isLoadingThis = session.id === loadingSessionId;
            const isDeletingThis = session.id === deletingSessionId;

            return (
              <div
                key={session.id}
                className={`group relative rounded-xl border transition-all ${
                  isActive
                    ? 'bg-[#FFEFE6] border-[#F3D2BE]'
                    : 'bg-white border-transparent hover:border-[#EFE3D7] hover:bg-[#FFF8F1]'
                }`}
              >
                <button
                  type="button"
                  disabled={isLoadingThis || isDeletingThis}
                  onClick={() => onSelectSession(session.id)}
                  className="w-full text-left px-3 py-2.5 pr-9 space-y-1 disabled:opacity-60"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`text-xs font-semibold truncate ${
                        isActive ? 'text-[#C84A24]' : 'text-[#111111]'
                      }`}
                    >
                      {session.title}
                    </span>
                    {isLoadingThis && (
                      <Loader2 className="w-3 h-3 animate-spin text-[#F36B43] shrink-0" />
                    )}
                  </div>
                  {session.last_message_preview && (
                    <p className="text-[11px] text-[#78716C] line-clamp-1">
                      {session.last_message_preview}
                    </p>
                  )}
                  <div className="flex items-center gap-2 text-[10px] text-[#9A9188]">
                    <span>{formatRelativeDate(session.updated_at)}</span>
                    <span>·</span>
                    <span>
                      {session.message_count}{' '}
                      {session.message_count === 1 ? 'message' : 'messages'}
                    </span>
                  </div>
                </button>

                <button
                  type="button"
                  disabled={isDeletingThis}
                  onClick={(e) => {
                    e.stopPropagation();
                    onDeleteSession(session.id);
                  }}
                  title="Delete conversation"
                  aria-label={`Delete chat ${session.title}`}
                  className="absolute right-2 top-2.5 p-1.5 rounded-lg text-[#9A9188] opacity-70 sm:opacity-0 sm:group-hover:opacity-100 hover:text-red-600 hover:bg-red-50 transition-all disabled:opacity-40"
                >
                  {isDeletingThis ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Trash2 className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

export function PastChatsDrawer(props: PastChatsDrawerProps) {
  const { desktopOpen, mobileOpen, onCollapseDesktop, onCloseMobile } = props;

  return (
    <>
      {/* Desktop collapsible left drawer */}
      {desktopOpen && (
        <aside
          aria-label="Past chats"
          className="hidden lg:flex w-72 shrink-0 border-r border-[#EFE3D7] h-full flex-col"
        >
          <DrawerInner {...props} onClose={onCollapseDesktop} />
        </aside>
      )}

      {/* Mobile & Tablet slide-over drawer */}
      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <aside
            aria-label="Past chats"
            className="relative z-10 w-[84%] max-w-xs h-full border-r border-[#EFE3D7] shadow-2xl flex flex-col"
          >
            <DrawerInner {...props} onClose={onCloseMobile} />
          </aside>
          <div
            aria-hidden="true"
            onClick={onCloseMobile}
            className="flex-1 bg-black/35 backdrop-blur-[1px]"
          />
        </div>
      )}
    </>
  );
}
