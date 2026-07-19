export type AiParseResult = {
  intent:
    | 'create_transaction'
    | 'update_transaction'
    | 'delete_transaction'
    | 'account_balances'
    | 'recent_transactions'
    | 'create_transfer'
    | 'list_transfers'
    | 'delete_transfer'
    | 'list_categories'
    | 'list_pockets'
    | 'detail_account' | 'create_account' | 'update_account' | 'delete_account'
    | 'detail_category' | 'create_category' | 'update_category' | 'delete_category'
    | 'detail_pocket' | 'create_pocket' | 'update_pocket' | 'delete_pocket'
    | 'transfer_recommendations'
    | 'execute_recommendation'
    | 'execute_all_recommendations'
    | 'list_contacts' | 'detail_contact' | 'create_contact' | 'update_contact' | 'delete_contact'
    | 'list_debts' | 'detail_debt' | 'create_debt' | 'update_debt' | 'delete_debt'
    | 'record_debt_payment' | 'settle_debt' | 'delete_debt_payment'
    | 'list_customers' | 'detail_customer' | 'create_customer' | 'update_customer' | 'delete_customer'
    | 'list_products' | 'detail_product' | 'create_product' | 'update_product' | 'delete_product'
    | 'list_invoices' | 'detail_invoice' | 'create_invoice' | 'update_invoice' | 'delete_invoice'
    | 'issue_invoice' | 'cancel_invoice' | 'record_invoice_payment'
    | 'delete_invoice_payment' | 'send_invoice_email'
    | 'list_employees' | 'detail_employee' | 'create_employee' | 'update_employee' | 'delete_employee'
    | 'list_attendance' | 'upsert_attendance' | 'clear_attendance'
    | 'list_payroll_runs' | 'detail_payroll_run' | 'create_payroll_run'
    | 'pay_payroll_run' | 'delete_payroll_run'
    | 'dashboard_summary' | 'cash_flow_report' | 'profit_loss_report'
    | 'debt_report' | 'invoice_report' | 'payroll_report'
    | 'web_only'
    | 'summary'
    | 'help'
    | 'confirm'
    | 'cancel'
    | 'unknown';
  type?: 'INCOME' | 'EXPENSE';
  amount?: number;
  description?: string;
  categoryHint?: string;
  reference?: string;
  fromAccount?: string;
  toAccount?: string;
  recommendationIndex?: number;
  date?: string | null;
  dueDate?: string | null;
  name?: string;
  email?: string;
  phone?: string;
  address?: string;
  account?: string;
  accountType?: string;
  debtType?: 'UTANG' | 'PIUTANG';
  items?: Array<{ name: string; quantity: number; unitPrice: number }>;
  period?: string;
  page?: number;
  payRateType?: 'MONTHLY' | 'DAILY' | 'HOURLY';
  attendanceStatus?: 'PRESENT' | 'ABSENT' | 'LATE' | 'LEAVE' | 'SICK' | 'CLEAR';
  employeeStatus?: 'ACTIVE' | 'INACTIVE';
  hoursWorked?: number;
  confidence: number;
  clarifyQuestion?: string | null;
};

