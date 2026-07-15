/** Normalize Indonesian / international phone to digits-only E.164 without leading +. */
export function normalizePhoneE164(input: string): string | null {
  let digits = input.replace(/\D/g, '');
  if (!digits) return null;

  if (digits.startsWith('0')) {
    digits = `62${digits.slice(1)}`;
  } else if (digits.startsWith('8') && digits.length >= 9 && digits.length <= 13) {
    digits = `62${digits}`;
  }

  if (digits.length < 10 || digits.length > 15) return null;
  return digits;
}

export function formatRp(amount: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(amount);
}

export function generatePairingCode(): string {
  return String(Math.floor(100000 + Math.random() * 900000));
}

export type TransactionDraft = {
  type: 'INCOME' | 'EXPENSE';
  amount: number;
  description: string;
  categoryId: string;
  categoryName: string;
  accountId: string;
  accountName: string;
  date: string; // ISO date YYYY-MM-DD
  confidence: number;
};

export type SessionDraft =
  | { kind: 'confirm_transaction'; draft: TransactionDraft }
  | { kind: 'clarify'; pendingText: string; question: string };
