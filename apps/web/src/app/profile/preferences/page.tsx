'use client';

import { DIET_TYPES, KNOWN_ALLERGENS, type DietType } from '@twiggy/shared';
import { CheckCircle2, Plus, Save, ShieldCheck, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Breadcrumbs, ProtectedRoute, SmartBackButton } from '@/components/NavigationChrome';
import { useApp } from '@/context/AppContext';
import { patchProfile } from '@/lib/api-client';

function DietaryPreferencesContent() {
  const { token, profile, setProfile, refreshCartAndOrders, handleApiError } = useApp();

  const [diet, setDiet] = useState<DietType>(profile?.diet ?? 'veg');
  const [budget, setBudget] = useState<number>(profile?.budget ?? 500);
  const [allergens, setAllergens] = useState<string[]>(profile?.allergens ?? []);
  const [customAllergen, setCustomAllergen] = useState('');
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!profile) return;
    setDiet(profile.diet);
    setBudget(profile.budget);
    setAllergens(profile.allergens);
  }, [profile]);

  if (!profile || !token) return null;

  function toggleAllergen(item: string) {
    setAllergens((prev) =>
      prev.includes(item) ? prev.filter((a) => a !== item) : [...prev, item],
    );
    setSavedNotice(false);
  }

  function addCustomAllergen() {
    const cleaned = customAllergen.trim().toLowerCase().replace(/\s+/g, '_');
    if (!cleaned) return;
    setAllergens((prev) => (prev.includes(cleaned) ? prev : [...prev, cleaned]));
    setCustomAllergen('');
    setSavedNotice(false);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!token) return;
    setSaving(true);
    setError(null);
    setSavedNotice(false);
    try {
      const updated = await patchProfile(token, {
        diet,
        allergens,
        budget,
      });
      setProfile(updated);
      void refreshCartAndOrders(token);
      setSavedNotice(true);
    } catch (err) {
      setError(handleApiError(err, 'Failed to save dietary preferences.'));
    } finally {
      setSaving(false);
    }
  }

  const customAddedAllergens = allergens.filter(
    (a) => !(KNOWN_ALLERGENS as readonly string[]).includes(a),
  );

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-6 sm:py-8 pb-24 md:pb-16 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SmartBackButton label="Back to Profile" fallbackHref="/profile" preferHistory={false} />
        <Breadcrumbs
          items={[
            { label: 'Home', href: '/' },
            { label: 'Profile', href: '/profile' },
            { label: 'Dietary Preferences & Allergens' },
          ]}
        />
      </div>

      <div className="space-y-1">
        <h1 className="font-display text-3xl font-bold tracking-tight text-[#252525]">
          Dietary Preferences &amp; Allergens
        </h1>
        <p className="text-sm text-[#6B6560]">
          Enforced in backend code across discovery, restaurant menus, carts, and Genie MCP tools.
        </p>
      </div>

      <form
        onSubmit={handleSave}
        className="bg-white rounded-2xl border border-[#E9E2DA] p-6 sm:p-8 space-y-6 shadow-[0_6px_24px_rgba(37,37,37,0.04)]"
      >
        <div className="flex items-center gap-2 rounded-xl bg-[#F1FAF6] border border-[#26845B]/20 px-4 py-3 text-xs text-[#26845B] font-medium">
          <ShieldCheck className="w-4 h-4 shrink-0" />
          Dishes violating your diet or selected allergens are automatically filtered out and
          blocked from being added to your cart.
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="pref-diet" className="block text-xs font-semibold text-[#252525] mb-1.5">
              Dietary preference
            </label>
            <select
              id="pref-diet"
              value={diet}
              onChange={(e) => {
                setDiet(e.target.value as DietType);
                setSavedNotice(false);
              }}
              className="w-full rounded-xl border border-[#E9E2DA] bg-white px-3.5 py-2.5 text-sm text-[#252525] focus:outline-none focus:border-[#F36B43]"
            >
              {DIET_TYPES.map((d) => (
                <option key={d} value={d}>
                  {d.toUpperCase()}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="pref-budget" className="block text-xs font-semibold text-[#252525] mb-1.5">
              Default meal budget (₹)
            </label>
            <input
              id="pref-budget"
              type="number"
              min={100}
              max={20000}
              step={50}
              value={budget}
              onChange={(e) => {
                setBudget(Number(e.target.value) || 500);
                setSavedNotice(false);
              }}
              className="w-full rounded-xl border border-[#E9E2DA] px-3.5 py-2.5 text-sm text-[#252525] focus:outline-none focus:border-[#F36B43]"
            />
          </div>
        </div>

        <div className="space-y-3">
          <label className="block text-xs font-semibold text-[#252525]">
            Allergens to check &amp; restrict
          </label>
          <div className="flex flex-wrap gap-2">
            {KNOWN_ALLERGENS.map((item) => {
              const active = allergens.includes(item);
              return (
                <button
                  key={item}
                  type="button"
                  onClick={() => toggleAllergen(item)}
                  aria-pressed={active}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                    active
                      ? 'bg-[#FFF0EB] border-[#F36B43] text-[#C84A24]'
                      : 'bg-[#FFF8F1] border-[#E9E2DA] text-[#55514D] hover:border-[#F36B43]'
                  }`}
                >
                  {item.replace('_', ' ')}
                </button>
              );
            })}

            {customAddedAllergens.map((item) => (
              <span
                key={item}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-semibold bg-[#FFF0EB] border border-[#F36B43] text-[#C84A24]"
              >
                {item.replace('_', ' ')}
                <button
                  type="button"
                  onClick={() => toggleAllergen(item)}
                  aria-label={`Remove ${item}`}
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}
          </div>

          <div className="flex gap-2">
            <input
              type="text"
              value={customAllergen}
              onChange={(e) => setCustomAllergen(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  addCustomAllergen();
                }
              }}
              placeholder="Add custom allergen (e.g. sesame, mustard)"
              className="flex-1 rounded-xl border border-[#E9E2DA] px-3.5 py-2 text-xs text-[#252525] focus:outline-none focus:border-[#F36B43]"
            />
            <button
              type="button"
              onClick={addCustomAllergen}
              disabled={!customAllergen.trim()}
              className="inline-flex items-center gap-1 rounded-xl bg-[#FFF8F1] hover:bg-[#FFF0EB] disabled:opacity-45 border border-[#E9E2DA] px-3.5 py-2 text-xs font-semibold text-[#252525]"
            >
              <Plus className="w-3.5 h-3.5 text-[#F36B43]" /> Add
            </button>
          </div>
        </div>

        {error && (
          <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-700 font-medium">
            {error}
          </div>
        )}

        {savedNotice && (
          <div className="flex items-center gap-2 rounded-xl bg-[#F1FAF6] border border-[#26845B]/25 px-3.5 py-2.5 text-xs text-[#26845B] font-semibold">
            <CheckCircle2 className="w-4 h-4" />
            Preferences saved! Discovery, menus, and Genie guardrails are now updated.
          </div>
        )}

        <button
          type="submit"
          disabled={saving}
          className="rounded-xl bg-[#F36B43] hover:bg-[#E25B34] disabled:opacity-60 text-white font-semibold px-6 py-2.5 text-sm shadow-sm shadow-[#F36B43]/25 inline-flex items-center gap-2 transition-colors"
        >
          <Save className="w-4 h-4" />
          {saving ? 'Saving...' : 'Save Dietary Preferences'}
        </button>
      </form>
    </div>
  );
}

export default function DietaryPreferencesPage() {
  return (
    <ProtectedRoute>
      <DietaryPreferencesContent />
    </ProtectedRoute>
  );
}
