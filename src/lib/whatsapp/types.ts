import crypto from 'crypto';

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
  // 8 digits → ~26.5 bits entropy (vs ~20 bits for 6 digits)
  return String(crypto.randomInt(10_000_000, 100_000_000));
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

export type FinanceAction =
  | { kind: 'create_transaction'; draft: TransactionDraft }
  | {
      kind: 'update_transaction';
      transactionId: string;
      amount?: number;
      description?: string;
      date?: string;
    }
  | { kind: 'delete_transaction'; transactionId: string }
  | {
      kind: 'create_transfer';
      amount: number;
      fromAccountId: string;
      fromAccountName: string;
      toAccountId: string;
      toAccountName: string;
      description?: string;
      date: string;
    }
  | { kind: 'delete_transfer'; transferId: string }
  | { kind: 'create_account'; name: string; accountType: string; initialBalance: number }
  | { kind: 'update_account'; accountId: string; name?: string; accountType?: string }
  | { kind: 'delete_account'; accountId: string }
  | { kind: 'create_category'; name: string; categoryType: 'INCOME' | 'EXPENSE' }
  | { kind: 'update_category'; categoryId: string; name: string }
  | { kind: 'delete_category'; categoryId: string }
  | { kind: 'create_pocket'; name: string; accountId: string; accountName: string }
  | { kind: 'update_pocket'; pocketId: string; name?: string; accountId?: string; accountName?: string }
  | { kind: 'delete_pocket'; pocketId: string }
  | { kind: 'create_contact'; name: string; phone?: string; notes?: string }
  | { kind: 'update_contact'; contactId: string; name?: string; phone?: string; notes?: string }
  | { kind: 'delete_contact'; contactId: string }
  | {
      kind: 'create_debt';
      debtType: 'UTANG' | 'PIUTANG';
      contactId: string;
      contactName: string;
      accountId: string;
      accountName: string;
      amount: number;
      title: string;
      issueDate: string;
      dueDate?: string;
    }
  | { kind: 'update_debt'; debtId: string; title?: string; dueDate?: string }
  | { kind: 'delete_debt'; debtId: string }
  | {
      kind: 'record_debt_payment';
      debtId: string;
      amount?: number;
      settleRemaining: boolean;
      accountId: string;
      accountName: string;
      date: string;
    }
  | { kind: 'delete_debt_payment'; debtId: string; paymentId: string }
  | { kind: 'create_customer'; name: string; email?: string; phone?: string; address?: string }
  | { kind: 'update_customer'; customerId: string; name?: string; email?: string; phone?: string; address?: string }
  | { kind: 'delete_customer'; customerId: string }
  | { kind: 'create_product'; name: string; unitPrice: number; sku?: string; unit?: string }
  | { kind: 'update_product'; productId: string; name?: string; unitPrice?: number; sku?: string; unit?: string }
  | { kind: 'delete_product'; productId: string }
  | {
      kind: 'create_invoice';
      customerId: string;
      customerName: string;
      issueDate: string;
      dueDate: string;
      items: Array<{ productId?: string; productName: string; quantity: number; unitPrice: number }>;
    }
  | {
      kind: 'update_invoice';
      invoiceId: string;
      version: number;
      customerId: string;
      issueDate: string;
      dueDate: string;
      items: Array<{ productId?: string; productName: string; quantity: number; unitPrice: number }>;
    }
  | { kind: 'delete_invoice'; invoiceId: string; version: number }
  | { kind: 'issue_invoice'; invoiceId: string; version: number }
  | { kind: 'cancel_invoice'; invoiceId: string; version: number }
  | {
      kind: 'record_invoice_payment';
      invoiceId: string;
      version: number;
      amount: number;
      accountId: string;
      accountName: string;
      paymentDate: string;
      idempotencyKey: string;
    }
  | { kind: 'delete_invoice_payment'; invoiceId: string; paymentId: string; version: number }
  | { kind: 'send_invoice_email'; invoiceId: string }
  | {
      kind: 'create_employee';
      name: string;
      payRateType: 'MONTHLY' | 'DAILY' | 'HOURLY';
      rateAmount: number;
      phone?: string;
      roleTitle?: string;
    }
  | {
      kind: 'update_employee';
      employeeId: string;
      name?: string;
      payRateType?: 'MONTHLY' | 'DAILY' | 'HOURLY';
      rateAmount?: number;
      status?: 'ACTIVE' | 'INACTIVE';
    }
  | { kind: 'delete_employee'; employeeId: string }
  | {
      kind: 'upsert_attendance';
      employeeId: string;
      employeeName: string;
      date: string;
      status: 'PRESENT' | 'ABSENT' | 'LATE' | 'LEAVE' | 'SICK';
      hoursWorked?: number;
    }
  | {
      kind: 'clear_attendance';
      employeeId: string;
      employeeName: string;
      date: string;
    }
  | { kind: 'create_payroll_run'; period: string; payDate: string }
  | {
      kind: 'pay_payroll_run';
      payrollRunId: string;
      period: string;
      accountId: string;
      accountName: string;
      payDate: string;
    }
  | { kind: 'delete_payroll_run'; payrollRunId: string; period: string }
  | { kind: 'execute_recommendation'; index: number }
  | { kind: 'execute_all_recommendations' };

export type SessionDraft =
  | { kind: 'confirm_transaction'; draft: TransactionDraft }
  | { kind: 'confirm_action'; action: FinanceAction; messageId?: string | null }
  | { kind: 'otp_delete'; action: FinanceAction; messageId?: string | null }
  | { kind: 'clarify'; pendingText: string; question: string };
