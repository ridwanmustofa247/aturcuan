import { NextRequest, NextResponse } from 'next/server';
import { mkdir, writeFile, unlink } from 'fs/promises';
import path from 'path';
import { prisma } from '@/lib/prisma';
import { requireSession } from '@/lib/api-auth';
import { validateImageUpload } from '@/lib/image-upload';

const ALLOWED_GENDERS = new Set(['MALE', 'FEMALE']);

async function removeAvatarFile(avatarPath: string | null | undefined) {
  if (avatarPath?.startsWith('/uploads/avatars/')) {
    const oldPath = path.join(process.cwd(), 'public', avatarPath);
    await unlink(oldPath).catch(() => undefined);
  }
}

function normalizeGender(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim().toUpperCase();
  if (!trimmed) return null;
  return ALLOWED_GENDERS.has(trimmed) ? trimmed : null;
}

function normalizePhone(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed || null;
}

export async function GET() {
  try {
    const authResult = await requireSession();
    if (!authResult.ok) return authResult.response;
    const { userId } = authResult.auth;

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        name: true,
        email: true,
        avatar: true,
        gender: true,
        phone: true,
        password: true,
        twoFactorEnabled: true,
      },
    });

    if (!user) {
      return NextResponse.json({ error: 'User tidak ditemukan' }, { status: 404 });
    }

    return NextResponse.json({
      id: user.id,
      name: user.name,
      email: user.email,
      avatar: user.avatar,
      gender: user.gender || null,
      phone: user.phone || null,
      hasPassword: Boolean(user.password),
      twoFactorEnabled: user.twoFactorEnabled,
    });
  } catch (error) {
    console.error('GET /api/profile', error);
    return NextResponse.json({ error: 'Gagal memuat profil' }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const authResult = await requireSession();
    if (!authResult.ok) return authResult.response;
    const { userId } = authResult.auth;

    const contentType = req.headers.get('content-type') || '';
    let name: string | undefined;
    let gender: string | null | undefined;
    let phone: string | null | undefined;
    let avatarPath: string | null | undefined;
    let removeAvatar = false;

    if (contentType.includes('multipart/form-data')) {
      const formData = await req.formData();
      name = String(formData.get('name') || '').trim();
      gender = normalizeGender(formData.get('gender'));
      phone = normalizePhone(formData.get('phone'));
      removeAvatar = formData.get('removeAvatar') === 'true';

      if (formData.has('gender') && formData.get('gender') && gender === null) {
        return NextResponse.json({ error: 'Gender tidak valid' }, { status: 400 });
      }

      const avatarFile = formData.get('avatar');
      if (avatarFile instanceof File && avatarFile.size > 0) {
        const validated = await validateImageUpload(avatarFile);
        if (!validated.ok) {
          return NextResponse.json({ error: validated.error }, { status: 400 });
        }

        const uploadDir = path.join(process.cwd(), 'public', 'uploads', 'avatars');
        await mkdir(uploadDir, { recursive: true });

        const existing = await prisma.user.findUnique({
          where: { id: userId },
          select: { avatar: true },
        });
        await removeAvatarFile(existing?.avatar);

        const filename = `${userId}-${Date.now()}.${validated.image.ext}`;
        await writeFile(path.join(uploadDir, filename), validated.image.buffer);
        avatarPath = `/uploads/avatars/${filename}`;
      } else if (removeAvatar) {
        const existing = await prisma.user.findUnique({
          where: { id: userId },
          select: { avatar: true },
        });
        await removeAvatarFile(existing?.avatar);
        avatarPath = null;
      }
    } else {
      const body = await req.json();
      name = typeof body.name === 'string' ? body.name.trim() : '';
      gender = normalizeGender(body.gender);
      phone = normalizePhone(body.phone);
      if (body.gender && gender === null) {
        return NextResponse.json({ error: 'Gender tidak valid' }, { status: 400 });
      }
    }

    if (!name || name.length < 2) {
      return NextResponse.json({ error: 'Nama minimal 2 karakter' }, { status: 400 });
    }

    const user = await prisma.user.update({
      where: { id: userId },
      data: {
        name,
        gender,
        phone,
        ...(avatarPath !== undefined ? { avatar: avatarPath } : {}),
      },
      select: {
        id: true,
        name: true,
        email: true,
        avatar: true,
        gender: true,
        phone: true,
      },
    });

    return NextResponse.json(user);
  } catch (error) {
    console.error('PUT /api/profile', error);
    return NextResponse.json({ error: 'Gagal menyimpan profil' }, { status: 500 });
  }
}
