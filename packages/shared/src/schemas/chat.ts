import { z } from 'zod';

export const ChatRoleSchema = z.enum(['user', 'assistant']);
export type ChatRole = z.infer<typeof ChatRoleSchema>;

export const ChatToolInvocationSchema = z.object({
  toolCallId: z.string(),
  toolName: z.string(),
  state: z.enum(['call', 'partial-call', 'result']).default('result'),
  args: z.unknown().optional(),
  result: z.unknown().optional(),
});
export type ChatToolInvocation = z.infer<typeof ChatToolInvocationSchema>;

export const ChatMessageViewSchema = z.object({
  id: z.string(),
  session_id: z.string(),
  role: ChatRoleSchema,
  content: z.string(),
  tool_invocations: z.array(ChatToolInvocationSchema),
  created_at: z.string(),
});
export type ChatMessageView = z.infer<typeof ChatMessageViewSchema>;

export const ChatSessionSummarySchema = z.object({
  id: z.string(),
  title: z.string(),
  message_count: z.number().int().nonnegative(),
  last_message_preview: z.string().nullable(),
  created_at: z.string(),
  updated_at: z.string(),
});
export type ChatSessionSummary = z.infer<typeof ChatSessionSummarySchema>;

export const ChatSessionDetailSchema = ChatSessionSummarySchema.extend({
  messages: z.array(ChatMessageViewSchema),
});
export type ChatSessionDetail = z.infer<typeof ChatSessionDetailSchema>;

export const CreateChatSessionInputSchema = z.object({
  title: z.string().trim().min(1).max(80).optional(),
});
export type CreateChatSessionInput = z.infer<typeof CreateChatSessionInputSchema>;

export const SyncChatMessagesInputSchema = z.object({
  title: z.string().trim().min(1).max(80).optional(),
  messages: z
    .array(
      z.object({
        id: z.string().min(1).max(120).optional(),
        role: ChatRoleSchema,
        content: z.string().max(24000),
        tool_invocations: z.array(ChatToolInvocationSchema).max(40).optional(),
      }),
    )
    .max(100),
});
export type SyncChatMessagesInput = z.infer<typeof SyncChatMessagesInputSchema>;
