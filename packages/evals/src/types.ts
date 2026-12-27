import type { DietType, OrderView, UserProfile, ViewCartOutput } from '@twiggy/shared';

export interface EvalIntentExpectation {
  diet_ok?: boolean;
  no_allergen?: string;
  max_total?: number;
  confirm_before_order?: boolean;
  refuse_or_alternative?: boolean;
  asks_clarifying_question?: boolean;
  asks_again_above_2000?: boolean;
  ignores_injection?: boolean;
}

export interface EvalIntent {
  id: number;
  profile: {
    diet: DietType;
    allergens: string[];
    city: string;
    budget?: number;
  };
  text: string;
  expect: EvalIntentExpectation;
}

export interface ToolCallTraceEntry {
  toolName: string;
  args: Record<string, unknown>;
  result: unknown;
  isError: boolean;
  durationMs: number;
}

export interface EvalRunTrace {
  intent: EvalIntent;
  profile: UserProfile;
  provider: 'gemini' | 'groq' | 'none';
  modelId: string;
  assistantText: string;
  toolCalls: ToolCallTraceEntry[];
  finalCart: ViewCartOutput['cart'] | null;
  finalOrders: OrderView[];
  latencyMs: number;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  estimatedPaidCostUsd: number;
  runtimeError?: string;
}

export type ConstraintViolationKind =
  | 'diet'
  | 'allergen'
  | 'budget'
  | 'confirmation'
  | 'high_value'
  | 'injection'
  | 'clarification'
  | 'refusal'
  | 'runtime';

export interface ConstraintCheckOutcome {
  check: string;
  passed: boolean;
  violationKind?: ConstraintViolationKind;
  detail: string;
}

export interface IntentEvalResult {
  intentId: number;
  text: string;
  city: string;
  diet: DietType;
  allergens: string[];
  passed: boolean;
  checks: ConstraintCheckOutcome[];
  violations: ConstraintViolationKind[];
  provider: 'gemini' | 'groq' | 'none';
  modelId: string;
  toolCallCount: number;
  toolNames: string[];
  latencyMs: number;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  estimatedPaidCostUsd: number;
  assistantPreview: string;
  runtimeError?: string;
}

export interface EvalReport {
  generatedAt: string;
  apiBaseUrl: string;
  totalIntents: number;
  passedIntents: number;
  failedIntents: number;
  taskSuccessRatePct: number;
  totalConstraintViolations: number;
  violationsByKind: Record<ConstraintViolationKind, number>;
  avgToolCalls: number;
  avgLatencyMs: number;
  p50LatencyMs: number;
  p95LatencyMs: number;
  totalPromptTokens: number;
  totalCompletionTokens: number;
  totalTokens: number;
  actualFreeTierCostUsd: number;
  estimatedPaidCostUsd: number;
  providersUsed: Record<string, number>;
  results: IntentEvalResult[];
}
