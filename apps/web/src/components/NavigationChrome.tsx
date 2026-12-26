'use client';

import { AlertCircle, ArrowLeft, ChevronRight, RefreshCw } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';
import { sanitizeRedirectPath, useApp } from '@/context/AppContext';

export interface BreadcrumbItem {
  label: string;
  href?: string;
}

export function Breadcrumbs({ items }: { items: BreadcrumbItem[] }) {
  return (
    <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1.5 text-xs text-[#858585]">
      {items.map((item, idx) => {
        const isLast = idx === items.length - 1;
        return (
          <span key={`${item.label}-${idx}`} className="inline-flex items-center gap-1.5">
            {idx > 0 && <ChevronRight className="w-3.5 h-3.5 text-[#C5BCB3]" aria-hidden="true" />}
            {item.href && !isLast ? (
              <Link href={item.href} className="hover:text-[#F36B43] font-medium transition-colors">
                {item.label}
              </Link>
            ) : (
              <span className={isLast ? 'font-semibold text-[#252525]' : ''}>{item.label}</span>
            )}
          </span>
        );
      })}
    </nav>
  );
}

/**
 * Context-preserving Back button:
 * - Uses `router.back()` when the user navigated here from within the app (preserving previous
 *   filters/scroll/history) unless `forceFallback` is true (e.g., deterministic hierarchy back).
 * - Falls back cleanly to `fallbackHref` when the page is opened directly in a new tab/bookmark.
 */
export function SmartBackButton({
  label,
  fallbackHref,
  preferHistory = true,
}: {
  label: string;
  fallbackHref: string;
  preferHistory?: boolean;
}) {
  const router = useRouter();
  const { hasInAppHistory, previousPath } = useApp();

  function handleBack() {
    if (
      preferHistory &&
      hasInAppHistory &&
      previousPath &&
      !previousPath.startsWith('/login') &&
      !previousPath.startsWith('/signup')
    ) {
      router.back();
      return;
    }
    router.push(fallbackHref);
  }

  return (
    <button
      type="button"
      onClick={handleBack}
      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#6B6560] hover:text-[#252525] transition-colors"
    >
      <ArrowLeft className="w-4 h-4" aria-hidden="true" />
      {label}
    </button>
  );
}

/**
 * Wraps protected routes so unauthenticated visitors are redirected cleanly to
 * `/login?redirect=<intendedPath>` with zero redirect loops and no flash of private UI.
 */
export function ProtectedRoute({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { isAuthenticated, bootstrapping } = useApp();

  useEffect(() => {
    if (bootstrapping || isAuthenticated) return;
    const search = typeof window !== 'undefined' ? window.location.search : '';
    const intended = sanitizeRedirectPath(`${pathname || '/'}${search}`, '/');
    router.replace(`/login?redirect=${encodeURIComponent(intended)}`);
  }, [bootstrapping, isAuthenticated, pathname, router]);

  if (bootstrapping || !isAuthenticated) {
    return (
      <div className="max-w-5xl mx-auto px-4 py-16 text-center space-y-3">
        <div className="w-8 h-8 rounded-full border-2 border-[#F36B43] border-t-transparent animate-spin mx-auto" />
        <p className="text-sm text-[#6B6560]">
          {bootstrapping ? 'Checking your Twiggy Genie session...' : 'Redirecting to sign in...'}
        </p>
      </div>
    );
  }

  return <>{children}</>;
}

/**
 * Unified error/empty state panel so no page ever shows a blank or broken screen.
 */
export function ErrorStatePanel({
  title,
  message,
  primaryHref = '/',
  primaryLabel = 'Back to Home',
  onRetry,
}: {
  title: string;
  message: string;
  primaryHref?: string;
  primaryLabel?: string;
  onRetry?: () => void;
}) {
  return (
    <div className="max-w-xl mx-auto px-4 py-14">
      <div className="bg-white rounded-2xl border border-[#E9E2DA] p-8 text-center space-y-4 shadow-[0_6px_24px_rgba(37,37,37,0.04)]">
        <div className="w-12 h-12 rounded-2xl bg-red-50 text-red-600 flex items-center justify-center mx-auto">
          <AlertCircle className="w-6 h-6" />
        </div>
        <div className="space-y-1">
          <h1 className="font-display text-xl font-bold text-[#252525]">{title}</h1>
          <p className="text-sm text-[#6B6560]">{message}</p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#F36B43] hover:bg-[#E25B34] text-white px-5 py-2 text-xs font-semibold transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Try again
            </button>
          )}
          <Link
            href={primaryHref}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#252525] hover:bg-[#3A3532] text-white px-5 py-2 text-xs font-semibold transition-colors"
          >
            {primaryLabel}
          </Link>
        </div>
      </div>
    </div>
  );
}
