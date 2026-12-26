'use client';

import { CITIES, type UserProfile } from '@twiggy/shared';
import {
  Compass,
  Heart,
  Home,
  LogOut,
  MapPin,
  Package,
  ShoppingBag,
  Sparkles,
  User,
} from 'lucide-react';
import { TwiggyLogoMark } from './TwiggyLogo';

export type AppView =
  | 'home'
  | 'explore'
  | 'restaurant'
  | 'genie'
  | 'orders'
  | 'favourites'
  | 'cart'
  | 'profile';

interface TopNavProps {
  activeView: AppView;
  isAuthenticated: boolean;
  profile: UserProfile;
  cartItemCount: number;
  activeOrderCount: number;
  onNavigate: (view: AppView) => void;
  onChangeCity: (city: string) => void;
  onOpenAuth: () => void;
  onLogout: () => void;
}

const NAV_ITEMS: ReadonlyArray<{ id: AppView; label: string }> = [
  { id: 'home', label: 'Home' },
  { id: 'explore', label: 'Explore' },
  { id: 'genie', label: 'Ask Genie' },
  { id: 'orders', label: 'My Orders' },
  { id: 'favourites', label: 'Favourites' },
];

export function TopNav({
  activeView,
  isAuthenticated,
  profile,
  cartItemCount,
  activeOrderCount,
  onNavigate,
  onChangeCity,
  onOpenAuth,
  onLogout,
}: TopNavProps) {
  return (
    <>
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-[#E9E2DA]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-3">
          {/* Brand Logo */}
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className="flex items-center gap-2.5 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F36B43] rounded-xl"
          >
            <TwiggyLogoMark className="w-9 h-9 rounded-xl shadow-xs shrink-0" />
            <div className="text-left leading-tight">
              <span className="font-display font-bold text-base sm:text-lg tracking-tight text-[#252525] block">
                Twiggy Genie
              </span>
              <span className="hidden sm:block text-[10px] font-medium text-[#858585]">
                {isAuthenticated
                  ? `${profile.diet.toUpperCase()} · Budget ₹${profile.budget}`
                  : 'AI Food Discovery & Ordering'}
              </span>
            </div>
          </button>

          {/* Center Consumer Navigation Links */}
          <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-1 lg:gap-2">
            {NAV_ITEMS.map((item) => {
              const isActive =
                activeView === item.id ||
                (item.id === 'explore' && activeView === 'restaurant');
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate(item.id)}
                  className={`relative px-3.5 py-2 rounded-full text-sm font-medium transition-colors flex items-center gap-1.5 ${
                    isActive
                      ? 'bg-[#FFF0EB] text-[#F36B43] font-semibold'
                      : 'text-[#55514D] hover:text-[#252525] hover:bg-[#FFF8F1]'
                  }`}
                >
                  {item.id === 'genie' && (
                    <Sparkles className="w-3.5 h-3.5 text-[#F36B43]" aria-hidden="true" />
                  )}
                  {item.label}
                  {item.id === 'orders' && activeOrderCount > 0 && (
                    <span className="ml-0.5 px-1.5 py-0.5 rounded-full bg-[#26845B] text-white text-[10px] font-bold leading-none">
                      {activeOrderCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Right Utility Controls: Location Selector, Cart, Profile, Logout */}
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1 rounded-full border border-[#E9E2DA] bg-[#FFF8F1] px-2.5 sm:px-3 py-1.5 text-xs font-medium text-[#252525]">
              <MapPin className="w-3.5 h-3.5 text-[#F36B43] shrink-0" aria-hidden="true" />
              <select
                aria-label="Select city"
                value={profile.city}
                onChange={(e) => onChangeCity(e.target.value)}
                className="bg-transparent font-semibold text-[#252525] focus:outline-none cursor-pointer"
              >
                {CITIES.map((city) => (
                  <option key={city} value={city}>
                    {city}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={() => onNavigate('cart')}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 sm:px-3.5 py-1.5 text-xs font-semibold transition-colors border ${
                activeView === 'cart'
                  ? 'bg-[#F36B43] border-[#F36B43] text-white'
                  : 'bg-white border-[#E9E2DA] text-[#252525] hover:border-[#F36B43]'
              }`}
            >
              <ShoppingBag className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Cart</span>
              <span
                className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold leading-none ${
                  activeView === 'cart'
                    ? 'bg-white text-[#F36B43]'
                    : cartItemCount > 0
                      ? 'bg-[#F36B43] text-white'
                      : 'bg-[#F3ECE4] text-[#6B6560]'
                }`}
              >
                {cartItemCount}
              </span>
            </button>

            {isAuthenticated ? (
              <>
                <button
                  type="button"
                  onClick={() => onNavigate('profile')}
                  className={`hidden sm:inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold border transition-colors ${
                    activeView === 'profile'
                      ? 'bg-[#252525] border-[#252525] text-white'
                      : 'bg-white border-[#E9E2DA] text-[#252525] hover:border-[#252525]'
                  }`}
                >
                  <User className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Profile</span>
                </button>

                <button
                  type="button"
                  onClick={onLogout}
                  title="Sign out"
                  aria-label="Sign out"
                  className="hidden sm:inline-flex p-2 rounded-full border border-[#E9E2DA] bg-white hover:bg-[#FFF8F1] text-[#6B6560] hover:text-[#252525] transition-colors"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={onOpenAuth}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#F36B43] hover:bg-[#E25B34] text-white px-3.5 sm:px-4 py-1.5 text-xs font-semibold shadow-xs transition-colors"
              >
                Sign in
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-md border-t border-[#E9E2DA] px-2 py-1.5"
      >
        <div className="grid grid-cols-5 gap-1">
          {(
            [
              { id: 'home', label: 'Home', icon: Home },
              { id: 'explore', label: 'Explore', icon: Compass },
              { id: 'genie', label: 'Genie', icon: Sparkles },
              { id: 'orders', label: 'Orders', icon: Package },
              { id: 'profile', label: 'Profile', icon: User },
            ] as const
          ).map(({ id, label, icon: Icon }) => {
            const active =
              activeView === id || (id === 'explore' && activeView === 'restaurant');
            return (
              <button
                key={id}
                type="button"
                onClick={() => onNavigate(id)}
                className={`flex flex-col items-center justify-center py-1 rounded-xl text-[10px] font-semibold transition-colors ${
                  active ? 'text-[#F36B43] bg-[#FFF0EB]' : 'text-[#6B6560]'
                }`}
              >
                <Icon className="w-4 h-4 mb-0.5" aria-hidden="true" />
                {label}
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
}

export function MobileFavouritesBar({
  favouriteCount,
  onOpenFavourites,
}: {
  favouriteCount: number;
  onOpenFavourites: () => void;
}) {
  if (favouriteCount === 0) return null;
  return (
    <button
      type="button"
      onClick={onOpenFavourites}
      className="md:hidden inline-flex items-center gap-1.5 rounded-full bg-white border border-[#E9E2DA] px-3 py-1.5 text-xs font-semibold text-[#252525]"
    >
      <Heart className="w-3.5 h-3.5 fill-[#F36B43] text-[#F36B43]" />
      Favourites ({favouriteCount})
    </button>
  );
}
