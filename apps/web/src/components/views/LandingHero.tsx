'use client';

import { ArrowDown, Search, ShieldCheck, Sparkles, Star } from 'lucide-react';
import { useState } from 'react';
import type { AppView } from '../TopNav';
import { TwiggyLogoMark } from '../TwiggyLogo';

interface LandingHeroProps {
  cartItemCount: number;
  onNavigate: (view: AppView) => void;
  onOpenAuth: () => void;
  onAskGenie: (prompt?: string) => void;
  onScrollToDiscover: () => void;
}

const QUICK_PROMPTS = [
  'Spicy food under ₹300',
  'Jain-friendly meals',
  'Under ₹200',
  'Healthy options',
];

export function LandingHero({
  cartItemCount,
  onNavigate,
  onOpenAuth,
  onAskGenie,
  onScrollToDiscover,
}: LandingHeroProps) {
  const [craving, setCraving] = useState('');

  function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    onAskGenie(craving.trim() || undefined);
  }

  return (
    <section className="relative bg-[#241712] text-white overflow-hidden">
      {/* Subtle tonal culinary line-art background pattern echoing the editorial reference */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-[0.06]"
        style={{
          backgroundImage: `radial-gradient(circle at 18% 22%, #F36B43 0%, transparent 45%), radial-gradient(circle at 85% 80%, #F5B942 0%, transparent 42%)`,
        }}
      />
      <svg
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 w-full h-full opacity-[0.05]"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <pattern id="tg-culinary-bg" width="180" height="180" patternUnits="userSpaceOnUse">
            <circle cx="40" cy="44" r="24" stroke="#FFF8F1" strokeWidth="1.5" fill="none" />
            <path d="M22 44 H58" stroke="#FFF8F1" strokeWidth="1.2" />
            <path
              d="M120 35 C120 20 148 20 148 35 Z"
              stroke="#FFF8F1"
              strokeWidth="1.4"
              fill="none"
            />
            <path
              d="M105 128 Q135 104 155 128 Q135 152 105 128 Z"
              stroke="#FFF8F1"
              strokeWidth="1.4"
              fill="none"
            />
            <circle cx="48" cy="136" r="14" stroke="#FFF8F1" strokeWidth="1.3" fill="none" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#tg-culinary-bg)" />
      </svg>

      {/* Transparent Integrated Top Navigation (Reference Style) */}
      <header className="relative z-20 max-w-7xl mx-auto px-4 sm:px-6 lg:px-10 pt-5 pb-2 flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={() => onNavigate('home')}
          className="flex items-center gap-2.5 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F36B43] rounded-xl"
        >
          <TwiggyLogoMark className="w-9 h-9 rounded-xl shadow-sm shrink-0" />
          <span className="font-display text-lg sm:text-xl font-bold tracking-tight text-white">
            Twiggy Genie
          </span>
        </button>

        <nav aria-label="Landing navigation" className="hidden md:flex items-center gap-7 text-sm">
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className="font-semibold text-white"
          >
            Home
          </button>
          <button
            type="button"
            onClick={() => onNavigate('explore')}
            className="text-white/75 hover:text-white transition-colors"
          >
            Explore
          </button>
          <button
            type="button"
            onClick={() => onAskGenie()}
            className="text-white/75 hover:text-white transition-colors inline-flex items-center gap-1"
          >
            <Sparkles className="w-3.5 h-3.5 text-[#F36B43]" aria-hidden="true" />
            Ask Genie
          </button>
          <button
            type="button"
            onClick={() => onNavigate('orders')}
            className="text-white/75 hover:text-white transition-colors"
          >
            My Orders
          </button>
          <button
            type="button"
            onClick={() => onNavigate('favourites')}
            className="text-white/75 hover:text-white transition-colors"
          >
            Favourites
          </button>
        </nav>

        <div className="flex items-center gap-3 sm:gap-5 text-sm">
          <button
            type="button"
            onClick={() => onNavigate('cart')}
            className="text-white/85 hover:text-white font-medium transition-colors"
          >
            Cart ({cartItemCount})
          </button>
          <button
            type="button"
            onClick={onOpenAuth}
            className="rounded-full border border-white/75 hover:border-[#F36B43] hover:bg-[#F36B43] px-5 py-1.5 text-sm font-semibold text-white transition-colors"
          >
            Login
          </button>
        </div>
      </header>

      {/* Main 3-Column Editorial Hero Composition */}
      <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-10 pt-10 pb-14 lg:pt-12 lg:pb-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-6 items-center">
          {/* LEFT COLUMN: Massive Display Heading + Mission + Get Started CTA + AI Search */}
          <div className="lg:col-span-5 space-y-6">
            <h1 className="font-display text-5xl sm:text-6xl lg:text-[62px] font-extrabold tracking-tight leading-[1.04] text-white">
              Discover
              <br />
              food you&apos;ll
              <br />
              love.
            </h1>

            <p className="text-sm sm:text-[15px] text-white/78 leading-relaxed max-w-md">
              Explore delicious meals, find new favourites and let Genie personalize every order to
              your diet, allergens, and budget.
            </p>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={onOpenAuth}
                className="rounded-full bg-[#F36B43] hover:bg-[#E25B34] active:scale-[0.99] text-white font-bold px-7 py-3 text-sm shadow-lg shadow-[#F36B43]/30 transition-all"
              >
                Get Started
              </button>
              <button
                type="button"
                onClick={() => onAskGenie()}
                className="rounded-full bg-white/10 hover:bg-white/18 border border-white/20 text-white font-semibold px-5 py-3 text-sm inline-flex items-center gap-1.5 transition-colors"
              >
                <Sparkles className="w-4 h-4 text-[#F5B942]" aria-hidden="true" />
                Ask Genie
              </button>
            </div>

            {/* Compact AI Craving Search Bar */}
            <form onSubmit={handleSearch} className="pt-1 max-w-md space-y-2.5">
              <div className="flex items-center gap-2 rounded-full bg-white/10 focus-within:bg-white/15 border border-white/20 focus-within:border-[#F36B43] pl-4 pr-1.5 py-1.5 transition-colors">
                <Search className="w-4 h-4 text-[#F36B43] shrink-0" aria-hidden="true" />
                <input
                  type="text"
                  value={craving}
                  onChange={(e) => setCraving(e.target.value)}
                  placeholder="What are you craving today?"
                  aria-label="What are you craving today?"
                  className="flex-1 bg-transparent text-xs sm:text-sm text-white placeholder:text-white/55 focus:outline-none"
                />
                <button
                  type="submit"
                  className="rounded-full bg-[#F36B43] hover:bg-[#E25B34] text-white text-xs font-semibold px-3.5 py-1.5 transition-colors shrink-0"
                >
                  Go
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {QUICK_PROMPTS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => onAskGenie(q)}
                    className="rounded-full bg-white/8 hover:bg-white/16 border border-white/12 px-2.5 py-1 text-[11px] font-medium text-white/80 hover:text-white transition-colors"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </form>
          </div>

          {/* CENTER COLUMN: 5-Star Review Quote + Iconic Scalloped Stacked-Pill Dish Photo */}
          <div className="lg:col-span-4 flex flex-col items-center space-y-5">
            <div className="text-center space-y-1.5 max-w-xs">
              <div className="flex items-center justify-center gap-0.5 text-[#F5B942]">
                {Array.from({ length: 5 }).map((_, i) => (
                  <Star key={i} className="w-3.5 h-3.5 fill-[#F5B942]" aria-hidden="true" />
                ))}
              </div>
              <p className="text-xs sm:text-[13px] text-white/90 font-medium leading-snug">
                &ldquo;Ordered spicy veg biryani under ₹300 in 25 mins — zero peanuts, zero
                guesswork.&rdquo;
              </p>
            </div>

            <div className="relative w-full max-w-[310px] sm:max-w-[330px] aspect-[4/5]">
              <div className="w-full h-full rounded-3xl overflow-hidden border border-white/15 shadow-2xl shadow-black/40 bg-[#1B120E]">
                <img
                  src="/food/biryani.jpg"
                  alt="Aromatic saffron Hyderabadi biryani with caramelized onions and mint"
                  className="w-full h-full object-cover object-center"
                />
              </div>

              {/* Warm golden Genie spark accent */}
              <svg
                aria-hidden="true"
                viewBox="0 0 36 36"
                className="w-8 h-8 absolute -left-3 -bottom-2 text-[#F5B942] drop-shadow-md"
                fill="currentColor"
              >
                <path d="M18 2L21.5 13.2L33 16.5L21.5 19.8L18 31L14.5 19.8L3 16.5L14.5 13.2L18 2Z" />
              </svg>
            </div>
          </div>

          {/* RIGHT COLUMN: Secondary Cleanly Framed Food Photo + Community Rating Stack */}
          <div className="lg:col-span-3 flex flex-row lg:flex-col items-center lg:items-start justify-between gap-6">
            <div className="w-40 sm:w-48 lg:w-56 aspect-[4/5] shrink-0">
              <div className="w-full h-full rounded-2xl overflow-hidden border border-white/15 shadow-xl shadow-black/35 bg-[#1B120E]">
                <img
                  src="/food/north-indian.jpg"
                  alt="Creamy paneer tikka masala in a copper kadhai with naan and rice"
                  className="w-full h-full object-cover object-center"
                />
              </div>
            </div>

            <div className="space-y-3">
              {/* Stacked dish/cuisine circular thumbnails */}
              <div className="flex items-center -space-x-2.5">
                {[
                  '/food/dosa.jpg',
                  '/food/chinese.jpg',
                  '/food/street-food.jpg',
                  '/food/healthy.jpg',
                ].map((src, idx) => (
                  <img
                    key={src}
                    src={src}
                    alt={`Featured cuisine ${idx + 1}`}
                    className="w-10 h-10 rounded-full object-cover border-2 border-[#241712] shadow-sm"
                  />
                ))}
              </div>

              <div className="space-y-1">
                <p className="text-xs sm:text-sm font-semibold text-white">
                  120+ Verified Kitchens
                </p>
                <div className="flex items-center gap-1.5 text-xs">
                  <div className="flex items-center gap-0.5 text-[#F5B942]">
                    {Array.from({ length: 5 }).map((_, i) => (
                      <Star key={i} className="w-3.5 h-3.5 fill-[#F5B942]" aria-hidden="true" />
                    ))}
                  </div>
                  <span className="font-bold text-white">4.8</span>
                  <span className="text-white/60">· 6 Cities</span>
                </div>
                <div className="inline-flex items-center gap-1 text-[11px] text-[#5EEAD4] pt-0.5">
                  <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                  Diet, allergen &amp; budget checks
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Circular Down-Scroll Button anchored bottom-right */}
        <div className="flex justify-end mt-6 lg:mt-2">
          <button
            type="button"
            onClick={onScrollToDiscover}
            aria-label="Explore cuisines and restaurants below"
            className="w-11 h-11 rounded-full border border-white/35 hover:border-[#F36B43] hover:bg-[#F36B43] text-white flex items-center justify-center transition-colors"
          >
            <ArrowDown className="w-4 h-4" />
          </button>
        </div>
      </div>
    </section>
  );
}
