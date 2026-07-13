import { NextResponse } from 'next/server';
import { requestPasswordReset } from '@/lib/password-reset';

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const email = typeof body.email === 'string' ? body.email.trim() : '';

    if (!email || !email.includes('@')) {
      return NextResponse.json({ error: 'Email tidak valid' }, { status: 400 });
    }

    const result = await requestPasswordReset(email);
    return NextResponse.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Gagal mengirim kode verifikasi';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
