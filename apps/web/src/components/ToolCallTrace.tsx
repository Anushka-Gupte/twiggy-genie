'use client';

import type { ToolInvocation } from 'ai';
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Loader2,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Wrench,
} from 'lucide-react';
import { useState } from 'react';

interface ToolCallTraceProps {
  invocations: ToolInvocation[];
}

interface ActivityGroup {
  key: string;
  toolName: string;
  runningLabel: string;
  doneLabel: string;
  errorLabel: string;
  status: 'running' | 'done' | 'error';
  count: number;
  detailHint?: string;
  badge: { label: string; tone: 'error' | 'warn' } | null;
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
    return { label: 'DESCRIPTION SANITIZED', tone: 'warn' };
  }
  return null;
}

function isToolError(inv: ToolInvocation): boolean {
  if (inv.state !== 'result') return false;
  const res = inv.result;
  return Boolean(
    res &&
      typeof res === 'object' &&
      ('error' in res || (res as { ok?: boolean }).ok === false),
  );
}

function describeToolGroup(
  toolName: string,
  items: ToolInvocation[],
): Pick<ActivityGroup, 'runningLabel' | 'doneLabel' | 'errorLabel' | 'detailHint'> {
  const count = items.length;
  const results = items
    .filter((i) => i.state === 'result')
    .map((i) => i.result as Record<string, unknown> | undefined);

  switch (toolName) {
    case 'search_restaurants': {
      const firstArgs = items[0]?.args as { cuisine?: string; city?: string } | undefined;
      const totalFound = results.reduce((sum, r) => {
        const list = r?.restaurants;
        return sum + (Array.isArray(list) ? list.length : 0);
      }, 0);
      const hintParts: string[] = [];
      if (firstArgs?.cuisine) hintParts.push(firstArgs.cuisine);
      if (firstArgs?.city) hintParts.push(firstArgs.city);
      return {
        runningLabel: 'Finding nearby restaurants',
        doneLabel:
          totalFound > 0
            ? `Found nearby restaurants`
            : 'Searched nearby restaurants',
        errorLabel: 'Could not search nearby restaurants',
        detailHint: hintParts.length > 0 ? hintParts.join(' · ') : count > 1 ? `${count} searches` : undefined,
      };
    }

    case 'get_menu': {
      const restNames = Array.from(
        new Set(
          results
            .map((r) => (r?.restaurant as { name?: string } | undefined)?.name)
            .filter((n): n is string => Boolean(n)),
        ),
      );
      return {
        runningLabel: count > 1 ? `Exploring ${count} restaurant menus` : 'Exploring restaurant menu',
        doneLabel:
          restNames.length > 1
            ? `Explored ${restNames.length} restaurant menus`
            : restNames.length === 1
              ? `Explored ${restNames[0]} menu`
              : count > 1
                ? `Explored ${count} restaurant menus`
                : 'Explored restaurant menu',
        errorLabel: 'Could not load restaurant menu',
        detailHint:
          restNames.length > 1
            ? restNames.slice(0, 2).join(', ') + (restNames.length > 2 ? ` +${restNames.length - 2}` : '')
            : undefined,
      };
    }

    case 'add_to_cart': {
      const lastRes = results[results.length - 1];
      const cart = lastRes?.cart as { item_count?: number; total?: number } | undefined;
      return {
        runningLabel: 'Updating your cart',
        doneLabel:
          cart && typeof cart.item_count === 'number'
            ? `Updated cart (${cart.item_count} ${cart.item_count === 1 ? 'item' : 'items'})`
            : 'Updated your cart',
        errorLabel: 'Cart update blocked by safety rules',
      };
    }

    case 'view_cart':
      return {
        runningLabel: 'Reviewing your cart',
        doneLabel: 'Reviewed your cart',
        errorLabel: 'Could not load your cart',
      };

    case 'preview_order':
      return {
        runningLabel: 'Preparing order summary',
        doneLabel: 'Order summary ready for confirmation',
        errorLabel: 'Could not prepare order summary',
      };

    case 'place_order':
      return {
        runningLabel: 'Placing your order',
        doneLabel: 'Order confirmed & placed',
        errorLabel: 'Could not place order',
      };

    case 'track_order':
      return {
        runningLabel: 'Checking live delivery status',
        doneLabel: 'Fetched live order status',
        errorLabel: 'Could not check order status',
      };

    case 'cancel_order':
      return {
        runningLabel: 'Cancelling order',
        doneLabel: 'Order cancelled',
        errorLabel: 'Could not cancel order',
      };

    default:
      return {
        runningLabel: 'Preparing recommendations',
        doneLabel: 'Prepared recommendations',
        errorLabel: 'Step encountered an issue',
      };
  }
}

