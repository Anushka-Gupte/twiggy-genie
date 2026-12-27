'use client';

import { CITIES } from '@twiggy/shared';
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
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { useApp } from '@/context/AppContext';
import { FloatingOrderTracker } from './FloatingOrderTracker';
import { TwiggyLogoMark } from './TwiggyLogo';

const PRIMARY_NAV = [
  { href: '/', label: 'Home', match: (p: string) => p === '/' },
  {
    href: '/explore',
    label: 'Explore',
    match: (p: string) => p.startsWith('/explore') || p.startsWith('/restaurants'),
  },
  { href: '/genie', label: 'Ask Genie', match: (p: string) => p.startsWith('/genie') },
  { href: '/orders', label: 'My Orders', match: (p: string) => p.startsWith('/orders') },
  { href: '/favourites', label: 'Favourites', match: (p: string) => p.startsWith('/favourites') },
] as const;

export function TopNav() {
  const pathname = usePathname() || '/';
  const {
    isAuthenticated,
    effectiveProfile,
    profilePhoto,
    cartData,
    activeOrderCount,
    changeCity,
    handleLogout,
  } = useApp();

  const cartItemCount = cartData?.cart.item_count ?? 0;
  const isCartRoute = pathname.startsWith('/cart') || pathname.startsWith('/checkout');
  const isProfileRoute = pathname.startsWith('/profile');
  const profileInitial = (
    effectiveProfile.name?.trim().charAt(0) ||
    effectiveProfile.email?.trim().charAt(0) ||
    'U'
  ).toUpperCase();

  return (
    <>
      <header className="sticky top-0 z-40 bg-[#FFF8F1]/95 backdrop-blur-md border-b border-[#EFE3D7]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          {/* Brand Logo */}
          <Link
            href="/"
            className="flex items-center gap-2.5 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F36B43] rounded-xl"
          >
            <TwiggyLogoMark className="w-11 h-11 shrink-0" />
            <span className="font-display font-bold text-base sm:text-[17px] tracking-tight text-[#111111]">
              Twiggy Genie
            </span>
          </Link>

          {/* Center Navigation Links — Clean Underline Style */}
          <nav
            aria-label="Primary navigation"
            className="hidden lg:flex items-center gap-5 xl:gap-8 h-full"
          >
            {PRIMARY_NAV.map((item) => {
              const isActive = item.match(pathname);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={isActive ? 'page' : undefined}
                  className={`group relative h-full inline-flex items-center gap-1.5 px-1 text-sm whitespace-nowrap transition-colors ${
                    isActive
                      ? 'text-[#111111] font-semibold'
                      : 'text-[#78716C] hover:text-[#111111] font-medium'
                  }`}
                >
                  {item.href === '/genie' && (
                    <Sparkles
                      className={`w-3.5 h-3.5 transition-colors ${
                        isActive ? 'text-[#F36B43]' : 'text-[#F36B43]/75 group-hover:text-[#F36B43]'
                      }`}
                      aria-hidden="true"
                    />
                  )}
                  <span>{item.label}</span>
                  {item.href === '/orders' && activeOrderCount > 0 && (
                    <span className="ml-0.5 px-1.5 py-0.5 rounded-full bg-[#26845B] text-white text-[10px] font-bold leading-none">
                      {activeOrderCount}
                    </span>
                  )}
                  {/* Crisp bottom underline indicator */}
                  <span
                    aria-hidden="true"
                    className={`pointer-events-none absolute inset-x-0 bottom-0 h-[2px] rounded-full transition-all duration-200 ${
                      isActive
                        ? 'bg-[#F36B43] opacity-100 scale-x-100'
                        : 'bg-[#F36B43]/45 opacity-0 scale-x-0 group-hover:opacity-100 group-hover:scale-x-100'
                    }`}
                  />
                </Link>
              );
            })}
          </nav>

          {/* Right Controls: City Selector, Cart, Profile / Auth CTA */}
          <div className="flex items-center gap-1 sm:gap-2.5 shrink-0">
            <div className="flex items-center gap-1 rounded-full px-1.5 sm:px-2.5 py-1.5 text-xs font-medium text-[#57534E] hover:bg-[#F4E9DC]/70 transition-colors">
              <MapPin className="w-3.5 h-3.5 text-[#F36B43] shrink-0" aria-hidden="true" />
              <select
                aria-label="Select city"
                value={effectiveProfile.city}
                onChange={(e) => void changeCity(e.target.value)}
                className="bg-transparent font-semibold text-[#252525] focus:outline-none cursor-pointer"
              >
                {CITIES.map((city) => (
                  <option key={city} value={city}>
                    {city}
                  </option>
                ))}
              </select>
            </div>

            <Link
              href="/favourites"
              aria-label="Favourites"
              title="Favourites"
              className={`lg:hidden inline-flex items-center justify-center p-2 rounded-full border transition-colors ${
                pathname.startsWith('/favourites')
                  ? 'bg-[#FFEFE6] border-[#F36B43] text-[#F36B43]'
                  : 'bg-[#FFF8F1] border-[#E9E2DA] text-[#6B6560] hover:border-[#F36B43] hover:text-[#F36B43]'
              }`}
            >
              <Heart className="w-3.5 h-3.5" aria-hidden="true" />
            </Link>

            {isAuthenticated ? (
              <>
                <Link
                  href="/cart"
                  aria-current={isCartRoute ? 'page' : undefined}
                  className={`relative inline-flex items-center gap-1.5 rounded-full px-2 sm:px-3 py-1.5 text-xs font-semibold transition-colors ${
                    isCartRoute
                      ? 'bg-[#FFEFE6] text-[#F36B43]'
                      : 'text-[#252525] hover:bg-[#F4E9DC]/70'
                  }`}
                >
                  <ShoppingBag className="w-3.5 h-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Cart</span>
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold leading-none ${
                      cartItemCount > 0
                        ? 'bg-[#F36B43] text-white'
                        : 'bg-[#EFE3D7] text-[#6B6560]'
                    }`}
                  >
                    {cartItemCount}
                  </span>
                </Link>

                <Link
                  href="/profile"
                  aria-current={isProfileRoute ? 'page' : undefined}
                  aria-label={`Profile (${effectiveProfile.name})`}
                  title={`${effectiveProfile.name} · View profile`}
                  className={`hidden sm:inline-flex items-center justify-center w-9 h-9 rounded-full overflow-hidden text-sm font-display font-bold transition-all shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F36B43] focus-visible:ring-offset-2 focus-visible:ring-offset-[#FFF8F1] ${
                    profilePhoto
                      ? isProfileRoute
                        ? 'ring-2 ring-[#F36B43] ring-offset-2 ring-offset-[#FFF8F1] shadow-xs'
                        : 'border border-[#E9E2DA] hover:ring-2 hover:ring-[#F36B43]/60 hover:ring-offset-1 hover:ring-offset-[#FFF8F1] shadow-xs'
                      : isProfileRoute
                        ? 'bg-[#F36B43] text-white ring-2 ring-[#F36B43]/35 ring-offset-2 ring-offset-[#FFF8F1] shadow-xs'
                        : 'bg-[#F36B43] hover:bg-[#E25B34] text-white shadow-xs'
                  }`}
                >
                  {profilePhoto ? (
                    <img
                      src={profilePhoto}
                      alt={effectiveProfile.name}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span aria-hidden="true">{profileInitial}</span>
                  )}
                </Link>

                <button
                  type="button"
                  onClick={() => handleLogout(false)}
                  title="Sign out"
                  aria-label="Sign out"
                  className="hidden sm:inline-flex p-2 rounded-full text-[#78716C] hover:text-[#111111] hover:bg-[#F4E9DC]/70 transition-colors"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              </>
            ) : (
              <Link
                href="/login"
                className="inline-flex items-center rounded-full bg-[#F36B43] hover:bg-[#E25B34] text-white px-4 sm:px-5 py-2 text-xs font-semibold shadow-xs transition-colors"
              >
                Sign in
              </Link>
            )}
          </div>
        </div>
      </header>

      {/* Mobile & Tablet Bottom Navigation Bar */}
      <nav
        aria-label="Mobile navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-[#FFF8F1]/95 backdrop-blur-md border-t border-[#EFE3D7] px-2"
      >
        <div className="grid grid-cols-5 gap-1">
          {[
            { href: '/', label: 'Home', icon: Home, match: (p: string) => p === '/' },
            {
              href: '/explore',
              label: 'Explore',
              icon: Compass,
              match: (p: string) => p.startsWith('/explore') || p.startsWith('/restaurants'),
            },
            { href: '/genie', label: 'Genie', icon: Sparkles, match: (p: string) => p.startsWith('/genie') },
            { href: '/orders', label: 'Orders', icon: Package, match: (p: string) => p.startsWith('/orders') },
            {
              href: isAuthenticated ? '/profile' : '/login',
              label: isAuthenticated ? 'Profile' : 'Sign in',
              icon: User,
              match: (p: string) => p.startsWith('/profile') || p.startsWith('/login'),
            },
          ].map(({ href, label, icon: Icon, match }) => {
            const active = match(pathname);
            const isMobileProfileTab = isAuthenticated && href === '/profile';
            return (
              <Link
                key={href}
                href={href}
                className={`relative flex flex-col items-center justify-center py-2 text-[10px] font-semibold transition-colors ${
                  active ? 'text-[#111111]' : 'text-[#78716C]'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`absolute top-0 inset-x-3 h-[2px] rounded-full transition-opacity ${
                    active ? 'bg-[#F36B43] opacity-100' : 'opacity-0'
                  }`}
                />
                {isMobileProfileTab ? (
                  <span
                    className={`w-5 h-5 mb-0.5 rounded-full overflow-hidden inline-flex items-center justify-center text-[10px] font-display font-bold ${
                      profilePhoto
                        ? active
                          ? 'ring-1.5 ring-[#F36B43]'
                          : 'border border-[#E9E2DA]'
                        : 'bg-[#F36B43] text-white'
                    }`}
                  >
                    {profilePhoto ? (
                      <img
                        src={profilePhoto}
                        alt={effectiveProfile.name}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <span aria-hidden="true">{profileInitial}</span>
                    )}
                  </span>
                ) : (
                  <Icon
                    className={`w-4 h-4 mb-0.5 ${active ? 'text-[#F36B43]' : ''}`}
                    aria-hidden="true"
                  />
                )}
                {label}
              </Link>
            );
          })}
        </div>
      </nav>
    </>
  );
}

/**
 * Shared layout shell that automatically hides TopNav on full-bleed Auth routes
 * (`/login`, `/signup`) and on the guest `/` landing page (which renders its own
 * transparent integrated header inside `LandingHero`).
 */
export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname() || '/';
  const { isAuthenticated, bootstrapping } = useApp();

  const isAuthRoute = pathname === '/login' || pathname === '/signup';
  const isGuestHome = pathname === '/' && !isAuthenticated && !bootstrapping;
  const hideTopNav = isAuthRoute || isGuestHome;

  return (
    <div className="min-h-screen bg-[#FFF8F1] text-[#252525]">
      {!hideTopNav && <TopNav />}
      {children}
      <FloatingOrderTracker />
    </div>
  );
}

export function MobileFavouritesLink({ favouriteCount }: { favouriteCount: number }) {
  if (favouriteCount === 0) return null;
  return (
    <Link
      href="/favourites"
      className="md:hidden inline-flex items-center gap-1.5 rounded-full bg-white border border-[#E9E2DA] px-3 py-1.5 text-xs font-semibold text-[#252525]"
    >
      <Heart className="w-3.5 h-3.5 fill-[#F36B43] text-[#F36B43]" />
      Favourites ({favouriteCount})
    </Link>
  );
}
