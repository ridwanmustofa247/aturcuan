/** Shared NextAuth secret resolution (auth, middleware, token helpers). */
let cachedSecret: string | undefined;

export function resolveNextAuthSecret(): string {
  if (cachedSecret !== undefined) return cachedSecret;

  const secret = process.env.NEXTAUTH_SECRET?.trim();
  if (secret) {
    const looksPlaceholder = /(change|replace|example|ganti|dev-only|your-secret)/i.test(secret);
    if (process.env.NODE_ENV === 'production' && (secret.length < 32 || looksPlaceholder)) {
      throw new Error(
        'NEXTAUTH_SECRET production harus acak, minimal 32 karakter, dan bukan placeholder',
      );
    }
    cachedSecret = secret;
    return cachedSecret;
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error('NEXTAUTH_SECRET harus di-set di production');
  }
  console.warn(
    '[auth] NEXTAUTH_SECRET belum di-set. Menggunakan secret development yang tidak aman.'
  );
  cachedSecret = 'aturcuan-dev-only-secret-not-for-production';
  return cachedSecret;
}
