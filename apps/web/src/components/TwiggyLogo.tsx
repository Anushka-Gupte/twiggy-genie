'use client';

interface TwiggyLogoMarkProps {
  className?: string;
}

/**
 * Twiggy Genie custom chef-and-cloche logo mark.
 */
export function TwiggyLogoMark({ className = 'w-10 h-10' }: TwiggyLogoMarkProps) {
  return (
    <img
      src="/twiggy-logo.png?v=2"
      alt="Twiggy Genie logo"
      width={44}
      height={44}
      className={`object-contain select-none ${className}`}
    />
  );
}
