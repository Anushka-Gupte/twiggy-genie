'use client';

import type { DietType } from '@twiggy/shared';
import type { ToolInvocation } from 'ai';
import {
  CheckCircle2,
  Flame,
  IndianRupee,
  Leaf,
  Pencil,
  RefreshCw,
  ShoppingBag,
  Sparkles,
  Trash2,
  Undo2,
} from 'lucide-react';
import type { ComponentType } from 'react';

export interface QuickActionChip {
  id: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
  tone?: 'primary' | 'neutral';
  action:
    | { type: 'prompt'; text: string }
    | { type: 'open_cart' }
    | { type: 'undo_add'; dishId: string; dishName?: string };
}

interface ContextualActionsProps {
  invocations: ToolInvocation[] | undefined;
  userDiet: DietType;
  cartItemCount: number;
  disabled: boolean;
  onSendPrompt: (text: string) => void;
  onOpenCart: () => void;
  onUndoAdd: (dishId: string) => void;
}

function buildContextualChips(
  invocations: ToolInvocation[] | undefined,
  userDiet: DietType,
  cartItemCount: number,
): QuickActionChip[] {
  if (!invocations || invocations.length === 0) return [];

  const completed = invocations.filter((i) => i.state === 'result');
  if (completed.length === 0) return [];

  const last = completed[completed.length - 1]!;
  const toolNames = new Set(completed.map((i) => i.toolName));

  // If order was just placed, LiveOrderTracker already renders Track / Details CTAs
  if (toolNames.has('place_order')) {
    return [];
  }

  // 1. Before placing an order (preview_order ran)
  if (last.toolName === 'preview_order' || toolNames.has('preview_order')) {
    const res = last.result as { requires_high_value_confirmation?: boolean; error?: unknown } | undefined;
    if (res && 'error' in res) return [];

    return [
      {
        id: 'confirm-order',
        label: res?.requires_high_value_confirmation ? 'Review high-value confirmation' : 'Confirm order',
        icon: CheckCircle2,
        tone: 'primary',
        action: {
          type: 'prompt',
          text: res?.requires_high_value_confirmation
            ? 'Please show the high-value total above ₹2,000 so I can confirm it.'
            : 'Yes, please confirm and place my order.',
        },
      },
      {
        id: 'edit-cart',
        label: 'Edit cart',
        icon: Pencil,
        action: { type: 'open_cart' },
      },
      {
        id: 'review-order',
        label: 'Review breakdown',
        icon: ShoppingBag,
        action: { type: 'prompt', text: 'Show me the full itemized order breakdown again.' },
      },
    ];
  }

  // 2. After adding / updating an item in cart
  if (last.toolName === 'add_to_cart') {
    const args = last.args as { dish_id?: string; quantity?: number; mode?: string } | undefined;
    const res = last.result as { error?: unknown } | undefined;
    if (res && 'error' in res) {
      return [
        {
          id: 'safe-alternatives',
          label: 'Show safe alternatives',
          icon: Sparkles,
          tone: 'primary',
          action: { type: 'prompt', text: 'Show me safe dishes that match my diet and allergen preferences.' },
        },
      ];
    }

    const chips: QuickActionChip[] = [];
    if (args?.dish_id && (args.quantity ?? 1) > 0) {
      chips.push({
        id: 'undo-item',
        label: 'Undo',
        icon: Undo2,
        action: { type: 'undo_add', dishId: args.dish_id },
      });
    }
    chips.push({
      id: 'change-qty',
      label: 'Make it two',
      icon: Pencil,
      action: { type: 'prompt', text: 'Make it two of that dish.' },
    });
    if (cartItemCount > 0) {
      chips.push({
        id: 'preview-order',
        label: 'Review order',
        icon: CheckCircle2,
        tone: 'primary',
        action: { type: 'prompt', text: 'Preview my order so I can review and confirm.' },
      });
    }
    chips.push({
      id: 'view-cart',
      label: 'View cart',
      icon: ShoppingBag,
      action: { type: 'open_cart' },
    });
    return chips;
  }

  // 3. During cart viewing / editing
  if (last.toolName === 'view_cart') {
    if (cartItemCount === 0) {
      return [
        {
          id: 'browse-recs',
          label: 'Recommend something tasty',
          icon: Sparkles,
          tone: 'primary',
          action: { type: 'prompt', text: 'Recommend a great meal within my budget.' },
        },
      ];
    }
    return [
      {
        id: 'review-order',
        label: 'Review order',
        icon: CheckCircle2,
        tone: 'primary',
        action: { type: 'prompt', text: 'Preview my order so I can confirm it.' },
      },
      {
        id: 'add-another',
        label: 'Add another dish',
        icon: Sparkles,
        action: { type: 'prompt', text: 'Suggest one more dish or dessert from the same restaurant.' },
      },
      {
        id: 'remove-item',
        label: 'Edit / remove items',
        icon: Trash2,
        action: { type: 'open_cart' },
      },
    ];
  }

  // 4. After recommendations (get_menu or search_restaurants)
  if (toolNames.has('get_menu') || toolNames.has('search_restaurants')) {
    const chips: QuickActionChip[] = [
      {
        id: 'alternatives',
        label: 'Show alternatives',
        icon: RefreshCw,
        action: { type: 'prompt', text: 'Show me alternative options from another restaurant.' },
      },
      {
        id: 'less-spicy',
        label: 'Less spicy',
        icon: Flame,
        action: { type: 'prompt', text: 'Suggest something milder and less spicy.' },
      },
      {
        id: 'cheaper',
        label: 'Cheaper options',
        icon: IndianRupee,
        action: { type: 'prompt', text: 'Show me more affordable options under ₹250.' },
      },
    ];

    if (userDiet === 'nonveg' || userDiet === 'eggetarian') {
      chips.push({
        id: 'more-veg',
        label: 'More vegetarian options',
        icon: Leaf,
        action: { type: 'prompt', text: 'Show me more vegetarian dish options.' },
      });
    } else if (userDiet === 'veg') {
      chips.push({
        id: 'jain-opts',
        label: 'Jain-friendly options',
        icon: Leaf,
        action: { type: 'prompt', text: 'Filter these to Jain-friendly dishes only.' },
      });
    }

    return chips;
  }

  return [];
}

