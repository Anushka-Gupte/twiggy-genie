export function sanitizeRedirectPath(
  raw: string | null | undefined,
  fallback = '/',
): string {
  if (!raw || typeof raw !== 'string') return fallback;
  if (!raw.startsWith('/') || raw.startsWith('//')) return fallback;
  if (raw.startsWith('/login') || raw.startsWith('/signup')) return fallback;
  return raw;
}
