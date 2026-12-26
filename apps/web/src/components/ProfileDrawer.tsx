'use client';

import {
  CITIES,
  DIET_TYPES,
  KNOWN_ALLERGENS,
  type DietType,
  type UserProfile,
} from '@twiggy/shared';
import { Plus, Save, X } from 'lucide-react';
import { useState } from 'react';
import { patchProfile } from '@/lib/api-client';

interface ProfileDrawerProps {
  token: string;
  profile: UserProfile;
  onClose: () => void;
  onUpdated: (profile: UserProfile) => void;
}

export function ProfileDrawer({ token, profile, onClose, onUpdated }: ProfileDrawerProps) {
  const [name, setName] = useState(profile.name);
  const [city, setCity] = useState<string>(profile.city);
  const [address, setAddress] = useState(profile.address);
  const [diet, setDiet] = useState<DietType>(profile.diet);
  const [allergens, setAllergens] = useState<string[]>(profile.allergens);
  const [customAllergen, setCustomAllergen] = useState('');
  const [budget, setBudget] = useState<number>(profile.budget);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function toggleAllergen(item: string) {
    setAllergens((prev) =>
      prev.includes(item) ? prev.filter((a) => a !== item) : [...prev, item],
    );
  }

  function addCustomAllergen() {
    const cleaned = customAllergen.trim().toLowerCase().replace(/\s+/g, '_');
    if (!cleaned) return;
    setAllergens((prev) => (prev.includes(cleaned) ? prev : [...prev, cleaned]));
    setCustomAllergen('');
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const updated = await patchProfile(token, {
        name,
        city,
        address,
        diet,
        allergens,
        budget,
      });
      onUpdated(updated);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update profile.');
    } finally {
      setSaving(false);
    }
  }

  const customAddedAllergens = allergens.filter(
    (a) => !(KNOWN_ALLERGENS as readonly string[]).includes(a),
  );

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex justify-end">
      <div className="w-full max-w-md bg-white h-full shadow-2xl flex flex-col">
        <div className="flex items-center justify-between px-5 py-4 border-b border-stone-200">
          <div>
            <h2 className="text-base font-bold text-stone-900">Safety &amp; Delivery Profile</h2>
            <p className="text-xs text-stone-500">Enforced in backend code on every MCP tool call</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-stone-100 text-stone-500"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSave} className="flex-1 overflow-y-auto p-5 space-y-4">
          <div>
            <label className="block text-xs font-medium text-stone-700 mb-1">Name</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1">City</label>
              <select
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm bg-white"
              >
                {CITIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1">Diet</label>
              <select
                value={diet}
                onChange={(e) => setDiet(e.target.value as DietType)}
                className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm bg-white"
              >
                {DIET_TYPES.map((d) => (
                  <option key={d} value={d}>
                    {d.toUpperCase()}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-stone-700 mb-1">
              Delivery Address
            </label>
            <input
              type="text"
              required
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-stone-700 mb-1">
              Default Budget (₹)
            </label>
            <input
              type="number"
              min={100}
              max={20000}
              step={50}
              value={budget}
              onChange={(e) => setBudget(Number(e.target.value) || 500)}
              className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
            />
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-medium text-stone-700">
              Allergens (Strict Blocklist)
            </label>
            <div className="flex flex-wrap gap-2">
              {KNOWN_ALLERGENS.map((item) => {
                const active = allergens.includes(item);
                return (
                  <button
                    key={item}
                    type="button"
                    onClick={() => toggleAllergen(item)}
                    className={`px-3 py-1 rounded-full text-xs font-medium border transition ${
                      active
                        ? 'bg-red-50 border-red-400 text-red-700'
                        : 'bg-stone-50 border-stone-200 text-stone-600'
                    }`}
                  >
                    {item.replace('_', ' ')}
                  </button>
                );
              })}

              {customAddedAllergens.map((item) => (
                <span
                  key={item}
                  className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-medium bg-red-50 border border-red-400 text-red-700"
                >
                  {item.replace('_', ' ')}
                  <button
                    type="button"
                    onClick={() => toggleAllergen(item)}
                    aria-label={`Remove ${item}`}
                    className="hover:text-red-900"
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
                className="flex-1 rounded-lg border border-stone-300 px-3 py-1.5 text-xs"
              />
              <button
                type="button"
                onClick={addCustomAllergen}
                disabled={!customAllergen.trim()}
                className="inline-flex items-center gap-1 rounded-lg border border-stone-300 bg-stone-50 hover:bg-stone-100 disabled:opacity-40 px-3 py-1.5 text-xs font-medium text-stone-700"
              >
                <Plus className="w-3.5 h-3.5" /> Add
              </button>
            </div>
          </div>

          {error && (
            <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={saving}
            className="w-full rounded-xl bg-orange-600 hover:bg-orange-700 disabled:opacity-60 text-white font-semibold py-2.5 text-sm flex items-center justify-center gap-2"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Saving...' : 'Save Profile'}
          </button>
        </form>
      </div>
    </div>
  );
}
