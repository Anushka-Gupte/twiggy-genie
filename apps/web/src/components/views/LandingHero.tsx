'use client';

import { ArrowDown, Search, ShieldCheck, Sparkles, Star } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { TwiggyLogoMark } from '../TwiggyLogo';

interface LandingHeroProps {
  cartItemCount: number;
  onScrollToDiscover: () => void;
}

const QUICK_PROMPTS = [
  'Spicy food under ₹300',
  'Jain-friendly meals',
  'Under ₹200',
  'Healthy options',
];

export function LandingHero({ cartItemCount, onScrollToDiscover }: LandingHeroProps) {
  const router = useRouter();
  const [craving, setCraving] = useState('');

  function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    const q = craving.trim();
    router.push(q ? `/genie?q=${encodeURIComponent(q)}` : '/genie');
  }

  return (
    <section className="relative bg-gradient-to-b from-[#FFF8F1] via-[#FFF4EA] to-[#FDEBD9] text-[#252525] border-b border-[#EFE2D5] overflow-hidden">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-[0.12]"
        style={{
          backgroundImage: `radial-gradient(circle at 18% 22%, #F36B43 0%, transparent 45%), radial-gradient(circle at 85% 80%, #F5B942 0%, transparent 42%)`,
        }}
      />
      <svg
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 w-full h-full opacity-[0.06]"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <pattern id="tg-culinary-bg" width="180" height="180" patternUnits="userSpaceOnUse">
            <circle cx="40" cy="44" r="24" stroke="#C96432" strokeWidth="1.5" fill="none" />
            <path d="M22 44 H58" stroke="#C96432" strokeWidth="1.2" />
            <path
              d="M120 35 C120 20 148 20 148 35 Z"
              stroke="#C96432"
              strokeWidth="1.4"
              fill="none"
            />
            <path
              d="M105 128 Q135 104 155 128 Q135 152 105 128 Z"
              stroke="#C96432"
              strokeWidth="1.4"
              fill="none"
            />
            <circle cx="48" cy="136" r="14" stroke="#C96432" strokeWidth="1.3" fill="none" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#tg-culinary-bg)" />
      </svg>

      {/* Integrated Light Underline Top Navigation (synced with #FFF8F1 theme) */}
      <header className="relative z-20 border-b border-[#EFE3D7]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-10 h-16 flex items-center justify-between gap-4">
          <Link
            href="/"
            className="flex items-center gap-2.5 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F36B43] rounded-xl"
          >
            <TwiggyLogoMark className="w-11 h-11 shrink-0" />
            <span className="font-display text-lg font-bold tracking-tight text-[#111111]">
              Twiggy Genie
            </span>
          </Link>

          <nav
            aria-label="Landing navigation"
            className="hidden lg:flex items-center gap-7 xl:gap-8 h-full text-sm"
          >
            {[
              { href: '/', label: 'Home', active: true },
              { href: '/explore', label: 'Explore', active: false },
              { href: '/genie', label: 'Ask Genie', active: false, isGenie: true },
              { href: '/orders', label: 'My Orders', active: false },
              { href: '/favourites', label: 'Favourites', active: false },
            ].map((item) => (
              <Link
                key={item.href}
                href={item.href}
                aria-current={item.active ? 'page' : undefined}
                className={`group relative h-full inline-flex items-center gap-1.5 px-1 whitespace-nowrap transition-colors ${
                  item.active
                    ? 'font-semibold text-[#111111]'
                    : 'font-medium text-[#78716C] hover:text-[#111111]'
                }`}
              >
                {item.isGenie && (
                  <Sparkles className="w-3.5 h-3.5 text-[#F36B43]" aria-hidden="true" />
                )}
                <span>{item.label}</span>
                <span
                  aria-hidden="true"
                  className={`pointer-events-none absolute inset-x-0 bottom-0 h-[2px] rounded-full transition-all duration-200 ${
                    item.active
                      ? 'bg-[#F36B43] opacity-100 scale-x-100'
                      : 'bg-[#F36B43]/45 opacity-0 scale-x-0 group-hover:opacity-100 group-hover:scale-x-100'
                  }`}
                />
              </Link>
            ))}
          </nav>

          <div className="flex items-center gap-3 sm:gap-4 text-sm">
            <Link
              href="/cart"
              className="text-[#57534E] hover:text-[#111111] font-medium transition-colors"
            >
              Cart ({cartItemCount})
            </Link>
            <Link
              href="/login"
              className="rounded-full bg-[#252525] hover:bg-[#F36B43] text-white px-5 py-1.5 text-sm font-semibold shadow-xs transition-colors"
            >
              Sign in
            </Link>
          </div>
        </div>
      </header>

      {/* Main 3-Column Editorial Hero Composition */}
      <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-10 pt-10 pb-14 lg:pt-12 lg:pb-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-6 items-center">
          {/* LEFT COLUMN */}
          <div className="lg:col-span-5 space-y-6">
            <h1 className="font-display text-5xl sm:text-6xl lg:text-[62px] font-extrabold tracking-tight leading-[1.04] text-[#111111]">
              Discover
              <br />
              food you&apos;ll
              <br />
              love.
            </h1>

            <p className="text-sm sm:text-[15px] text-[#57534E] leading-relaxed max-w-md">
              Explore delicious meals, find new favourites and let Genie personalize every order to
              your diet, allergens, and budget.
            </p>

            <div className="flex flex-wrap items-center gap-3">
              <Link
                href="/signup"
                className="rounded-full bg-[#F36B43] hover:bg-[#E25B34] active:scale-[0.99] text-white font-bold px-7 py-3 text-sm shadow-md shadow-[#F36B43]/25 transition-all"
              >
                Get Started
              </Link>
              <Link
                href="/genie"
                className="rounded-full bg-white hover:bg-[#FFEFE6] border border-[#E7D8C9] hover:border-[#F36B43] text-[#111111] font-semibold px-5 py-3 text-sm inline-flex items-center gap-1.5 shadow-2xs transition-colors"
              >
                <Sparkles className="w-4 h-4 text-[#F36B43]" aria-hidden="true" />
                Ask Genie
              </Link>
            </div>

            {/* Compact AI Craving Search Bar */}
            <form onSubmit={handleSearch} className="pt-1 max-w-md space-y-2.5">
              <div className="flex items-center gap-2 rounded-full bg-white border border-[#E7D8C9] focus-within:border-[#F36B43] focus-within:ring-2 focus-within:ring-[#F36B43]/15 pl-4 pr-1.5 py-1.5 shadow-[0_8px_24px_rgba(243,107,67,0.08)] transition-all">
                <Search className="w-4 h-4 text-[#F36B43] shrink-0" aria-hidden="true" />
                <input
                  type="text"
                  value={craving}
                  onChange={(e) => setCraving(e.target.value)}
                  placeholder="What are you craving today?"
                  aria-label="What are you craving today?"
                  className="flex-1 bg-transparent text-xs sm:text-sm text-[#111111] placeholder:text-[#8C847C] focus:outline-none"
                />
                <button
                  type="submit"
                  className="rounded-full bg-[#F36B43] hover:bg-[#E25B34] text-white text-xs font-semibold px-4 py-1.5 transition-colors shrink-0"
                >
                  Go
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {QUICK_PROMPTS.map((q) => (
                  <Link
                    key={q}
                    href={`/genie?q=${encodeURIComponent(q)}`}
                    className="rounded-full bg-white/90 hover:bg-[#F36B43] border border-[#E9D8C8] hover:border-[#F36B43] px-3 py-1 text-[11px] font-medium text-[#3F3A36] hover:text-white shadow-2xs transition-colors"
                  >
                    {q}
                  </Link>
                ))}
              </div>
            </form>
          </div>

          {/* CENTER COLUMN: Clean natural dish framing */}
          <div className="lg:col-span-4 flex flex-col items-center space-y-5">
            <div className="text-center space-y-1.5 max-w-xs">
              <div className="flex items-center justify-center gap-0.5 text-[#F5B942]">
                {Array.from({ length: 5 }).map((_, i) => (
                  <Star key={i} className="w-3.5 h-3.5 fill-[#F5B942]" aria-hidden="true" />
                ))}
              </div>
              <p className="text-xs sm:text-[13px] text-[#3F3A36] font-medium leading-snug">
                &ldquo;Ordered spicy veg biryani under ₹300 in 25 mins — zero peanuts, zero
                guesswork.&rdquo;
              </p>
            </div>

            <div className="relative w-full max-w-[310px] sm:max-w-[330px] aspect-[4/5]">
              <div className="w-full h-full rounded-3xl overflow-hidden border-4 border-white shadow-[0_20px_48px_rgba(37,37,37,0.14)] bg-[#F7F1E9]">
                <img
                  src="/food/dishes/hyderabadi-chicken-biryani.jpg"
                  alt="Aromatic saffron Hyderabadi biryani"
                  className="w-full h-full object-cover object-center"
                />
              </div>

              <svg
                aria-hidden="true"
                viewBox="0 0 36 36"
                className="w-8 h-8 absolute -left-3 -bottom-2 text-[#F36B43] drop-shadow-sm"
                fill="currentColor"
              >
                <path d="M18 2L21.5 13.2L33 16.5L21.5 19.8L18 31L14.5 19.8L3 16.5L14.5 13.2L18 2Z" />
              </svg>
            </div>
          </div>

          {/* RIGHT COLUMN: Secondary Cleanly Framed Food Photo + Community Rating Stack */}
          <div className="lg:col-span-3 flex flex-row lg:flex-col items-center lg:items-start justify-between gap-6">
            <div className="w-40 sm:w-48 lg:w-56 aspect-[4/5] shrink-0">
              <div className="w-full h-full rounded-2xl overflow-hidden border-4 border-white shadow-[0_16px_38px_rgba(37,37,37,0.12)] bg-[#F7F1E9]">
                <img
                  src="/food/dishes/paneer-butter-masala.jpg"
                  alt="Creamy paneer butter masala"
                  className="w-full h-full object-cover object-center"
                />
              </div>
            </div>

            <div className="space-y-3">
              <div className="flex items-center -space-x-2.5">
                {[
                  '/food/dishes/masala-dosa.avif',
                  '/food/dishes/veg-hakka-noodles.jpeg',
                  '/food/dishes/pav-bhaji.jpg',
                  '/food/dishes/quinoa-salad.jpg',
                ].map((src, idx) => (
                  <img
                    key={src}
                    src={src}
                    alt={`Featured cuisine ${idx + 1}`}
                    className="w-10 h-10 rounded-full object-cover border-2 border-[#FFF8F1] shadow-sm"
                  />
                ))}
              </div>

              <div className="space-y-1">
                <p className="text-xs sm:text-sm font-bold text-[#111111]">
                  120+ Verified Kitchens
                </p>
                <div className="flex items-center gap-1.5 text-xs">
                  <div className="flex items-center gap-0.5 text-[#F5B942]">
                    {Array.from({ length: 5 }).map((_, i) => (
                      <Star key={i} className="w-3.5 h-3.5 fill-[#F5B942]" aria-hidden="true" />
                    ))}
                  </div>
                  <span className="font-bold text-[#111111]">4.8</span>
                  <span className="text-[#6B6560]">· 6 Cities</span>
                </div>
                <div className="inline-flex items-center gap-1 text-[11px] font-medium text-[#26845B] pt-0.5">
                  <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                  Diet, allergen &amp; budget checks
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="flex justify-end mt-6 lg:mt-2">
          <button
            type="button"
            onClick={onScrollToDiscover}
            aria-label="Explore cuisines and restaurants below"
            className="w-11 h-11 rounded-full border border-[#DFCFC0] bg-white/85 hover:border-[#F36B43] hover:bg-[#F36B43] text-[#252525] hover:text-white flex items-center justify-center shadow-xs transition-colors"
          >
            <ArrowDown className="w-4 h-4" />
          </button>
        </div>
      </div>
    </section>
  );
}
