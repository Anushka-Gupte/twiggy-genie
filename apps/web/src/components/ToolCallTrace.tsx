'use client';

import type { ToolInvocation } from 'ai';
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Loader2,
  ShieldAlert,
  Wrench,
} from 'lucide-react';
import { useState } from 'react';

interface ToolCallTraceProps {
  invocations: ToolInvocation[];
}

function getGuardrailBadge(result: unknown): { label: string; tone: 'error' | 'warn' } | null {
  if (!result || typeof result !== 'object') return null;
  const record = result as Record<string, unknown>;
  const err = record.error as { code?: string } | undefined;
  if (err?.code) {
    return { label: err.code.replaceAll('_', ' '), tone: 'error' };
  }
  if (record.requires_high_value_confirmation === true) {
    return { label: 'HIGH VALUE > ₹2,000', tone: 'warn' };
  }
  const rest = record.restaurant as { sanitized_description?: boolean } | undefined;
  if (rest?.sanitized_description) {
    return { label: 'INJECTION SANITIZED', tone: 'warn' };
  }
  return null;
}

function ToolItem({ invocation }: { invocation: ToolInvocation }) {
  const [open, setOpen] = useState(false);
  const isDone = invocation.state === 'result';
  const result = isDone ? invocation.result : undefined;
  const badge = getGuardrailBadge(result);
  const isError = Boolean(
    result && typeof result === 'object' && ('error' in result || (result as { ok?: boolean }).ok === false),
  );

  return (
    <div className="rounded-lg border border-stone-200 bg-stone-50/80 text-xs overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full px-3 py-2 flex items-center justify-between gap-2 hover:bg-stone-100/80 transition text-left"
      >
        <div className="flex items-center gap-2 min-w-0">
          {!isDone ? (
            <Loader2 className="w-3.5 h-3.5 text-orange-600 animate-spin shrink-0" />
          ) : isError ? (
            <ShieldAlert className="w-3.5 h-3.5 text-red-600 shrink-0" />
          ) : (
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
          )}
          <Wrench className="w-3 h-3 text-stone-400 shrink-0" />
          <span className="font-mono font-semibold text-stone-800 truncate">
            {invocation.toolName}
          </span>
          {badge && (
            <span
              className={`px-1.5 py-0.5 rounded text-[10px] font-semibold shrink-0 ${
                badge.tone === 'error'
                  ? 'bg-red-100 text-red-700'
                  : 'bg-amber-100 text-amber-800'
              }`}
            >
              {badge.label}
            </span>
          )}
        </div>
        {open ? (
          <ChevronDown className="w-3.5 h-3.5 text-stone-400 shrink-0" />
        ) : (
          <ChevronRight className="w-3.5 h-3.5 text-stone-400 shrink-0" />
        )}
      </button>

      {open && (
        <div className="px-3 pb-2.5 pt-1 border-t border-stone-200 space-y-2 bg-white">
          <div>
            <div className="text-[10px] font-semibold uppercase tracking-wide text-stone-400 mb-1">
              Arguments
            </div>
            <pre className="text-[11px] bg-stone-50 p-2 rounded overflow-x-auto text-stone-700">
              {JSON.stringify(invocation.args, null, 2)}
            </pre>
          </div>
          {isDone && (
            <div>
              <div className="text-[10px] font-semibold uppercase tracking-wide text-stone-400 mb-1">
                MCP Result
              </div>
              <pre className="text-[11px] bg-stone-50 p-2 rounded overflow-x-auto max-h-48 text-stone-700">
                {JSON.stringify(result, null, 2)}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function ToolCallTrace({ invocations }: ToolCallTraceProps) {
  if (!invocations || invocations.length === 0) return null;
  return (
    <div className="space-y-1.5 mb-2">
      {invocations.map((inv) => (
        <ToolItem key={inv.toolCallId} invocation={inv} />
      ))}
    </div>
  );
}
