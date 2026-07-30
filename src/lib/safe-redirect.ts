const ENCODED_SEPARATOR = /%(?:2f|5c)/i;
const CONTROL_OR_BACKSLASH = /[\u0000-\u001f\u007f\\]/;

export function safeInternalRedirectPath(
  value: string | null | undefined,
  fallback = '/dashboard',
) {
  if (
    !value ||
    !value.startsWith('/') ||
    value.startsWith('//') ||
    CONTROL_OR_BACKSLASH.test(value) ||
    ENCODED_SEPARATOR.test(value)
  ) {
    return fallback;
  }

  try {
    const base = new URL('https://internal.invalid');
    const resolved = new URL(value, base);
    if (resolved.origin !== base.origin) return fallback;
    return `${resolved.pathname}${resolved.search}${resolved.hash}`;
  } catch {
    return fallback;
  }
}
