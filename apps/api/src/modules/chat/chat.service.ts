import { randomUUID } from 'node:crypto';
import {
  CreateChatSessionInputSchema,
  SyncChatMessagesInputSchema,
  type ChatMessageView,
  type ChatRole,
  type ChatSessionDetail,
  type ChatSessionSummary,
  type ChatToolInvocation,
} from '@twiggy/shared';
import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import type { AppDatabase } from '../../db/client.js';
import { chatMessages, chatSessions } from '../../db/schema.js';
import { AppError } from '../../middleware/error-handler.js';

const DEFAULT_TITLE = 'New chat';

function deriveTitleFromPrompt(content: string): string {
  const collapsed = content.replace(/\s+/g, ' ').trim();
  if (!collapsed) return DEFAULT_TITLE;
  if (collapsed.length <= 56) return collapsed;
  return `${collapsed.slice(0, 53).trimEnd()}...`;
}

function makePreview(content: string): string | null {
  const collapsed = content.replace(/[#*_`>[\]]+/g, '').replace(/\s+/g, ' ').trim();
  if (!collapsed) return null;
  if (collapsed.length <= 90) return collapsed;
  return `${collapsed.slice(0, 87).trimEnd()}...`;
}

export class ChatHistoryService {
  constructor(private readonly db: AppDatabase) {}

  async listSessions(userId: string): Promise<ChatSessionSummary[]> {
    const sessions = await this.db
      .select()
      .from(chatSessions)
      .where(eq(chatSessions.userId, userId))
      .orderBy(desc(chatSessions.updatedAt))
      .limit(30);

    if (sessions.length === 0) return [];

    const sessionIds = sessions.map((s) => s.id);
    const allMessages = await this.db
      .select({
        sessionId: chatMessages.sessionId,
        content: chatMessages.content,
        seq: chatMessages.seq,
      })
      .from(chatMessages)
      .where(inArray(chatMessages.sessionId, sessionIds))
      .orderBy(asc(chatMessages.seq));

    const statsBySession = new Map<string, { count: number; lastContent: string | null }>();
    for (const msg of allMessages) {
      const prev = statsBySession.get(msg.sessionId);
      const nextPreview = msg.content.trim() ? msg.content : (prev?.lastContent ?? null);
      statsBySession.set(msg.sessionId, {
        count: (prev?.count ?? 0) + 1,
        lastContent: nextPreview,
      });
    }

    return sessions.map((s) => {
      const stat = statsBySession.get(s.id);
      return {
        id: s.id,
        title: s.title,
        message_count: stat?.count ?? 0,
        last_message_preview: stat?.lastContent ? makePreview(stat.lastContent) : null,
        created_at: s.createdAt.toISOString(),
        updated_at: s.updatedAt.toISOString(),
      };
    });
  }

  async createSession(userId: string, rawInput?: unknown): Promise<ChatSessionDetail> {
    const input = CreateChatSessionInputSchema.parse(rawInput ?? {});
    const now = new Date();
    const id = `chat_${randomUUID()}`;
    const title = input.title ?? DEFAULT_TITLE;

    await this.db.insert(chatSessions).values({
      id,
      userId,
      title,
      createdAt: now,
      updatedAt: now,
    });

    return {
      id,
      title,
      message_count: 0,
      last_message_preview: null,
      created_at: now.toISOString(),
      updated_at: now.toISOString(),
      messages: [],
    };
  }

  async getSession(userId: string, sessionId: string): Promise<ChatSessionDetail> {
    const [session] = await this.db
      .select()
      .from(chatSessions)
      .where(and(eq(chatSessions.id, sessionId), eq(chatSessions.userId, userId)))
      .limit(1);

    if (!session) {
      throw new AppError(404, 'CHAT_SESSION_NOT_FOUND', `Chat session "${sessionId}" was not found.`);
    }

    const rows = await this.db
      .select()
      .from(chatMessages)
      .where(eq(chatMessages.sessionId, session.id))
      .orderBy(asc(chatMessages.seq));

    const messages: ChatMessageView[] = rows.map((row) => ({
      id: row.id,
      session_id: row.sessionId,
      role: row.role as ChatRole,
      content: row.content,
      tool_invocations: Array.isArray(row.toolInvocations)
        ? (row.toolInvocations as ChatToolInvocation[])
        : [],
      created_at: row.createdAt.toISOString(),
    }));

    const lastNonEmpty = [...messages].reverse().find((m) => m.content.trim().length > 0);

    return {
      id: session.id,
      title: session.title,
      message_count: messages.length,
      last_message_preview: lastNonEmpty ? makePreview(lastNonEmpty.content) : null,
      created_at: session.createdAt.toISOString(),
      updated_at: session.updatedAt.toISOString(),
      messages,
    };
  }

  async syncSessionMessages(
    userId: string,
    sessionId: string,
    rawInput: unknown,
  ): Promise<ChatSessionDetail> {
    const input = SyncChatMessagesInputSchema.parse(rawInput);

    const [session] = await this.db
      .select()
      .from(chatSessions)
      .where(and(eq(chatSessions.id, sessionId), eq(chatSessions.userId, userId)))
      .limit(1);

    if (!session) {
      throw new AppError(404, 'CHAT_SESSION_NOT_FOUND', `Chat session "${sessionId}" was not found.`);
    }

    const firstUserMsg = input.messages.find((m) => m.role === 'user' && m.content.trim().length > 0);
    const nextTitle =
      input.title ??
      (session.title === DEFAULT_TITLE && firstUserMsg
        ? deriveTitleFromPrompt(firstUserMsg.content)
        : session.title);

    const now = new Date();

    await this.db.transaction(async (tx) => {
      await tx.delete(chatMessages).where(eq(chatMessages.sessionId, session.id));

      if (input.messages.length > 0) {
        const seenIds = new Set<string>();
        await tx.insert(chatMessages).values(
          input.messages.map((m, idx) => {
            // Prefix with sessionId if client message ID might collide across sessions
            const baseId = m.id ? `${session.id}::${m.id}` : `cmsg_${randomUUID()}`;
            const uniqueId = seenIds.has(baseId) ? `cmsg_${randomUUID()}` : baseId;
            seenIds.add(uniqueId);
            return {
              id: uniqueId,
              sessionId: session.id,
              role: m.role,
              content: m.content,
              toolInvocations: m.tool_invocations ?? [],
              seq: idx,
              createdAt: now,
            };
          }),
        );
      }

      await tx
        .update(chatSessions)
        .set({ title: nextTitle, updatedAt: now })
        .where(eq(chatSessions.id, session.id));
    });

    return this.getSession(userId, session.id);
  }

  async renameSession(userId: string, sessionId: string, title: string): Promise<ChatSessionSummary> {
    const cleaned = title.trim().slice(0, 80);
    if (!cleaned) {
      throw new AppError(400, 'INVALID_TITLE', 'Chat title cannot be empty.');
    }

    const [updated] = await this.db
      .update(chatSessions)
      .set({ title: cleaned, updatedAt: new Date() })
      .where(and(eq(chatSessions.id, sessionId), eq(chatSessions.userId, userId)))
      .returning();

    if (!updated) {
      throw new AppError(404, 'CHAT_SESSION_NOT_FOUND', `Chat session "${sessionId}" was not found.`);
    }

    const detail = await this.getSession(userId, updated.id);
    return {
      id: detail.id,
      title: detail.title,
      message_count: detail.message_count,
      last_message_preview: detail.last_message_preview,
      created_at: detail.created_at,
      updated_at: detail.updated_at,
    };
  }

  async deleteSession(userId: string, sessionId: string): Promise<{ deleted: true; id: string }> {
    const [deleted] = await this.db
      .delete(chatSessions)
      .where(and(eq(chatSessions.id, sessionId), eq(chatSessions.userId, userId)))
      .returning({ id: chatSessions.id });

    if (!deleted) {
      throw new AppError(404, 'CHAT_SESSION_NOT_FOUND', `Chat session "${sessionId}" was not found.`);
    }

    return { deleted: true, id: deleted.id };
  }
}
