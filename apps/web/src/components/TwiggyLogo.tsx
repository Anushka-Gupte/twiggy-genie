'use client';

import { useId } from 'react';

interface TwiggyLogoMarkProps {
  className?: string;
}

/**
 * Custom Twiggy Genie brand emblem:
 * A minimalist culinary serving cloche crowned with a 4-point Genie spark
 * inside a warm saffron-orange squircle.
 */
export function TwiggyLogoMark({ className = 'w-9 h-9' }: TwiggyLogoMarkProps) {
  const gradId = useId();
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 40 40"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <defs>
        <linearGradient id={gradId} x1="4" y1="2" x2="36" y2="38" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FF7F56" />
          <stop offset="100%" stopColor="#E5562E" />
        </linearGradient>
      </defs>
      <rect width="40" height="40" rx="11" fill={`url(#${gradId})`} />
      <path
        d="M20 6.2L21.35 9.85L25 11.2L21.35 12.55L20 16.2L18.65 12.55L15 11.2L18.65 9.85L20 6.2Z"
        fill="#FFFFFF"
      />
      <circle cx="27.8" cy="10.2" r="1.35" fill="#FFF3EC" opacity="0.92" />
      <path
        d="M10.2 26.8C10.2 21.1 14.55 16.8 20 16.8C25.45 16.8 29.8 21.1 29.8 26.8"
        stroke="#FFFFFF"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <path
        d="M14.2 24.4C14.7 22 16.8 20.3 19.3 20"
        stroke="#FFE5D9"
        strokeWidth="1.6"
        strokeLinecap="round"
        opacity="0.9"
      />
      <path
        d="M7.5 29.5H32.5"
        stroke="#FFFFFF"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
    </svg>
  );
}