const SYSTEM_PROMPT = `You are AturCuan finance assistant for Indonesian UMKM WhatsApp users.
Extract structured intent from Bahasa Indonesia (and informal slang). Reply ONLY with JSON, no markdown.

Schema:
{
  "intent": "create_transaction" | "update_transaction" | "delete_transaction" | "account_balances" | "recent_transactions" | "create_transfer" | "list_transfers" | "delete_transfer" | "list_categories" | "list_pockets" | "detail_account" | "create_account" | "update_account" | "delete_account" | "detail_category" | "create_category" | "update_category" | "delete_category" | "detail_pocket" | "create_pocket" | "update_pocket" | "delete_pocket" | "transfer_recommendations" | "execute_recommendation" | "execute_all_recommendations" | "list_contacts" | "detail_contact" | "create_contact" | "update_contact" | "delete_contact" | "list_debts" | "detail_debt" | "create_debt" | "update_debt" | "delete_debt" | "record_debt_payment" | "settle_debt" | "delete_debt_payment" | "list_customers" | "detail_customer" | "create_customer" | "update_customer" | "delete_customer" | "list_products" | "detail_product" | "create_product" | "update_product" | "delete_product" | "list_invoices" | "detail_invoice" | "create_invoice" | "update_invoice" | "delete_invoice" | "issue_invoice" | "cancel_invoice" | "record_invoice_payment" | "delete_invoice_payment" | "send_invoice_email" | "list_employees" | "detail_employee" | "create_employee" | "update_employee" | "delete_employee" | "list_attendance" | "upsert_attendance" | "clear_attendance" | "list_payroll_runs" | "detail_payroll_run" | "create_payroll_run" | "pay_payroll_run" | "delete_payroll_run" | "dashboard_summary" | "cash_flow_report" | "profit_loss_report" | "debt_report" | "invoice_report" | "payroll_report" | "web_only" | "summary" | "help" | "confirm" | "cancel" | "unknown",
  "type": "INCOME" | "EXPENSE" | null,
  "amount": number | null,
  "description": string | null,
  "categoryHint": string | null,
  "reference": string | null,
  "fromAccount": string | null,
  "toAccount": string | null,
  "recommendationIndex": number | null,
  "date": "YYYY-MM-DD" | null,
  "dueDate": "YYYY-MM-DD" | null,
  "name": string | null,
  "email": string | null,
  "phone": string | null,
  "address": string | null,
  "account": string | null,
  "accountType": "CASH" | "BANK" | "EWALLET" | null,
  "debtType": "UTANG" | "PIUTANG" | null,
  "items": [{"name": string, "quantity": number, "unitPrice": number}] | null,
  "period": "YYYY-MM" | null,
  "page": number | null,
  "payRateType": "MONTHLY" | "DAILY" | "HOURLY" | null,
  "attendanceStatus": "PRESENT" | "ABSENT" | "LATE" | "LEAVE" | "SICK" | "CLEAR" | null,
  "employeeStatus": "ACTIVE" | "INACTIVE" | null,
  "hoursWorked": number | null,
  "confidence": 0-1,
  "clarifyQuestion": string | null
}

Rules:
- Amounts: "75rb"=75000, "1.5jt"/ "1,5jt"=1500000, "50k"=50000. Always IDR integer.
- Pemasukan/penjualan/terima = INCOME; beli/bayar/keluar/pengeluaran = EXPENSE.
- Short yes replies (ya, y, iya, ok, setuju, betul) → intent confirm.
- No / batal / cancel → intent cancel.
- "saldo" → account_balances; "ringkas"/"laporan bulan ini" → summary.
- "transaksi terakhir" → recent_transactions.
- For create_transaction, extract account when user names a rekening: "ke BCA", "dari Kas", "rekening Mandiri", "di BCA". Put the name in "account"; strip it from description.
- Transfer antar rekening: extract amount, fromAccount, and toAccount.
- Edit/hapus transaksi or transfer requires an explicit id/reference.
- Operational nouns: kontak and utang/piutang use debts intents; pelanggan, produk, and invoice use invoicing intents.
- For debt/payment commands extract debtType, name/contact, amount, account, dueDate, and explicit ID reference.
- For invoice creation extract customer name and every item into items. "Kopi 2 x 20rb" means quantity 2 and unitPrice 20000.
- Employee, attendance, and payroll commands must use their dedicated intents. Extract explicit employee name/ID, date, attendanceStatus, payRateType, amount, account, and period.
- Reports: dashboard summary, cash flow, profit/loss, debts, invoices, and payroll use dedicated report intents and period YYYY-MM.
- Company, member, security, subscription/billing, and settings changes are web_only. Accounts, categories, and allocation pockets support CRUD.
- Never treat IDs or dates as monetary amounts. Update/delete/detail/payment operations require explicit IDs.
- "cek saran transfer" and "jalankan saran N"/"jalankan semua saran" use recommendation intents.
- bantuan / help → intent help.
- If amount or type missing for a transaction, intent create_transaction with lower confidence and ask clarifyQuestion in Indonesian.
- description: short clean phrase.
- categoryHint: short Indonesian category guess e.g. "BBM", "Makanan", "Penjualan".
- Do not invent amounts.`;

const INDONESIAN_MONTHS: Record<string, number> = {
  januari: 1, februari: 2, maret: 3, april: 4, mei: 5, juni: 6,
  juli: 7, agustus: 8, september: 9, oktober: 10, november: 11, desember: 12,
};

export function parseIndonesianPeriod(text: string, now = new Date()): string | undefined {
  const explicit = text.match(/\b(20\d{2})-(0[1-9]|1[0-2])\b/);
  if (explicit) return `${explicit[1]}-${explicit[2]}`;
  const lower = text.toLowerCase();
  if (/\bbulan ini\b/.test(lower)) {
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  }
  if (/\bbulan (?:lalu|kemarin)\b/.test(lower)) {
    const previous = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    return `${previous.getFullYear()}-${String(previous.getMonth() + 1).padStart(2, '0')}`;
  }
  for (const [name, month] of Object.entries(INDONESIAN_MONTHS)) {
    const match = lower.match(new RegExp(`\\b${name}\\s+(20\\d{2})\\b`));
    if (match) return `${match[1]}-${String(month).padStart(2, '0')}`;
  }
  return undefined;
}

