'use client';

import type { DietType, GuardrailConflictExplainer as ConflictExplainer } from '@twiggy/shared';
import {
  ArrowRight,
  Clock,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Star,
  Store,
} from 'lucide-react';
import Link from 'next/link';
import { SafeFoodImage } from '@/components/SafeFoodImage';
import { getDishDetailsHref } from '@/lib/dish-grouping';
import { getDishImage, getRestaurantImage } from '@/lib/food-images';

interface GuardrailConflictExplainerProps {
  explainer: ConflictExplainer;
  appliedDiet: DietType;
  excludedAllergens: readonly string[];
  searchTerm?: string;
  contextLabel?: string;
  onResetFilters?: () => void;
}

export function GuardrailConflictExplainerCard({
  explainer,
  appliedDiet,
  excludedAllergens,
  searchTerm,
  contextLabel,
  onResetFilters,
}: GuardrailConflictExplainerProps) {
  const safeDishes = explainer.suggested_dishes ?? [];
  const safeRestaurants = explainer.suggested_restaurants ?? [];

  const geniePrompt = searchTerm?.trim()
    ? `I searched for "${searchTerm.trim()}"${contextLabel ? ` at ${contextLabel}` : ''}, but items were filtered by my safety preferences. Suggest the closest delicious safe alternatives for me.`
    : `Suggest delicious safe meals${contextLabel ? ` at ${contextLabel}` : ''} matching my dietary preferences and allergen guardrails.`;

  return (
    <div className="rounded-2xl bg-white border border-[#E9E2DA] overflow-hidden shadow-[0_6px_24px_rgba(37,37,37,0.04)]">
      {/* Reassuring Guardrail Explanation Header */}
      <div className="bg-[#F2FAF6] border-b border-[#D5ECE1] px-5 sm:px-6 py-5 space-y-3">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#26845B] text-white flex items-center justify-center shrink-0 mt-0.5">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div className="space-y-1 flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#26845B]">
                Protected by your safety guardrails
              </span>
            </div>
            <h3 className="font-display font-bold text-lg sm:text-xl text-[#111111]">
              {explainer.summary}
            </h3>
            <p className="text-xs sm:text-sm text-[#4B5563] leading-relaxed">
              {searchTerm?.trim() ? (
                <>
                  Matches for <strong className="text-[#111111]">&ldquo;{searchTerm.trim()}&rdquo;</strong>{' '}
                  were automatically hidden so nothing conflicts with your{' '}
                  <strong className="text-[#111111]">{appliedDiet.toUpperCase()}</strong> profile
                  {excludedAllergens.length > 0
                    ? ` or blocked allergens (${excludedAllergens.map((a) => a.replace(/_/g, ' ')).join(', ')})`
                    : ''}
                  .
                </>
              ) : (
                <>
                  Items matching these filters were hidden so nothing conflicts with your{' '}
                  <strong className="text-[#111111]">{appliedDiet.toUpperCase()}</strong> profile
                  {excludedAllergens.length > 0
                    ? ` or blocked allergens (${excludedAllergens.map((a) => a.replace(/_/g, ' ')).join(', ')})`
                    : ''}
                  .
                </>
              )}
            </p>
          </div>
        </div>

        {/* Exact Breakdown Pills */}
        <div className="flex flex-wrap items-center gap-2 pt-0.5">
          {explainer.filtered_by_diet_count > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full bg-white border border-[#CDE6D9] px-3 py-1 text-[11px] font-semibold text-[#1E6C4A]">
              Diet ({appliedDiet.toUpperCase()}): {explainer.filtered_by_diet_count} hidden
            </span>
          )}
          {explainer.filtered_by_allergen_count > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full bg-white border border-[#CDE6D9] px-3 py-1 text-[11px] font-semibold text-[#1E6C4A]">
              Allergens (
              {explainer.matched_allergens.length > 0
                ? explainer.matched_allergens.map((a) => a.replace(/_/g, ' ')).join(', ')
                : 'blocked'}
              ): {explainer.filtered_by_allergen_count} hidden
            </span>
          )}
        </div>
      </div>

      {/* Safe Alternatives Body */}
      <div className="p-5 sm:p-6 space-y-5">
        {safeDishes.length > 0 && (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h4 className="font-display font-bold text-sm text-[#111111]">
                Safe dishes you can order instead
              </h4>
              <span className="text-[11px] font-medium text-[#26845B]">
                Checked for your profile
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {safeDishes.map((dish) => (
                <Link
                  key={dish.id}
                  href={getDishDetailsHref(dish.restaurant_id, dish.name)}
                  className="group rounded-xl border border-[#EFE2D5] hover:border-[#F36B43] bg-[#FFF8F1]/60 hover:bg-white p-3 flex items-center gap-3 transition-all"
                >
                  <SafeFoodImage
                    src={getDishImage(dish.id, dish.name)}
                    alt={dish.name}
                    cuisine={dish.cuisine}
                    className="w-14 h-14 rounded-lg object-cover shrink-0 bg-[#F7F1E9]"
                  />
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <p className="text-xs font-bold text-[#111111] group-hover:text-[#F36B43] truncate transition-colors">
                      {dish.name}
                    </p>
                    <p className="text-[11px] text-[#6B6560] truncate">{dish.restaurant_name}</p>
                    <div className="flex items-center gap-2 text-[11px] text-[#57534E]">
                      <span className="font-bold text-[#111111]">₹{dish.price}</span>
                      <span>·</span>
                      <span className="inline-flex items-center gap-0.5">
                        <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                        {dish.rating.toFixed(1)}
                      </span>
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        )}

        {safeRestaurants.length > 0 && (
          <div className="space-y-3">
            <h4 className="font-display font-bold text-sm text-[#111111]">
              Kitchens with safe options nearby
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {safeRestaurants.map((rest) => (
                <Link
                  key={rest.id}
                  href={`/restaurants/${encodeURIComponent(rest.id)}/menu`}
                  className="group rounded-xl border border-[#EFE2D5] hover:border-[#F36B43] bg-[#FFF8F1]/60 hover:bg-white p-3 flex items-center gap-3 transition-all"
                >
                  <SafeFoodImage
                    src={getRestaurantImage(rest.id, rest.cuisine)}
                    alt={rest.name}
                    cuisine={rest.cuisine}
                    className="w-12 h-12 rounded-lg object-cover shrink-0 bg-[#F7F1E9]"
                  />
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <p className="text-xs font-bold text-[#111111] group-hover:text-[#F36B43] truncate transition-colors">
                      {rest.name}
                    </p>
                    <p className="text-[11px] text-[#6B6560] truncate">
                      {rest.cuisine} · {rest.matching_safe_dish_count} safe dishes
                    </p>
                    <div className="flex items-center gap-2 text-[11px] text-[#57534E]">
                      <span className="inline-flex items-center gap-0.5 font-semibold text-[#111111]">
                        <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                        {rest.rating.toFixed(1)}
                      </span>
                      <span>·</span>
                      <span className="inline-flex items-center gap-0.5">
                        <Clock className="w-3 h-3 text-[#F36B43]" />
                        {rest.estimated_delivery_minutes}m
                      </span>
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        )}

        {/* Action Row */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#F3ECE4]">
          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              href={`/genie?q=${encodeURIComponent(geniePrompt)}`}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#F36B43] hover:bg-[#E25B34] text-white px-4 py-2 text-xs font-semibold shadow-xs transition-colors"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Ask Genie for safe alternatives
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>

            {onResetFilters && (
              <button
                type="button"
                onClick={onResetFilters}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#E9E2DA] hover:border-[#252525] bg-white px-4 py-2 text-xs font-semibold text-[#252525] transition-colors"
              >
                Clear search filters
              </button>
            )}

            {safeDishes.length === 0 && safeRestaurants.length === 0 && (
              <Link
                href="/explore"
                className="inline-flex items-center gap-1.5 rounded-full border border-[#E9E2DA] hover:border-[#F36B43] bg-white px-4 py-2 text-xs font-semibold text-[#252525] transition-colors"
              >
                <Store className="w-3.5 h-3.5 text-[#F36B43]" />
                Browse other kitchens
              </Link>
            )}
          </div>

          <Link
            href="/profile/preferences"
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#6B6560] hover:text-[#F36B43] transition-colors"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            Review diet &amp; allergens
          </Link>
        </div>
      </div>
    </div>
  );
}
