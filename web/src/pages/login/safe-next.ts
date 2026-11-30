/**
 * Where to go after signing in: `?next=` when it is a path on this site,
 * otherwise the home page. Never an absolute or protocol-relative URL
 * (`//evil.example`), so the login page cannot be used as an open redirect.
 */
export function safeNext(next: string | null): string {
  if (!next || !next.startsWith('/') || next.startsWith('//') || next.startsWith('/\\')) return '/';
  if (next.startsWith('/login')) return '/';
  return next;
}
