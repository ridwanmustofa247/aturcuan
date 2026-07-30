export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;

export type PasswordStrength = 'weak' | 'medium' | 'strong';

export type PasswordStrengthResult = {
  level: PasswordStrength;
  label: string;
  score: number;
  checks: {
    minLength: boolean;
    uppercase: boolean;
    lowercase: boolean;
    number: boolean;
    special: boolean;
    longEnough: boolean;
  };
};

/**
 * Password must be at least 8 chars and include uppercase, digit, and special character.
 */
export function getPasswordPolicyError(password: string): string | null {
  if (!password || password.length < PASSWORD_MIN_LENGTH) {
    return `Password minimal ${PASSWORD_MIN_LENGTH} karakter`;
  }
  if (password.length > PASSWORD_MAX_LENGTH) {
    return `Password maksimal ${PASSWORD_MAX_LENGTH} karakter`;
  }
  if (!/[A-Z]/.test(password)) {
    return 'Password harus mengandung huruf kapital';
  }
  if (!/[0-9]/.test(password)) {
    return 'Password harus mengandung angka';
  }
  if (!/[^A-Za-z0-9]/.test(password)) {
    return 'Password harus mengandung karakter khusus (mis. !@#$%)';
  }
  return null;
}

export function isPasswordPolicyValid(password: string): boolean {
  return getPasswordPolicyError(password) === null;
}

export function getPasswordStrength(password: string): PasswordStrengthResult | null {
  if (!password) return null;

  const checks = {
    minLength: password.length >= PASSWORD_MIN_LENGTH,
    uppercase: /[A-Z]/.test(password),
    lowercase: /[a-z]/.test(password),
    number: /[0-9]/.test(password),
    special: /[^A-Za-z0-9]/.test(password),
    longEnough: password.length >= 12,
  };

  const requiredMet =
    checks.minLength && checks.uppercase && checks.number && checks.special;

  let level: PasswordStrength;
  if (!requiredMet) {
    level = 'weak';
  } else if (checks.lowercase && checks.longEnough) {
    level = 'strong';
  } else {
    level = 'medium';
  }

  const score = Object.values(checks).filter(Boolean).length;

  return {
    level,
    label: level === 'weak' ? 'Lemah' : level === 'medium' ? 'Medium' : 'Kuat',
    score,
    checks,
  };
}
