export type AiParseResult = {
  intent:
    | 'create_transaction'
    | 'summary'
    | 'help'
    | 'confirm'
    | 'cancel'
    | 'unknown';
  type?: 'INCOME' | 'EXPENSE';
  amount?: number;
  description?: string;
  categoryHint?: string;
  date?: string | null;
  confidence: number;
  clarifyQuestion?: string | null;
};

const SYSTEM_PROMPT = `You are AturCuan finance assistant for Indonesian UMKM WhatsApp users.
Extract structured intent from Bahasa Indonesia (and informal slang). Reply ONLY with JSON, no markdown.

Schema:
{
  "intent": "create_transaction" | "summary" | "help" | "confirm" | "cancel" | "unknown",
  "type": "INCOME" | "EXPENSE" | null,
  "amount": number | null,
  "description": string | null,
  "categoryHint": string | null,
  "date": "YYYY-MM-DD" | null,
  "confidence": 0-1,
  "clarifyQuestion": string | null
}

Rules:
- Amounts: "75rb"=75000, "1.5jt"/ "1,5jt"=1500000, "50k"=50000. Always IDR integer.
- Pemasukan/penjualan/terima = INCOME; beli/bayar/keluar/pengeluaran = EXPENSE.
- Short yes replies (ya, y, iya, ok, setuju, betul) → intent confirm.
- No / batal / cancel → intent cancel.
- Ringkas / saldo / laporan bulan ini → intent summary.
- bantuan / help → intent help.
- If amount or type missing for a transaction, intent create_transaction with lower confidence and ask clarifyQuestion in Indonesian.
- description: short clean phrase.
- categoryHint: short Indonesian category guess e.g. "BBM", "Makanan", "Penjualan".
- Do not invent amounts.`;

function heuristicParse(text: string): AiParseResult | null {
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
  if (/\b(ringkas|saldo|laporan|rekap)\b/i.test(t)) {
    return { intent: 'summary', confidence: 0.9 };
  }

  const amount = parseIndonesianAmount(t);
  if (amount == null) return null;

  let type: 'INCOME' | 'EXPENSE' | undefined;
  if (/\b(pemasukan|masuk|jual|penjualan|terima|omzet|income)\b/i.test(t)) type = 'INCOME';
  else if (/\b(pengeluaran|keluar|beli|bayar|expense|biaya)\b/i.test(t)) type = 'EXPENSE';
  else if (/\b(beli|bayar|bensin|bbm|makan|kopi|sewa)\b/i.test(t)) type = 'EXPENSE';

  if (!type) {
    return {
      intent: 'create_transaction',
      amount,
      description: text.trim(),
      confidence: 0.4,
      clarifyQuestion: 'Ini pemasukan atau pengeluaran?',
    };
  }

  const description = text
    .replace(/\b(pemasukan|pengeluaran|masuk|keluar|catat|rp\.?|idr)\b/gi, '')
    .replace(/\d[\d.,]*\s*(rb|ribu|jt|juta|k|rp)?/gi, '')
    .replace(/\s+/g, ' ')
    .trim() || (type === 'INCOME' ? 'Pemasukan' : 'Pengeluaran');

  return {
    intent: 'create_transaction',
    type,
    amount,
    description,
    categoryHint: description,
    confidence: 0.75,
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
      date: obj.date || null,
      confidence: typeof obj.confidence === 'number' ? obj.confidence : 0.5,
      clarifyQuestion: obj.clarifyQuestion || null,
    };
  } catch {
    return null;
  }
}

export async function parseFinanceMessage(text: string): Promise<AiParseResult> {
  const heuristic = heuristicParse(text);
  const apiKey = process.env.GEMINI_API_KEY;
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
    const model = process.env.GEMINI_MODEL || 'gemini-2.0-flash';
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            role: 'user',
            parts: [{ text: `${SYSTEM_PROMPT}\n\nUser message:\n${text}` }],
          },
        ],
        generationConfig: {
          temperature: 0.1,
          responseMimeType: 'application/json',
        },
      }),
    });

    if (!res.ok) {
      console.error('[gemini] parse failed', res.status);
      return (
        heuristic || {
          intent: 'unknown',
          confidence: 0,
          clarifyQuestion: 'Maaf, AI sedang bermasalah. Coba lagi atau ketik bantuan.',
        }
      );
    }

    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const raw = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
    const parsed = safeJsonParse(raw);
    if (parsed) return parsed;
    return (
      heuristic || {
        intent: 'unknown',
        confidence: 0,
        clarifyQuestion: 'Maaf, saya belum paham. Contoh: "jual kopi 50rb".',
      }
    );
  } catch (error) {
    console.error('[gemini] error', error);
    return (
      heuristic || {
        intent: 'unknown',
        confidence: 0,
        clarifyQuestion: 'Maaf, terjadi kesalahan. Coba lagi.',
      }
    );
  }
}