function buildActivityGroups(invocations: ToolInvocation[]): {
  groups: ActivityGroup[];
  checkedDietaryPrefs: boolean;
  dietSummary: string | null;
} {
  const byTool = new Map<string, ToolInvocation[]>();
  const order: string[] = [];

  for (const inv of invocations) {
    if (!byTool.has(inv.toolName)) {
      byTool.set(inv.toolName, []);
      order.push(inv.toolName);
    }
    byTool.get(inv.toolName)!.push(inv);
  }

  let checkedDietaryPrefs = false;
  let appliedDiet: string | null = null;
  const excludedAllergens = new Set<string>();

  for (const inv of invocations) {
    if (inv.state !== 'result' || !inv.result || typeof inv.result !== 'object') continue;
    const rec = inv.result as Record<string, unknown>;
    if (typeof rec.applied_diet === 'string') {
      checkedDietaryPrefs = true;
      appliedDiet = rec.applied_diet.toUpperCase();
    }
    if (Array.isArray(rec.excluded_allergens)) {
      for (const a of rec.excluded_allergens) {
        if (typeof a === 'string' && a) excludedAllergens.add(a.replace(/_/g, ' '));
      }
    }
  }

  const groups: ActivityGroup[] = order.map((toolName) => {
    const items = byTool.get(toolName)!;
    const anyRunning = items.some((i) => i.state !== 'result');
    const anyError = items.some(isToolError);
    const status: ActivityGroup['status'] = anyRunning ? 'running' : anyError ? 'error' : 'done';
    const labels = describeToolGroup(toolName, items);
    let badge: ActivityGroup['badge'] = null;
    for (const item of items) {
      if (item.state === 'result') {
        const b = getGuardrailBadge(item.result);
        if (b) badge = b;
      }
    }

    return {
      key: `${toolName}-${items[0]!.toolCallId}`,
      toolName,
      ...labels,
      status,
      count: items.length,
      badge,
      invocations: items,
    };
  });

  const dietParts: string[] = [];
  if (appliedDiet) dietParts.push(appliedDiet);
  if (excludedAllergens.size > 0) dietParts.push(`no ${Array.from(excludedAllergens).join(', ')}`);

  return {
    groups,
    checkedDietaryPrefs,
    dietSummary: dietParts.length > 0 ? dietParts.join(' · ') : null,
  };
}

