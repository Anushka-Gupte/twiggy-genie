'use client';

import {
  Camera,
  CheckCircle2,
  ChevronRight,
  Heart,
  LogOut,
  MapPin,
  Package,
  PlugZap,
  Save,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { Breadcrumbs, ProtectedRoute } from '@/components/NavigationChrome';
import { useApp } from '@/context/AppContext';
import { patchProfile } from '@/lib/api-client';

const MAX_RAW_AVATAR_BYTES = 5 * 1024 * 1024;
const AVATAR_SIZE_PX = 256;

function resizeImageToAvatarDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('Please choose a valid image file (PNG, JPG, or WebP).'));
      return;
    }
    if (file.size > MAX_RAW_AVATAR_BYTES) {
      reject(new Error('Image is too large. Please pick a photo under 5 MB.'));
      return;
    }

    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = AVATAR_SIZE_PX;
        canvas.height = AVATAR_SIZE_PX;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Your browser could not process this image.'));
          return;
        }

        // Center-crop to square
        const minSide = Math.min(img.naturalWidth || img.width, img.naturalHeight || img.height);
        const sx = ((img.naturalWidth || img.width) - minSide) / 2;
        const sy = ((img.naturalHeight || img.height) - minSide) / 2;
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, AVATAR_SIZE_PX, AVATAR_SIZE_PX);

        const webpUrl = canvas.toDataURL('image/webp', 0.85);
        const finalUrl = webpUrl.startsWith('data:image/webp')
          ? webpUrl
          : canvas.toDataURL('image/jpeg', 0.85);
        resolve(finalUrl);
      } catch {
        reject(new Error('Could not process this image. Please try another photo.'));
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Could not read that image file. Please try another one.'));
    };
    img.src = objectUrl;
  });
}

function ProfileOverviewContent() {
  const {
    token,
    profile,
    profilePhoto,
    orders,
    favourites,
    savedAddresses,
    setProfile,
    updateProfilePhoto,
    handleLogout,
    handleApiError,
  } = useApp();

  const [name, setName] = useState(profile?.name ?? '');
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (profile?.name) setName(profile.name);
  }, [profile?.name]);

  if (!profile || !token) return null;

  const profileInitial = (
    profile.name?.trim().charAt(0) ||
    profile.email?.trim().charAt(0) ||
    'U'
  ).toUpperCase();

  async function handlePhotoSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    // Reset input value so selecting the same file again still triggers onChange
    e.target.value = '';
    if (!file) return;

    setPhotoBusy(true);
    setPhotoError(null);
    try {
      const dataUrl = await resizeImageToAvatarDataUrl(file);
      updateProfilePhoto(dataUrl);
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : 'Could not update profile photo.');
    } finally {
      setPhotoBusy(false);
    }
  }

  function handleRemovePhoto() {
    setPhotoError(null);
    updateProfilePhoto(null);
  }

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
        className="bg-white rounded-2xl border border-[#E9E2DA] p-6 space-y-5 shadow-[0_6px_24px_rgba(37,37,37,0.04)]"
      >
        <div className="flex items-center gap-2 rounded-xl bg-[#F1FAF6] border border-[#26845B]/20 px-4 py-2.5 text-xs text-[#26845B] font-medium">
          <ShieldCheck className="w-4 h-4 shrink-0" />
          Signed in as <strong>{profile.email}</strong>
        </div>

        {/* Profile Avatar & Photo Controls */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-4 pb-4 border-b border-[#EFE3D7]">
          <button
            type="button"
            disabled={photoBusy}
            onClick={() => fileInputRef.current?.click()}
            aria-label={profilePhoto ? 'Change profile photo' : 'Upload profile photo'}
            className="group relative w-20 h-20 rounded-full overflow-hidden shrink-0 flex items-center justify-center bg-[#F36B43] text-white font-display text-3xl font-bold shadow-sm border-2 border-[#FFF8F1] ring-2 ring-[#F36B43]/25 focus-visible:outline-none focus-visible:ring-[#F36B43] cursor-pointer disabled:opacity-60"
          >
            {profilePhoto ? (
              <img
                src={profilePhoto}
                alt={profile.name}
                className="w-full h-full object-cover"
              />
            ) : (
              <span aria-hidden="true">{profileInitial}</span>
            )}
            <span className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
              <Camera className="w-5 h-5 text-white" />
            </span>
          </button>

          <div className="flex-1 space-y-2">
            <div>
              <h2 className="font-display font-bold text-base text-[#252525]">Profile photo</h2>
              <p className="text-xs text-[#6B6560]">
                Shown in the navigation bar. Defaults to the first letter of your name ({profileInitial}) when no photo is set.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                onChange={handlePhotoSelected}
                className="sr-only"
                aria-label="Choose a profile photo"
              />
              <button
                type="button"
                disabled={photoBusy}
                onClick={() => fileInputRef.current?.click()}
                className="rounded-xl bg-[#FFF0EB] hover:bg-[#FFE3D9] text-[#D94E28] border border-[#F36B43]/25 px-3.5 py-2 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
              >
                <Camera className="w-3.5 h-3.5" />
                {photoBusy ? 'Processing...' : profilePhoto ? 'Change photo' : 'Upload photo'}
              </button>

              {profilePhoto && (
                <button
                  type="button"
                  disabled={photoBusy}
                  onClick={handleRemovePhoto}
                  className="rounded-xl border border-[#E9E2DA] hover:border-red-300 hover:text-red-600 bg-white px-3.5 py-2 text-xs font-semibold text-[#6B6560] inline-flex items-center gap-1.5 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Remove photo
                </button>
              )}
            </div>

            {photoError && <p className="text-xs text-red-600">{photoError}</p>}
          </div>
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

      {/* Quick Links to Activity & MCP */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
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

        <Link
          href="/mcp-connect"
          className="bg-white rounded-2xl border border-[#E9E2DA] hover:border-[#F36B43] px-5 py-4 flex items-center justify-between transition-colors"
        >
          <span className="inline-flex items-center gap-2.5 text-sm font-semibold text-[#252525]">
            <PlugZap className="w-4 h-4 text-[#F36B43]" />
            Connect AI (MCP)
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
