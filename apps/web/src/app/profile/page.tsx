'use client';

import {
  CheckCircle2,
  ChevronRight,
  Heart,
  LogOut,
  MapPin,
  Package,
  Save,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Breadcrumbs, ProtectedRoute } from '@/components/NavigationChrome';
import { useApp } from '@/context/AppContext';
import { patchProfile } from '@/lib/api-client';

function ProfileOverviewContent() {
  const {
    token,
    profile,
    orders,
    favourites,
    savedAddresses,
    setProfile,
    handleLogout,
    handleApiError,
  } = useApp();

  const [name, setName] = useState(profile?.name ?? '');
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (profile?.name) setName(profile.name);
  }, [profile?.name]);

  if (!profile || !token) return null;

  async function handleSaveName(e: React.FormEvent) {
    e.preventDefault();
    if (!token || !name.trim()) return;
    setSaving(true);
    setError(null);
    setSavedNotice(false);
    try {
      const updated = await patchProfile(token, { name: name.trim() });
      setProfile(updated);
      setSavedNotice(true);
    } catch (err) {
      setError(handleApiError(err, 'Failed to update profile name.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 pb-24 md:pb-16 space-y-6">
      <Breadcrumbs items={[{ label: 'Home', href: '/' }, { label: 'Profile' }]} />

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-3xl font-bold tracking-tight text-[#252525]">
            Your Profile
          </h1>
          <p className="text-sm text-[#6B6560]">
            Manage your account, dietary guardrails, allergens, and delivery addresses.
          </p>
        </div>

        <button
          type="button"
          onClick={() => handleLogout(false)}
          className="rounded-full border border-[#E9E2DA] hover:border-red-300 hover:text-red-600 bg-white px-4 py-2 text-xs font-semibold text-[#6B6560] inline-flex items-center gap-1.5 transition-colors"
        >
          <LogOut className="w-3.5 h-3.5" /> Sign out
        </button>
      </div>

      {/* Account Identity Card */}
      <form
        onSubmit={handleSaveName}
        className="bg-white rounded-2xl border border-[#E9E2DA] p-6 space-y-4 shadow-[0_6px_24px_rgba(37,37,37,0.04)]"
      >
        <div className="flex items-center gap-2 rounded-xl bg-[#F1FAF6] border border-[#26845B]/20 px-4 py-2.5 text-xs text-[#26845B] font-medium">
          <ShieldCheck className="w-4 h-4 shrink-0" />
          Signed in as <strong>{profile.email}</strong>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-end gap-3">
          <div className="flex-1">
            <label htmlFor="profile-name" className="block text-xs font-semibold text-[#252525] mb-1.5">
              Display name
            </label>
            <input
              id="profile-name"
              type="text"
              required
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setSavedNotice(false);
              }}
              className="w-full rounded-xl border border-[#E9E2DA] px-3.5 py-2.5 text-sm text-[#252525] focus:outline-none focus:border-[#F36B43]"
            />
          </div>
          <button
            type="submit"
            disabled={saving || name.trim() === profile.name}
            className="rounded-xl bg-[#F36B43] hover:bg-[#E25B34] disabled:opacity-50 text-white font-semibold px-5 py-2.5 text-sm inline-flex items-center justify-center gap-1.5 transition-colors"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Saving...' : 'Update name'}
          </button>
        </div>

        {error && <p className="text-xs text-red-600">{error}</p>}
        {savedNotice && (
          <p className="text-xs text-[#26845B] font-semibold inline-flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4" /> Display name updated.
          </p>
        )}
      </form>

      {/* Dedicated Settings Navigation Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Link
          href="/profile/preferences"
          className="group bg-white rounded-2xl border border-[#E9E2DA] hover:border-[#F36B43] p-6 space-y-3 shadow-[0_2px_10px_rgba(37,37,37,0.03)] hover:shadow-[0_10px_24px_rgba(37,37,37,0.07)] transition-all"
        >
          <div className="flex items-center justify-between">
            <div className="w-10 h-10 rounded-xl bg-[#FFF0EB] text-[#F36B43] flex items-center justify-center">
              <SlidersHorizontal className="w-5 h-5" />
            </div>
            <ChevronRight className="w-5 h-5 text-[#858585] group-hover:text-[#F36B43] group-hover:translate-x-0.5 transition-all" />
          </div>
          <div className="space-y-1">
            <h2 className="font-display font-bold text-lg text-[#252525] group-hover:text-[#F36B43] transition-colors">
              Dietary Preferences &amp; Allergens
            </h2>
            <p className="text-xs text-[#6B6560]">
              Diet: <strong className="text-[#252525]">{profile.diet.toUpperCase()}</strong> ·
              Budget: <strong className="text-[#252525]">₹{profile.budget}</strong>
            </p>
            <p className="text-xs text-[#858585]">
              {profile.allergens.length > 0
                ? `Blocking: ${profile.allergens.map((a) => a.replace('_', ' ')).join(', ')}`
                : 'No allergens blocked yet'}
            </p>
          </div>
        </Link>

        <Link
          href="/profile/addresses"
          className="group bg-white rounded-2xl border border-[#E9E2DA] hover:border-[#F36B43] p-6 space-y-3 shadow-[0_2px_10px_rgba(37,37,37,0.03)] hover:shadow-[0_10px_24px_rgba(37,37,37,0.07)] transition-all"
        >
          <div className="flex items-center justify-between">
            <div className="w-10 h-10 rounded-xl bg-[#EBF7F1] text-[#26845B] flex items-center justify-center">
              <MapPin className="w-5 h-5" />
            </div>
            <ChevronRight className="w-5 h-5 text-[#858585] group-hover:text-[#F36B43] group-hover:translate-x-0.5 transition-all" />
          </div>
          <div className="space-y-1">
            <h2 className="font-display font-bold text-lg text-[#252525] group-hover:text-[#F36B43] transition-colors">
              Delivery Address Management
            </h2>
            <p className="text-xs text-[#6B6560] line-clamp-1">
              Active ({profile.city}): <strong className="text-[#252525]">{profile.address}</strong>
            </p>
            <p className="text-xs text-[#858585]">
              {savedAddresses.length} additional saved{' '}
              {savedAddresses.length === 1 ? 'address' : 'addresses'}
            </p>
          </div>
        </Link>
      </div>

      {/* Quick Links to Activity */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Link
          href="/orders"
          className="bg-white rounded-2xl border border-[#E9E2DA] hover:border-[#252525] px-5 py-4 flex items-center justify-between transition-colors"
        >
          <span className="inline-flex items-center gap-2.5 text-sm font-semibold text-[#252525]">
            <Package className="w-4 h-4 text-[#F36B43]" />
            My Orders ({orders.length})
          </span>
          <ChevronRight className="w-4 h-4 text-[#858585]" />
        </Link>

        <Link
          href="/favourites"
          className="bg-white rounded-2xl border border-[#E9E2DA] hover:border-[#252525] px-5 py-4 flex items-center justify-between transition-colors"
        >
          <span className="inline-flex items-center gap-2.5 text-sm font-semibold text-[#252525]">
            <Heart className="w-4 h-4 text-[#F36B43]" />
            Favourites ({favourites.dishes.length + favourites.restaurants.length})
          </span>
          <ChevronRight className="w-4 h-4 text-[#858585]" />
        </Link>
      </div>
    </div>
  );
}

export default function ProfilePage() {
  return (
    <ProtectedRoute>
      <ProfileOverviewContent />
    </ProtectedRoute>
  );
}
