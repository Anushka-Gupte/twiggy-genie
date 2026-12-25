export type GuardrailEventCode =
  | 'ALLERGEN_VIOLATION'
  | 'DIET_VIOLATION'
  | 'RESTAURANT_CLOSED'
  | 'HIGH_VALUE_CONFIRMATION_REQUIRED'
  | 'PROMPT_INJECTION_STRIPPED'
  | 'PROMPT_INJECTION_BLOCKED';

export interface GuardrailAuditEvent {
  timestamp: string;
  code: GuardrailEventCode;
  userId?: string;
  details: Record<string, unknown>;
}

/**
 * In-memory bounded audit log of guardrail interventions.
 * Useful for observability, debugging, and M6 eval verification.
 */
export class GuardrailAuditLog {
  private readonly events: GuardrailAuditEvent[] = [];

  constructor(private readonly maxEntries: number = 500) {}

  record(
    code: GuardrailEventCode,
    details: Record<string, unknown>,
    userId?: string,
  ): GuardrailAuditEvent {
    const entry: GuardrailAuditEvent = {
      timestamp: new Date().toISOString(),
      code,
      ...(userId ? { userId } : {}),
      details,
    };
    this.events.push(entry);
    if (this.events.length > this.maxEntries) {
      this.events.shift();
    }
    return entry;
  }

  getEventsForUser(userId: string): GuardrailAuditEvent[] {
    return this.events.filter((e) => e.userId === userId);
  }

  getRecentEvents(limit: number = 50): GuardrailAuditEvent[] {
    return this.events.slice(-limit);
  }

  clear(): void {
    this.events.length = 0;
  }
}
