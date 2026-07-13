import { NextResponse } from 'next/server';
import { verifyPasswordResetCode } from '@/lib/password-reset';

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const email = typeof body.email === 'string' ? body.email.trim() : '';
    const code = typeof body.code === 'string' ? body.code.trim() : '';

    if (!email || !code) {
      return NextResponse.json({ error: 'Email dan kode wajib diisi' }, { status: 400 });
    }

    const result = await verifyPasswordResetCode(email, code);
    return NextResponse.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Kode verifikasi tidak valid';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
