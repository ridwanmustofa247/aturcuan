import { NextResponse } from 'next/server';
import { resetPasswordWithCode } from '@/lib/password-reset';

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const email = typeof body.email === 'string' ? body.email.trim() : '';
    const code = typeof body.code === 'string' ? body.code.trim() : '';
    const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';

    if (!email || !code || !newPassword) {
      return NextResponse.json({ error: 'Semua field wajib diisi' }, { status: 400 });
    }

    const result = await resetPasswordWithCode(email, code, newPassword);
    return NextResponse.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Gagal mengubah password';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