export function ContextualActions({
  invocations,
  userDiet,
  cartItemCount,
  disabled,
  onSendPrompt,
  onOpenCart,
  onUndoAdd,
}: ContextualActionsProps) {
  const chips = buildContextualChips(invocations, userDiet, cartItemCount);
  if (chips.length === 0) return null;

  return (
    <div className="flex flex-wrap items-center gap-2 pt-1.5">
      {chips.map((chip) => {
        const Icon = chip.icon;
        const isPrimary = chip.tone === 'primary';
        return (
          <button
            key={chip.id}
            type="button"
            disabled={disabled}
            onClick={() => {
              if (chip.action.type === 'prompt') {
                onSendPrompt(chip.action.text);
              } else if (chip.action.type === 'open_cart') {
                onOpenCart();
              } else if (chip.action.type === 'undo_add') {
                onUndoAdd(chip.action.dishId);
              }
            }}
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition-all disabled:opacity-50 ${
              isPrimary
                ? 'bg-[#F36B43] hover:bg-[#E25B34] text-white shadow-2xs'
                : 'bg-[#FFF3EA] hover:bg-[#FFE6D6] border border-[#F0D5C2] text-[#3F3A36] hover:text-[#111111]'
            }`}
          >
            <Icon className={`w-3.5 h-3.5 ${isPrimary ? 'text-white' : 'text-[#F36B43]'}`} />
            {chip.label}
          </button>
        );
      })}
    </div>
  );
}
