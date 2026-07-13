import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { mkdir, writeFile, unlink } from 'fs/promises';
import path from 'path';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

const ALLOWED_TYPES: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

const MAX_SIZE = 2 * 1024 * 1024;

async function removeAvatarFile(avatarPath: string | null | undefined) {
  if (avatarPath?.startsWith('/uploads/avatars/')) {
    const oldPath = path.join(process.cwd(), 'public', avatarPath);
    await unlink(oldPath).catch(() => undefined);
  }
}

export async function GET() {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user || !(session.user as any).id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const user = await prisma.user.findUnique({
      where: { id: (session.user as any).id },
      select: { id: true, name: true, email: true, avatar: true },
    });

    if (!user) {
      return NextResponse.json({ error: 'User tidak ditemukan' }, { status: 404 });
    }

    return NextResponse.json(user);
  } catch (error) {
    console.error('GET /api/profile', error);
    return NextResponse.json({ error: 'Gagal memuat profil' }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user || !(session.user as any).id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const userId = (session.user as any).id as string;
    const contentType = req.headers.get('content-type') || '';
    let name: string | undefined;
    let avatarPath: string | null | undefined;
    let removeAvatar = false;

    if (contentType.includes('multipart/form-data')) {
      const formData = await req.formData();
      name = String(formData.get('name') || '').trim();
      removeAvatar = formData.get('removeAvatar') === 'true';

      const avatarFile = formData.get('avatar');
      if (avatarFile instanceof File && avatarFile.size > 0) {
        if (!ALLOWED_TYPES[avatarFile.type]) {
          return NextResponse.json(
            { error: 'Format foto harus JPG, PNG, WEBP, atau GIF' },
            { status: 400 }
          );
        }
        if (avatarFile.size > MAX_SIZE) {
          return NextResponse.json({ error: 'Ukuran foto maksimal 2MB' }, { status: 400 });
        }

        const ext = ALLOWED_TYPES[avatarFile.type];
        const uploadDir = path.join(process.cwd(), 'public', 'uploads', 'avatars');
        await mkdir(uploadDir, { recursive: true });

        const existing = await prisma.user.findUnique({
          where: { id: userId },
          select: { avatar: true },
        });
        await removeAvatarFile(existing?.avatar);

        const filename = `${userId}-${Date.now()}.${ext}`;
        const buffer = Buffer.from(await avatarFile.arrayBuffer());
        await writeFile(path.join(uploadDir, filename), buffer);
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
    }

    if (!name || name.length < 2) {
      return NextResponse.json({ error: 'Nama minimal 2 karakter' }, { status: 400 });
    }

    const user = await prisma.user.update({
      where: { id: userId },
      data: {
        name,
        ...(avatarPath !== undefined ? { avatar: avatarPath } : {}),
      },
      select: { id: true, name: true, email: true, avatar: true },
    });

    return NextResponse.json(user);
  } catch (error) {
    console.error('PUT /api/profile', error);
    return NextResponse.json({ error: 'Gagal menyimpan profil' }, { status: 500 });
  }
}
