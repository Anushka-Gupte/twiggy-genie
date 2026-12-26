'use client';

import { CITIES } from '@twiggy/shared';
import { CheckCircle2, MapPin, Plus, Save, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Breadcrumbs, ProtectedRoute, SmartBackButton } from '@/components/NavigationChrome';
import { useApp } from '@/context/AppContext';
import { patchProfile } from '@/lib/api-client';

function DeliveryAddressesContent() {
  const {
    token,
    profile,
    savedAddresses,
    setProfile,
    addSavedAddress,
    removeSavedAddress,
    refreshCartAndOrders,
    showToast,
    handleApiError,
  } = useApp();

  const [city, setCity] = useState<string>(profile?.city ?? 'Bengaluru');
  const [address, setAddress] = useState<string>(profile?.address ?? '');
  const [savingPrimary, setSavingPrimary] = useState(false);
  const [primarySaved, setPrimarySaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Add secondary address form
  const [newLabel, setNewLabel] = useState('Work');
  const [newCity, setNewCity] = useState<string>(profile?.city ?? 'Bengaluru');
  const [newAddress, setNewAddress] = useState('');

  useEffect(() => {
    if (!profile) return;
    setCity(profile.city);
    setAddress(profile.address);
  }, [profile]);

  if (!profile || !token) return null;

  async function handleSavePrimary(e: React.FormEvent) {
    e.preventDefault();
    if (!token || !address.trim()) return;
    setSavingPrimary(true);
    setError(null);
    setPrimarySaved(false);
    try {
      const updated = await patchProfile(token, {
        city,
        address: address.trim(),
      });
      setProfile(updated);
      void refreshCartAndOrders(token);
      setPrimarySaved(true);
      showToast('Active delivery address updated');
    } catch (err) {
      setError(handleApiError(err, 'Failed to update delivery address.'));
    } finally {
      setSavingPrimary(false);
    }
  }

  async function handleActivateSaved(targetCity: string, targetAddress: string) {
    if (!token) return;
    setSavingPrimary(true);
    setError(null);
    try {
      const updated = await patchProfile(token, {
        city: targetCity,
        address: targetAddress,
      });
      setProfile(updated);
      void refreshCartAndOrders(token);
      showToast(`Active delivery address switched to ${targetCity}`);
    } catch (err) {
      setError(handleApiError(err, 'Failed to switch delivery address.'));
    } finally {
      setSavingPrimary(false);
    }
  }

  function handleAddSecondary(e: React.FormEvent) {
    e.preventDefault();
    if (!newAddress.trim()) return;
    addSavedAddress({
      label: newLabel.trim() || 'Saved',
      city: newCity,
      address: newAddress.trim(),
    });
    setNewAddress('');
    showToast(`Saved "${newLabel.trim() || 'Saved'}" address`);
  }

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-6 sm:py-8 pb-24 md:pb-16 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SmartBackButton label="Back to Profile" fallbackHref="/profile" preferHistory={false} />
        <Breadcrumbs
          items={[
            { label: 'Home', href: '/' },
            { label: 'Profile', href: '/profile' },
            { label: 'Delivery Addresses' },
          ]}
        />
      </div>

      <div className="space-y-1">
        <h1 className="font-display text-3xl font-bold tracking-tight text-[#252525]">
          Delivery Address Management
        </h1>
        <p className="text-sm text-[#6B6560]">
          Your active delivery address controls restaurant discovery, delivery ETA, and checkout.
        </p>
      </div>

      {/* Primary Active Address (synced with backend profile) */}
      <form
        onSubmit={handleSavePrimary}
        className="bg-white rounded-2xl border border-[#E9E2DA] p-6 space-y-4 shadow-[0_6px_24px_rgba(37,37,37,0.04)]"
      >
        <div className="flex items-center gap-2 text-sm font-bold text-[#252525]">
          <MapPin className="w-4 h-4 text-[#F36B43]" />
          Active Primary Delivery Address
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label htmlFor="addr-city" className="block text-xs font-semibold text-[#252525] mb-1.5">
              City
            </label>
            <select
              id="addr-city"
              value={city}
              onChange={(e) => {
                setCity(e.target.value);
                setPrimarySaved(false);
              }}
              className="w-full rounded-xl border border-[#E9E2DA] bg-white px-3.5 py-2.5 text-sm text-[#252525] focus:outline-none focus:border-[#F36B43]"
            >
              {CITIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="addr-line" className="block text-xs font-semibold text-[#252525] mb-1.5">
              Street / Flat / Landmark
            </label>
            <input
              id="addr-line"
              type="text"
              required
              value={address}
              onChange={(e) => {
                setAddress(e.target.value);
                setPrimarySaved(false);
              }}
              placeholder="12 MG Road, Indiranagar"
              className="w-full rounded-xl border border-[#E9E2DA] px-3.5 py-2.5 text-sm text-[#252525] focus:outline-none focus:border-[#F36B43]"
            />
          </div>
        </div>

        {error && (
          <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-700 font-medium">
            {error}
          </div>
        )}

        {primarySaved && (
          <div className="flex items-center gap-2 rounded-xl bg-[#F1FAF6] border border-[#26845B]/25 px-3.5 py-2.5 text-xs text-[#26845B] font-semibold">
            <CheckCircle2 className="w-4 h-4" />
            Active delivery address saved.
          </div>
        )}

        <button
          type="submit"
          disabled={savingPrimary}
          className="rounded-xl bg-[#F36B43] hover:bg-[#E25B34] disabled:opacity-60 text-white font-semibold px-5 py-2.5 text-sm inline-flex items-center gap-2 transition-colors"
        >
          <Save className="w-4 h-4" />
          {savingPrimary ? 'Saving...' : 'Save Active Address'}
        </button>
      </form>

      {/* Saved Additional Addresses */}
      <div className="bg-white rounded-2xl border border-[#E9E2DA] p-6 space-y-5">
        <h2 className="font-display font-bold text-lg text-[#252525]">Saved Addresses</h2>

        {savedAddresses.length === 0 ? (
          <p className="text-xs text-[#858585]">
            No additional saved addresses yet. Add a Work or Home address below for quick switching
            at checkout.
          </p>
        ) : (
          <div className="space-y-3">
            {savedAddresses.map((entry) => {
              const isCurrent = entry.address === profile.address && entry.city === profile.city;
              return (
                <div
                  key={entry.id}
                  className="rounded-xl border border-[#E9E2DA] bg-[#FFF8F1]/60 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-sm text-[#252525]">{entry.label}</span>
                      <span className="text-[11px] font-medium text-[#858585]">{entry.city}</span>
                      {isCurrent && (
                        <span className="rounded-full bg-[#EBF7F1] text-[#26845B] px-2 py-0.5 text-[10px] font-bold">
                          Active
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#6B6560]">{entry.address}</p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {!isCurrent && (
                      <button
                        type="button"
                        disabled={savingPrimary}
                        onClick={() => void handleActivateSaved(entry.city, entry.address)}
                        className="rounded-full bg-[#252525] hover:bg-[#F36B43] text-white px-3.5 py-1.5 text-xs font-semibold transition-colors"
                      >
                        Set as active
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => removeSavedAddress(entry.id)}
                      aria-label={`Remove ${entry.label} address`}
                      className="p-2 rounded-full border border-[#E9E2DA] bg-white hover:text-red-600 text-[#858585] transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <form onSubmit={handleAddSecondary} className="pt-4 border-t border-[#F3ECE4] space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wide text-[#858585]">
            Add a new saved address
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <input
              type="text"
              value={newLabel}
              onChange={(e) => setNewLabel(e.target.value)}
              placeholder="Label (Home, Work)"
              aria-label="Address label"
              className="rounded-xl border border-[#E9E2DA] px-3 py-2 text-xs text-[#252525] focus:outline-none focus:border-[#F36B43]"
            />
            <select
              aria-label="New address city"
              value={newCity}
              onChange={(e) => setNewCity(e.target.value)}
              className="rounded-xl border border-[#E9E2DA] bg-white px-3 py-2 text-xs text-[#252525] focus:outline-none focus:border-[#F36B43]"
            >
              {CITIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={newAddress}
              onChange={(e) => setNewAddress(e.target.value)}
              placeholder="Full street address & landmark"
              aria-label="New street address"
              className="sm:col-span-2 rounded-xl border border-[#E9E2DA] px-3 py-2 text-xs text-[#252525] focus:outline-none focus:border-[#F36B43]"
            />
          </div>
          <button
            type="submit"
            disabled={!newAddress.trim()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#FFF8F1] hover:bg-[#FFF0EB] disabled:opacity-45 border border-[#E9E2DA] px-4 py-2 text-xs font-semibold text-[#252525] transition-colors"
          >
            <Plus className="w-3.5 h-3.5 text-[#F36B43]" /> Save address
          </button>
        </form>
      </div>
    </div>
  );
}

export default function DeliveryAddressesPage() {
  return (
    <ProtectedRoute>
      <DeliveryAddressesContent />
    </ProtectedRoute>
  );
}