export function ToolCallTrace({ invocations }: ToolCallTraceProps) {
  const [expanded, setExpanded] = useState(false);
  const [showRawLogs, setShowRawLogs] = useState(false);

  if (!invocations || invocations.length === 0) return null;

  const { groups, checkedDietaryPrefs, dietSummary } = buildActivityGroups(invocations);
  const runningGroup = groups.find((g) => g.status === 'running');
  const errorGroup = groups.find((g) => g.status === 'error');
  const isRunning = Boolean(runningGroup);
  const hasError = Boolean(errorGroup);

  // Build concise single-line summary for the collapsed bar
  const summaryLabel = runningGroup
    ? `${runningGroup.runningLabel}...`
    : errorGroup
      ? errorGroup.errorLabel
      : groups.length === 1
        ? groups[0]!.doneLabel
        : groups.some((g) => g.toolName === 'get_menu')
          ? 'Compared menus & checked preferences'
          : groups[groups.length - 1]!.doneLabel;

  return (
    <div className="rounded-2xl border border-[#EDE3D8] bg-[#FAF4EC]/90 text-xs overflow-hidden transition-colors">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
        className="w-full px-3.5 py-2 flex items-center justify-between gap-3 hover:bg-[#F5ECE1] transition-colors text-left"
      >
        <div className="flex items-center gap-2 min-w-0">
          {isRunning ? (
            <Loader2 className="w-3.5 h-3.5 text-[#F36B43] animate-spin shrink-0" />
          ) : hasError ? (
            <ShieldAlert className="w-3.5 h-3.5 text-red-600 shrink-0" />
          ) : (
            <Sparkles className="w-3.5 h-3.5 text-[#F36B43] shrink-0" />
          )}

          <span className="font-medium text-[#3F3A36] truncate">{summaryLabel}</span>

          {!isRunning && checkedDietaryPrefs && dietSummary && !hasError && (
            <span className="hidden sm:inline-flex items-center gap-1 text-[11px] font-medium text-[#26845B] shrink-0">
              <ShieldCheck className="w-3 h-3" />
              {dietSummary}
            </span>
          )}
        </div>

        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#858585] shrink-0">
          <span className="hidden sm:inline">View activity details</span>
          {expanded ? (
            <ChevronDown className="w-3.5 h-3.5" />
          ) : (
            <ChevronRight className="w-3.5 h-3.5" />
          )}
        </span>
      </button>

      {expanded && (
        <div className="px-3.5 pb-3 pt-2 border-t border-[#EDE3D8] bg-white/80 space-y-2.5">
          {/* Grouped human-readable activity steps */}
          <div className="space-y-1.5">
            {groups.map((group) => (
              <div key={group.key} className="flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  {group.status === 'running' ? (
                    <Loader2 className="w-3.5 h-3.5 text-[#F36B43] animate-spin shrink-0" />
                  ) : group.status === 'error' ? (
                    <ShieldAlert className="w-3.5 h-3.5 text-red-600 shrink-0" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#26845B] shrink-0" />
                  )}
                  <span className="text-[#252525] font-medium truncate">
                    {group.status === 'running'
                      ? group.runningLabel
                      : group.status === 'error'
                        ? group.errorLabel
                        : group.doneLabel}
                  </span>
                  {group.detailHint && (
                    <span className="text-[11px] text-[#858585] truncate">
                      · {group.detailHint}
                    </span>
                  )}
                </div>

                {group.badge && (
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-semibold shrink-0 ${
                      group.badge.tone === 'error'
                        ? 'bg-red-50 text-red-700 border border-red-200'
                        : 'bg-amber-50 text-amber-800 border border-amber-200'
                    }`}
                  >
                    {group.badge.label}
                  </span>
                )}
              </div>
            ))}

            {checkedDietaryPrefs && dietSummary && (
              <div className="flex items-center gap-2 text-xs text-[#26845B]">
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                <span className="font-medium">
                  Checked dietary &amp; allergen filters ({dietSummary})
                </span>
              </div>
            )}
          </div>

          {/* Collapsible technical MCP debug details (hidden by default) */}
          <div className="pt-1.5 border-t border-[#F3ECE4]">
            <button
              type="button"
              onClick={() => setShowRawLogs((v) => !v)}
              className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#858585] hover:text-[#252525] transition-colors"
            >
              <Wrench className="w-3 h-3" />
              {showRawLogs ? 'Hide technical MCP details' : `Technical MCP details (${invocations.length})`}
              {showRawLogs ? (
                <ChevronDown className="w-3 h-3" />
              ) : (
                <ChevronRight className="w-3 h-3" />
              )}
            </button>

            {showRawLogs && (
              <div className="mt-2 space-y-2">
                {invocations.map((inv) => {
                  const done = inv.state === 'result';
                  const err = isToolError(inv);
                  return (
                    <div
                      key={inv.toolCallId}
                      className="rounded-xl border border-[#EAE0D5] bg-[#FAF7F3] p-2.5 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-semibold text-[11px] text-[#252525]">
                          {inv.toolName}
                        </span>
                        <span
                          className={`text-[10px] font-semibold ${
                            !done ? 'text-[#F36B43]' : err ? 'text-red-600' : 'text-[#26845B]'
                          }`}
                        >
                          {!done ? 'running' : err ? 'blocked / error' : 'ok'}
                        </span>
                      </div>
                      <pre className="text-[10.5px] bg-white border border-[#EFE6DC] p-2 rounded-lg overflow-x-auto text-[#4A4642]">
                        {JSON.stringify(inv.args, null, 2)}
                      </pre>
                      {done && (
                        <pre className="text-[10.5px] bg-white border border-[#EFE6DC] p-2 rounded-lg overflow-x-auto max-h-40 text-[#4A4642]">
                          {JSON.stringify(inv.result, null, 2)}
                        </pre>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