function parseNaturalDate(text: string, now = new Date()): string | undefined {
  const explicit = text.match(/\b(20\d{2}-\d{2}-\d{2})\b/)?.[1];
  if (explicit) return explicit;
  const date = new Date(now);
  if (/\bkemarin\b/i.test(text)) date.setDate(date.getDate() - 1);
  else if (!/\bhari ini\b/i.test(text)) return undefined;
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function extractReference(text: string): string | undefined {
  const marked = text.match(/\b(?:id|ref|referensi)\s*[:#]?\s*([a-z0-9_-]{5,})\b/i);
  if (marked) return marked[1];
  const afterNoun = text.match(/\b(?:transaksi|transfer|rekening|akun|kategori|kantong|kontak|utang|piutang|pelanggan|produk|invoice|pembayaran)\s+([a-z0-9][a-z0-9_/-]{3,})\b/i);
  return afterNoun?.[1];
}

function operationalFields(text: string) {
  const dueDate = text.match(/\b(?:jatuh tempo|tempo)\s+(\d{4}-\d{2}-\d{2})\b/i)?.[1] || null;
  const email = text.match(/\bemail\s+([^\s,;]+@[^\s,;]+)\b/i)?.[1];
  const phone = text.match(/\b(?:telepon|telp|hp)\s+([+\d][\d -]{7,})/i)?.[1]?.trim();
  const accountMatches = [...text.matchAll(/\b(?:dari|ke|rekening)\s+(.+?)(?=\s+(?:dari|ke|rekening|jatuh tempo|tanggal|tgl|catatan)\b|$)/gi)];
  const account = accountMatches.at(-1)?.[1]?.trim();
  return { dueDate, email, phone, account };
}

/** Rekening hint on create_transaction: "rekening BCA", "dari Kas", "ke Mandiri", "di BCA". */
export function extractTransactionAccount(text: string): string | undefined {
  const withoutDate = text.replace(/\s+(?:tanggal|tgl)\s+\d{4}-\d{2}-\d{2}\s*$/i, '').trim();
  const explicit = withoutDate.match(/\b(?:rekening|akun)\s+(.+)$/i);
  if (explicit?.[1]?.trim()) return explicit[1].trim();
  const dari = withoutDate.match(/\bdari\s+(.+)$/i);
  if (dari?.[1]?.trim()) return dari[1].trim();
  const keDi = withoutDate.match(/\b(?:ke|di)\s+(.+)$/i);
  if (keDi?.[1]?.trim()) return keDi[1].trim();
  return undefined;
}

function stripTransactionAccount(text: string, account?: string): string {
  let out = text.replace(/\s+(?:tanggal|tgl)\s+\d{4}-\d{2}-\d{2}\s*$/i, '').trim();
  if (account) {
    const escaped = account.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    out = out.replace(new RegExp(`\\b(?:rekening|akun|dari|ke|di)\\s+${escaped}\\s*$`, 'i'), '').trim();
  } else {
    out = out
      .replace(/\b(?:rekening|akun)\s+.+$/i, '')
      .replace(/\b(?:dari|ke|di)\s+.+$/i, '')
      .trim();
  }
  return out;
}

export function parseInvoiceItems(text: string) {
  const marker = text.match(/\bitems?\s+(.+)$/i)?.[1];
  if (!marker) return [];
  return marker.split(/\s*(?:,|;|\bdan\b)\s*/i).map((part) => {
    const match = part.trim().match(/^(.+?)\s+(\d+(?:[.,]\d+)?)\s*x\s*(\d+(?:[.,]\d+)?\s*(?:rb|ribu|jt|juta|k)?)/i);
    if (!match) return null;
    return {
      name: match[1].trim(),
      quantity: Number(match[2].replace(',', '.')),
      unitPrice: parseIndonesianAmount(match[3]) || 0,
    };
  }).filter((item): item is { name: string; quantity: number; unitPrice: number } =>
    !!item && item.quantity > 0 && item.unitPrice > 0
  );
}

export function heuristicParseFinanceMessage(text: string): AiParseResult | null {
  const t = text.trim().toLowerCase();
  if (!t) return null;

  if (/^(ya+|iya+|ok+|oke|betul|setuju|y)$/i.test(t)) {
    return { intent: 'confirm', confidence: 1 };
  }
  if (/^(batal|cancel|tidak|ga|gak|engga|no)$/i.test(t)) {
    return { intent: 'cancel', confidence: 1 };
  }
  if (/\b(bantuan|help|menu)\b/i.test(t) || t === '?') {
    return { intent: 'help', confidence: 1 };
  }
  if (/^(saldo|cek saldo|saldo rekening|daftar saldo|daftar rekening|lihat rekening)$/i.test(t)) {
    return { intent: 'account_balances', confidence: 1 };
  }
  const detailResource = t.match(/^(?:detail|lihat|cek)\s+(rekening|akun|kategori|kantong)\s+(?:id\s*)?([a-z0-9_-]{4,})$/i);
  if (detailResource) {
    const intents = {
      rekening: 'detail_account',
      akun: 'detail_account',
      kategori: 'detail_category',
      kantong: 'detail_pocket',
    } as const;
    return { intent: intents[detailResource[1] as keyof typeof intents], reference: detailResource[2], confidence: 1 };
  }
  const createAccount = text.match(/^(?:tambah|buat)\s+(?:rekening|akun)\s+(.+?)(?:\s+tipe\s+(tunai|cash|bank|e-?wallet|dompet digital))?(?:\s+saldo(?:\s+awal)?\s+(\d+(?:[.,]\d+)?\s*(?:rb|ribu|jt|juta|k)?))?$/i);
  if (createAccount) {
    const type = (createAccount[2] || 'bank').toLowerCase();
    return {
      intent: 'create_account',
      name: createAccount[1].trim(),
      accountType: /tunai|cash/.test(type) ? 'CASH' : /wallet|dompet/.test(type) ? 'EWALLET' : 'BANK',
      amount: createAccount[3] ? parseIndonesianAmount(createAccount[3]) || 0 : 0,
      confidence: 1,
    };
  }
  const mutateResource = t.match(/^(ubah|edit|hapus|delete)\s+(rekening|akun|kategori|kantong)\s+(?:id\s*)?([a-z0-9_-]{4,})(?:\s+(?:nama\s+)?(.+))?$/i);
  if (mutateResource) {
    const deleting = /hapus|delete/.test(mutateResource[1]);
    const noun = mutateResource[2];
    const intent = noun === 'kategori'
      ? (deleting ? 'delete_category' : 'update_category')
      : noun === 'kantong'
        ? (deleting ? 'delete_pocket' : 'update_pocket')
        : (deleting ? 'delete_account' : 'update_account');
    return {
      intent,
      reference: mutateResource[3],
      name: deleting ? undefined : mutateResource[4]?.trim(),
      confidence: 1,
      clarifyQuestion: !deleting && !mutateResource[4] ? 'Sebutkan nama baru.' : null,
    } as AiParseResult;
  }
  const createCategory = text.match(/^(?:tambah|buat)\s+kategori\s+(.+?)\s+(pemasukan|pengeluaran|masuk|keluar)$/i);
  if (createCategory) {
    return {
      intent: 'create_category',
      name: createCategory[1].trim(),
      type: /pemasukan|masuk/.test(createCategory[2].toLowerCase()) ? 'INCOME' : 'EXPENSE',
      confidence: 1,
    };
  }
  const createPocket = text.match(/^(?:tambah|buat)\s+kantong\s+(.+?)\s+(?:di|ke|rekening)\s+(.+)$/i);
  if (createPocket) {
    return { intent: 'create_pocket', name: createPocket[1].trim(), account: createPocket[2].trim(), confidence: 1 };
  }
  if (
    /\b(?:ubah|edit|hapus|tambah|buat|atur|ganti|reset|kelola|nonaktifkan|pengaturan)\b.*\b(?:perusahaan|workspace|anggota|member|keamanan|password|otp|langganan|billing)\b/i.test(t) ||
    /^(?:pengaturan|settings?|langganan|billing|keamanan|anggota|member)$/i.test(t)
  ) {
    return {
      intent: 'web_only',
      confidence: 1,
      clarifyQuestion: 'Pengaturan perusahaan, anggota, keamanan, dan langganan hanya tersedia di web AturCuan.',
    };
  }
  const page = Math.max(1, Number(t.match(/\b(?:page|halaman)\s+(\d+)\b/i)?.[1] || 1));
  const period = parseIndonesianPeriod(t);
  if (/\b(?:laporan\s+)?(?:laba\s*rugi|rugi\s*laba)\b/i.test(t)) {
    return { intent: 'profit_loss_report', period, page, confidence: 1 };
  }
  if (/\b(?:laporan\s+)?arus\s+kas\b/i.test(t)) {
    return { intent: 'cash_flow_report', period, page, confidence: 1 };
  }
  if (/\b(?:ringkasan|laporan|rekap)\s+(?:utang|piutang|utang\s*piutang)\b/i.test(t)) {
    return { intent: 'debt_report', period, page, confidence: 1 };
  }
  if (/\b(?:ringkasan|laporan|rekap)\s+invoice\b/i.test(t) || /\binvoice\s+(?:belum\s+lunas|terutang|outstanding)\b/i.test(t)) {
    return { intent: 'invoice_report', period, page, description: 'unpaid', confidence: 1 };
  }
  if (/\b(?:laporan|ringkasan|rekap)\s+(?:payroll|gaji|gajian)\b/i.test(t)) {
    return { intent: 'payroll_report', period, page, confidence: 1 };
  }
  if (/\b(?:ringkasan|laporan)\s+(?:dashboard|usaha|keuangan)\b/i.test(t)) {
    return { intent: 'dashboard_summary', period, confidence: 1 };
  }

  if (/^(?:daftar|lihat)\s+karyawan(?:\s+(?:page|halaman)\s+\d+)?$/i.test(t)) {
    return { intent: 'list_employees', page, confidence: 1 };
  }
  const employeeDetail = t.match(/^(?:detail|lihat|cek)\s+karyawan\s+(?:id\s*)?([a-z0-9_-]{4,})$/i);
  if (employeeDetail) {
    return { intent: 'detail_employee', reference: employeeDetail[1], confidence: 1 };
  }
  const createEmployee = text.match(
    /^(?:tambah|buat)\s+karyawan\s+(.+?)\s+gaji\s+(bulanan|harian|(?:per\s+)?jam)\s+(\d+(?:[.,]\d+)?\s*(?:rb|ribu|jt|juta|k)?)(?:\s|$)/i
  );
  if (createEmployee) {
    const rateMap = { bulanan: 'MONTHLY', harian: 'DAILY', 'per jam': 'HOURLY', jam: 'HOURLY' } as const;
    const rateLabel = createEmployee[2].toLowerCase() as keyof typeof rateMap;
    return {
      intent: 'create_employee',
      name: createEmployee[1].trim(),
      payRateType: rateMap[rateLabel],
      amount: parseIndonesianAmount(createEmployee[3]) || undefined,
      phone: text.match(/\b(?:telepon|telp|hp)\s+([+\d][\d -]{7,})/i)?.[1]?.trim(),
      description: text.match(/\b(?:jabatan|posisi)\s+(.+?)(?=\s+(?:telepon|telp|hp)\b|$)/i)?.[1]?.trim(),
      confidence: 0.99,
    };
  }
  const mutateEmployee = text.match(/^(edit|ubah|update|hapus)\s+karyawan\s+(?:id\s*)?([a-z0-9_-]{4,})(?:\s+(.+))?$/i);
  if (mutateEmployee) {
    if (mutateEmployee[1].toLowerCase() === 'hapus') {
      return { intent: 'delete_employee', reference: mutateEmployee[2], confidence: 1 };
    }
    const changes = mutateEmployee[3] || '';
    const rate = changes.match(/\bgaji\s+(bulanan|harian|(?:per\s+)?jam)\s+(\d+(?:[.,]\d+)?\s*(?:rb|ribu|jt|juta|k)?)/i);
    const rateMap = { bulanan: 'MONTHLY', harian: 'DAILY', 'per jam': 'HOURLY', jam: 'HOURLY' } as const;
    const status = changes.match(/\b(?:status\s+)?(aktif|nonaktif)\b/i)?.[1]?.toLowerCase();
    return {
      intent: 'update_employee',
      reference: mutateEmployee[2],
      name: changes.match(/\bnama\s+(.+?)(?=\s+(?:gaji|status)\b|$)/i)?.[1]?.trim(),
      payRateType: rate ? rateMap[rate[1].toLowerCase() as keyof typeof rateMap] : undefined,
      amount: rate ? parseIndonesianAmount(rate[2]) || undefined : undefined,
      employeeStatus: status ? (status === 'aktif' ? 'ACTIVE' : 'INACTIVE') : undefined,
      confidence: 0.99,
    };
  }

  if (/^(?:daftar|lihat|rekap)\s+absensi?/i.test(t)) {
    return { intent: 'list_attendance', period, date: parseNaturalDate(t) || null, page, confidence: 1 };
  }
  const attendance = text.match(/^(?:absen|catat\s+absen(?:si)?)\s+(.+?)\s+(hadir|tidak\s+hadir|alpa|telat|terlambat|izin|sakit)(?:\s+(.+))?$/i);
  if (attendance) {
    const statusMap = {
      hadir: 'PRESENT', 'tidak hadir': 'ABSENT', alpa: 'ABSENT',
      telat: 'LATE', terlambat: 'LATE', izin: 'LEAVE', sakit: 'SICK',
    } as const;
    const tail = attendance[3] || '';
    const date = parseNaturalDate(tail);
    return {
      intent: 'upsert_attendance',
      name: attendance[1].trim(),
      attendanceStatus: statusMap[attendance[2].toLowerCase() as keyof typeof statusMap],
      date: date || null,
      hoursWorked: Number(tail.match(/\b(\d+(?:[.,]\d+)?)\s*jam\b/i)?.[1]?.replace(',', '.')) || undefined,
      confidence: date ? 1 : 0.55,
      clarifyQuestion: date ? null : 'Sebutkan tanggal absensi, misalnya "hari ini" atau "2026-07-18".',
    };
  }
  const clearAttendance = text.match(/^(?:hapus|kosongkan|clear)\s+absensi?\s+(.+?)\s+(hari\s+ini|kemarin|20\d{2}-\d{2}-\d{2})$/i);
  if (clearAttendance) {
    return {
      intent: 'clear_attendance',
      name: clearAttendance[1].trim(),
      date: parseNaturalDate(clearAttendance[2]) || null,
      confidence: 1,
    };
  }

  if (/^(?:daftar|lihat)\s+(?:payroll|gajian)(?:\s+(?:page|halaman)\s+\d+)?$/i.test(t)) {
    return { intent: 'list_payroll_runs', page, confidence: 1 };
  }
  const payrollDetail = t.match(/^(?:detail|lihat|cek)\s+(?:payroll|gajian)\s+(?:id\s*)?([a-z0-9_-]{4,})$/i);
  if (payrollDetail) return { intent: 'detail_payroll_run', reference: payrollDetail[1], confidence: 1 };
  if (/^(?:buat|proses)\s+(?:payroll|gajian)\b/i.test(t)) {
    return {
      intent: 'create_payroll_run',
      period,
      confidence: period ? 1 : 0.45,
      clarifyQuestion: period ? null : 'Sebutkan periode payroll, misalnya "buat payroll 2026-07".',
    };
  }
  const payPayroll = text.match(/^bayar\s+(?:payroll|gajian)\s+(?:id\s*)?([a-z0-9_-]{4,})\s+dari\s+(.+)$/i);
  if (payPayroll) {
    return { intent: 'pay_payroll_run', reference: payPayroll[1], account: payPayroll[2].trim(), confidence: 1 };
  }
  const deletePayroll = t.match(/^(?:hapus|batalkan)\s+(?:payroll|gajian)\s+(?:id\s*)?([a-z0-9_-]{4,})$/i);
  if (deletePayroll) return { intent: 'delete_payroll_run', reference: deletePayroll[1], confidence: 1 };
  if (/\b(transaksi terakhir|transaksi terbaru|riwayat transaksi)\b/i.test(t)) {
    return { intent: 'recent_transactions', confidence: 1 };
  }
  if (/\b(cek|lihat|daftar)\s+(saran|rekomendasi)\s+transfer\b/i.test(t)) {
    return { intent: 'transfer_recommendations', confidence: 1 };
  }
  if (/\bjalankan\s+semua\s+(?:saran|rekomendasi)\b/i.test(t)) {
    return { intent: 'execute_all_recommendations', confidence: 1 };
  }
  const recommendation = t.match(/\bjalankan\s+(?:saran|rekomendasi)\s*(\d+)\b/i);
  if (recommendation) {
    return {
      intent: 'execute_recommendation',
      recommendationIndex: Number(recommendation[1]),
      confidence: 1,
    };
  }
  if (/^(kategori|daftar kategori|lihat kategori)$/i.test(t)) {
    return { intent: 'list_categories', confidence: 1 };
  }
  if (/^(kantong|daftar kantong|lihat kantong|pockets?)$/i.test(t)) {
    return { intent: 'list_pockets', confidence: 1 };
  }
  if (/^(transfer terakhir|daftar transfer|riwayat transfer)$/i.test(t)) {
    return { intent: 'list_transfers', confidence: 1 };
  }
  const simpleLists: Array<[RegExp, AiParseResult['intent']]> = [
    [/^(?:daftar|lihat)\s+kontak$/i, 'list_contacts'],
    [/^(?:daftar|lihat)\s+(?:utang|piutang|utang piutang)$/i, 'list_debts'],
    [/^(?:daftar|lihat)\s+pelanggan$/i, 'list_customers'],
    [/^(?:daftar|lihat)\s+produk$/i, 'list_products'],
    [/^(?:daftar|lihat)\s+invoice$/i, 'list_invoices'],
  ];
  for (const [pattern, intent] of simpleLists) {
    if (pattern.test(t)) return { intent, confidence: 1 };
  }

  const detail = t.match(/^(?:detail|lihat|cek)\s+(kontak|utang|piutang|pelanggan|produk|invoice)\s+(?:id\s*)?([a-z0-9_/-]{4,})$/i);
  if (detail) {
    const map = { kontak: 'detail_contact', utang: 'detail_debt', piutang: 'detail_debt', pelanggan: 'detail_customer', produk: 'detail_product', invoice: 'detail_invoice' } as const;
    return { intent: map[detail[1] as keyof typeof map], reference: detail[2], confidence: 1 };
  }

  const deletePayment = t.match(/^hapus\s+pembayaran\s+(utang|piutang|invoice)\s+(?:id\s*)?([a-z0-9_-]{4,})\s+(?:pembayaran\s+)?(?:id\s*)?([a-z0-9_-]{4,})$/i);
  if (deletePayment) {
    return {
      intent: deletePayment[1] === 'invoice' ? 'delete_invoice_payment' : 'delete_debt_payment',
      reference: deletePayment[2],
      description: deletePayment[3],
      confidence: 1,
    };
  }

  const deleteOperational = t.match(/^hapus\s+(kontak|utang|piutang|pelanggan|produk|invoice)\s+(?:id\s*)?([a-z0-9_/-]{4,})$/i);
  if (deleteOperational) {
    const map = { kontak: 'delete_contact', utang: 'delete_debt', piutang: 'delete_debt', pelanggan: 'delete_customer', produk: 'delete_product', invoice: 'delete_invoice' } as const;
    return { intent: map[deleteOperational[1] as keyof typeof map], reference: deleteOperational[2], confidence: 1 };
  }

  const updateOperational = text.match(/^(?:edit|ubah|update)\s+(kontak|utang|piutang|pelanggan|produk|invoice)\s+(?:id\s*)?([a-z0-9_/-]{4,})\s+(.+)$/i);
  if (updateOperational) {
    const map = { kontak: 'update_contact', utang: 'update_debt', piutang: 'update_debt', pelanggan: 'update_customer', produk: 'update_product', invoice: 'update_invoice' } as const;
    const changes = updateOperational[3];
    const isInvoice = updateOperational[1].toLowerCase() === 'invoice';
    return {
      intent: map[updateOperational[1].toLowerCase() as keyof typeof map],
      reference: updateOperational[2],
      name: (isInvoice
        ? changes.match(/\buntuk\s+(.+?)(?=\s+items?\b|$)/i)
        : changes.match(/\bnama\s+(.+?)(?=\s+(?:email|telepon|harga|jatuh tempo)\b|$)/i)
      )?.[1]?.trim(),
      email: changes.match(/\bemail\s+(\S+@\S+)\b/i)?.[1],
      phone: changes.match(/\b(?:telepon|telp|hp)\s+([+\d][\d -]{7,})/i)?.[1]?.trim(),
      amount: changes.match(/\bharga\s+(.+)$/i) ? parseIndonesianAmount(changes.match(/\bharga\s+(.+)$/i)![1]) || undefined : undefined,
      dueDate: changes.match(/\b(?:jatuh tempo|tempo)\s+(\d{4}-\d{2}-\d{2})\b/i)?.[1] || null,
      items: isInvoice ? parseInvoiceItems(changes) : undefined,
      confidence: 0.98,
    };
  }

  const createPerson = text.match(/^(?:tambah|buat)\s+(kontak|pelanggan)\s+(.+?)(?=\s+(?:email|telepon|telp|hp|alamat)\b|$)/i);
  if (createPerson) {
    const fields = operationalFields(text);
    return {
      intent: createPerson[1].toLowerCase() === 'kontak' ? 'create_contact' : 'create_customer',
      name: createPerson[2].trim(), email: fields.email, phone: fields.phone,
      address: text.match(/\balamat\s+(.+)$/i)?.[1]?.trim(), confidence: 0.98,
    };
  }

  const createProduct = text.match(/^(?:tambah|buat)\s+produk\s+(.+?)\s+harga\s+(\d+(?:[.,]\d+)?\s*(?:rb|ribu|jt|juta|k)?)(?:\s+sku\s+(\S+))?/i);
  if (createProduct) {
    return { intent: 'create_product', name: createProduct[1].trim(), amount: parseIndonesianAmount(createProduct[2]) || undefined, description: createProduct[3], confidence: 0.98 };
  }

  const createDebt = text.match(/^(?:catat|buat)\s+(utang|piutang)\s+(\d+(?:[.,]\d+)?\s*(?:rb|ribu|jt|juta|k)?)\s+(?:ke|dari)\s+(.+?)(?=\s+dari\s+|\s+ke\s+rekening|\s+jatuh tempo|$)/i);
  if (createDebt) {
    const fields = operationalFields(text);
    return {
      intent: 'create_debt', debtType: createDebt[1].toLowerCase() === 'utang' ? 'UTANG' : 'PIUTANG',
      amount: parseIndonesianAmount(createDebt[2]) || undefined, name: createDebt[3].trim(),
      account: fields.account, dueDate: fields.dueDate, description: `${createDebt[1]} ${createDebt[3].trim()}`, confidence: 0.98,
    };
  }

  const debtPayment = text.match(/^(?:(bayar|lunasi)\s+(utang|piutang)|terima\s+piutang)\s+(?:id\s*)?([a-z0-9_-]{4,})(?:\s+(\d+(?:[.,]\d+)?\s*(?:rb|ribu|jt|juta|k)?))?/i);
  if (debtPayment) {
    const fields = operationalFields(text);
    const settle = debtPayment[1]?.toLowerCase() === 'lunasi';
    return { intent: settle ? 'settle_debt' : 'record_debt_payment', reference: debtPayment[3], amount: debtPayment[4] ? parseIndonesianAmount(debtPayment[4]) || undefined : undefined, account: fields.account, confidence: fields.account && (settle || debtPayment[4]) ? 0.98 : 0.55, clarifyQuestion: !fields.account ? 'Sebutkan rekening pembayaran, misalnya "dari BCA".' : null };
  }

  const createInvoice = text.match(/^(?:buat|tambah)\s+invoice\s+(?:untuk\s+)?(.+?)\s+items?\s+/i);
  if (createInvoice) {
    const items = parseInvoiceItems(text);
    return { intent: 'create_invoice', name: createInvoice[1].trim(), items, confidence: items.length ? 0.98 : 0.45, clarifyQuestion: items.length ? null : 'Format item: item Kopi 2 x 20rb.' };
  }

  const invoiceOperation = text.match(/^(terbitkan|batalkan|hapus|kirim(?:\s+email)?|bayar)\s+invoice\s+(?:id\s*)?([a-z0-9_/-]{4,})(?:\s+(\d+(?:[.,]\d+)?\s*(?:rb|ribu|jt|juta|k)?))?/i);
  if (invoiceOperation) {
    const operation = invoiceOperation[1].toLowerCase();
    const intent = operation === 'terbitkan' ? 'issue_invoice' : operation === 'batalkan' ? 'cancel_invoice' : operation === 'hapus' ? 'delete_invoice' : operation.startsWith('kirim') ? 'send_invoice_email' : 'record_invoice_payment';
    return { intent, reference: invoiceOperation[2], amount: invoiceOperation[3] ? parseIndonesianAmount(invoiceOperation[3]) || undefined : undefined, account: operationalFields(text).account, confidence: 0.98 };
  }
  if (/\b(hapus|delete)\s+transfer\b/i.test(t)) {
    const reference = extractReference(t);
    return {
      intent: 'delete_transfer',
      reference,
      confidence: reference ? 1 : 0.4,
      clarifyQuestion: reference ? null : 'Sebutkan ID transfer yang akan dihapus.',
    };
  }
  if (/\b(hapus|delete)\s+transaksi\b/i.test(t)) {
    const reference = extractReference(t);
    return {
      intent: 'delete_transaction',
      reference,
      confidence: reference ? 1 : 0.4,
      clarifyQuestion: reference ? null : 'Sebutkan ID transaksi yang akan dihapus.',
    };
  }
  if (/\b(edit|ubah|update)\s+transaksi\b/i.test(t)) {
    const reference = extractReference(t);
    const amount = parseIndonesianAmount(t.replace(reference || '', ''));
    const descriptionMatch = text.match(/\b(?:deskripsi|keterangan)\s*[:=]?\s*(.+)$/i);
    return {
      intent: 'update_transaction',
      reference,
      amount: amount ?? undefined,
      description: descriptionMatch?.[1]?.trim(),
      confidence: reference && (amount || descriptionMatch) ? 0.95 : 0.4,
      clarifyQuestion: !reference
        ? 'Sebutkan ID transaksi yang akan diubah.'
        : !amount && !descriptionMatch
          ? 'Sebutkan nilai baru, misalnya "jumlah 50rb" atau "deskripsi Bensin".'
          : null,
    };
  }
  const transferDate = text.match(/\s+(?:tanggal|tgl)\s+(\d{4}-\d{2}-\d{2})\s*$/i);
  const transferText = transferDate ? text.slice(0, transferDate.index).trim() : text;
  const transfer = transferText.match(
    /\btransfer\s+(\d+(?:[.,]\d+)?\s*(?:rb|ribu|jt|juta|k)?)\s+dari\s+(.+?)\s+ke\s+(.+?)$/i
  );
  if (transfer) {
    return {
      intent: 'create_transfer',
      amount: parseIndonesianAmount(transfer[1]) ?? undefined,
      fromAccount: transfer[2].trim(),
      toAccount: transfer[3].trim(),
      date: transferDate?.[1] || null,
      confidence: 0.98,
    };
  }
  if (/\b(ringkas|laporan|rekap)\b/i.test(t)) {
    return { intent: 'summary', confidence: 0.9 };
  }

  const amount = parseIndonesianAmount(t);
  if (amount == null) return null;

  const account = extractTransactionAccount(text);
  const textForDesc = stripTransactionAccount(text, account);

  let type: 'INCOME' | 'EXPENSE' | undefined;
  if (/\b(pemasukan|masuk|jual|penjualan|terima|omzet|income)\b/i.test(t)) type = 'INCOME';
  else if (/\b(pengeluaran|keluar|beli|bayar|expense|biaya)\b/i.test(t)) type = 'EXPENSE';
  else if (/\b(beli|bayar|bensin|bbm|makan|kopi|sewa)\b/i.test(t)) type = 'EXPENSE';

  if (!type) {
    return {
      intent: 'create_transaction',
      amount,
      account,
      description: textForDesc.trim() || text.trim(),
      confidence: 0.4,
      clarifyQuestion: 'Ini pemasukan atau pengeluaran?',
    };
  }

  const description = textForDesc
    .replace(/\b(pemasukan|pengeluaran|masuk|keluar|catat|rp\.?|idr)\b/gi, '')
    .replace(/\d[\d.,]*\s*(rb|ribu|jt|juta|k|rp)?/gi, '')
    .replace(/\s+/g, ' ')
    .trim() || (type === 'INCOME' ? 'Pemasukan' : 'Pengeluaran');

  return {
    intent: 'create_transaction',
    type,
    amount,
    account,
    description,
    categoryHint: description,
    // >= 0.9 skips Groq so "dari/ke/rekening X" is not dropped by the model.
    confidence: account ? 0.92 : 0.75,
  };
}

export function parseIndonesianAmount(text: string): number | null {
  const m = text.match(/(\d+(?:[.,]\d+)?)\s*(rb|ribu|jt|juta|k)?/i);
  if (!m) return null;
  let n = parseFloat(m[1].replace(',', '.'));
  if (!Number.isFinite(n)) return null;
  const unit = (m[2] || '').toLowerCase();
  if (unit === 'rb' || unit === 'ribu' || unit === 'k') n *= 1000;
  if (unit === 'jt' || unit === 'juta') n *= 1_000_000;
  return Math.round(n);
}

function safeJsonParse(raw: string): AiParseResult | null {
  try {
    const cleaned = raw.replace(/```json|```/g, '').trim();
    const obj = JSON.parse(cleaned) as AiParseResult;
    if (!obj.intent) return null;
    return {
      intent: obj.intent,
      type: obj.type || undefined,
      amount: obj.amount ?? undefined,
      description: obj.description || undefined,
      categoryHint: obj.categoryHint || undefined,
      reference: obj.reference || undefined,
      fromAccount: obj.fromAccount || undefined,
      toAccount: obj.toAccount || undefined,
      recommendationIndex:
        typeof obj.recommendationIndex === 'number' ? obj.recommendationIndex : undefined,
      date: obj.date || null,
      dueDate: obj.dueDate || null,
      name: obj.name || undefined,
      email: obj.email || undefined,
      phone: obj.phone || undefined,
      address: obj.address || undefined,
      account: obj.account || undefined,
      accountType: obj.accountType || undefined,
      debtType: obj.debtType || undefined,
      items: Array.isArray(obj.items) ? obj.items : undefined,
      period: obj.period || undefined,
      page: typeof obj.page === 'number' ? Math.max(1, Math.floor(obj.page)) : undefined,
      payRateType: obj.payRateType || undefined,
      attendanceStatus: obj.attendanceStatus || undefined,
      employeeStatus: obj.employeeStatus || undefined,
      hoursWorked: typeof obj.hoursWorked === 'number' ? obj.hoursWorked : undefined,
      confidence: typeof obj.confidence === 'number' ? obj.confidence : 0.5,
      clarifyQuestion: obj.clarifyQuestion || null,
    };
  } catch {
    return null;
  }
}

export async function parseFinanceMessage(text: string): Promise<AiParseResult> {
  const heuristic = heuristicParseFinanceMessage(text);
  // Operational commands must be deterministic; Groq is only a fallback for
  // ambiguous natural-language transactions and unsupported phrasing.
  if (
    heuristic &&
    (heuristic.confidence >= 0.9 ||
      (heuristic.intent !== 'create_transaction' && heuristic.intent !== 'unknown'))
  ) {
    return heuristic;
  }
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) {
    return (
      heuristic || {
        intent: 'unknown',
        confidence: 0,
        clarifyQuestion: 'Maaf, saya belum paham. Contoh: "beli bensin 75rb" atau ketik bantuan.',
      }
    );
  }

  try {
    const model = process.env.GROQ_MODEL || 'llama-3.3-70b-versatile';
    const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.1,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: text },
        ],
      }),
    });

    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      console.error('[groq] parse failed', res.status, errBody.slice(0, 300));
      return (
        heuristic || {
          intent: 'unknown',
          confidence: 0,
          clarifyQuestion: 'Maaf, AI sedang bermasalah. Coba lagi atau ketik bantuan.',
        }
      );
    }

    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const raw = data.choices?.[0]?.message?.content || '';
    const parsed = safeJsonParse(raw);
    if (parsed) {
      // Groq often omits account; keep deterministic hint from the raw message.
      if (
        parsed.intent === 'create_transaction' &&
        !parsed.account?.trim() &&
        heuristic?.account?.trim()
      ) {
        parsed.account = heuristic.account.trim();
      }
      if (
        parsed.intent === 'create_transaction' &&
        !parsed.account?.trim()
      ) {
        const fromText = extractTransactionAccount(text);
        if (fromText) parsed.account = fromText;
      }
      return parsed;
    }
    return (
      heuristic || {
        intent: 'unknown',
        confidence: 0,
        clarifyQuestion: 'Maaf, saya belum paham. Contoh: "jual kopi 50rb".',
      }
    );
  } catch (error) {
    console.error('[groq] error', error);
    return (
      heuristic || {
        intent: 'unknown',
        confidence: 0,
        clarifyQuestion: 'Maaf, terjadi kesalahan. Coba lagi.',
      }
    );
  }
}
