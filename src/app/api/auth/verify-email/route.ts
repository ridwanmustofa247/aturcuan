import { NextResponse } from 'next/server';
import { verifyEmailByToken } from '@/lib/email-verification';

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const token = searchParams.get('token');

    if (!token) {
      return NextResponse.json({ error: 'Token verifikasi tidak ditemukan' }, { status: 400 });
    }

    const user = await verifyEmailByToken(token);

    return NextResponse.json({
      message: 'Email berhasil diverifikasi',
      email: user.email,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Gagal memverifikasi email';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
