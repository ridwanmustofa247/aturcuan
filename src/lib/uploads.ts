import { access, mkdir, unlink, writeFile } from 'fs/promises';
import path from 'path';

export const UPLOAD_SUBDIRS = ['logos', 'avatars', 'signatures', 'support'] as const;
export type UploadSubdir = (typeof UPLOAD_SUBDIRS)[number];

const SUBDIR_SET = new Set<string>(UPLOAD_SUBDIRS);

/** Durable upload root (survives .next rebuilds and can be mounted/symlinked). */
export function getUploadRoot() {
  return path.join(
    /*turbopackIgnore: true*/ process.cwd(),
    'storage',
    'uploads',
  );
}

/** Legacy / nginx-friendly path under public/. */
export function getLegacyUploadRoot() {
  return path.join(
    /*turbopackIgnore: true*/ process.cwd(),
    'public',
    'uploads',
  );
}

export function publicUploadUrl(subdir: UploadSubdir, filename: string) {
  return `/uploads/${subdir}/${filename}`;
}

/**
 * Map a public URL (/uploads/logos/x.png) to a safe relative path (logos/x.png).
 * Returns null if the path is invalid or escapes the upload root.
 */
export function relativeUploadPathFromUrl(urlPath: string): string | null {
  if (!urlPath.startsWith('/uploads/')) return null;
  const relative = urlPath.slice('/uploads/'.length);
  const parts = relative.split(/[/\\]/).filter(Boolean);
  if (parts.length !== 2) return null;

  const [subdir, filename] = parts;
  if (!SUBDIR_SET.has(subdir)) return null;
  if (
    !filename ||
    filename.includes('..') ||
    filename.includes('\0') ||
    path.basename(filename) !== filename
  ) {
    return null;
  }

  return path.join(subdir, filename);
}

export async function ensureUploadDir(subdir: UploadSubdir) {
  const dir = path.join(getUploadRoot(), subdir);
  await mkdir(dir, { recursive: true });
  return dir;
}

export async function saveUpload(
  subdir: UploadSubdir,
  filename: string,
  buffer: Buffer
): Promise<string> {
  const primaryDir = await ensureUploadDir(subdir);
  await writeFile(path.join(primaryDir, filename), buffer);

  // Only public branding assets may be mirrored for legacy nginx setups.
  // Payslip signatures must only ever exist behind the authenticated route.
  if (subdir !== 'signatures' && subdir !== 'support') {
    try {
      const legacyDir = path.join(getLegacyUploadRoot(), subdir);
      await mkdir(legacyDir, { recursive: true });
      await writeFile(path.join(legacyDir, filename), buffer);
    } catch {
      // Primary storage is enough; route handler serves from storage/.
    }
  }

  return publicUploadUrl(subdir, filename);
}

export async function removeUploadByUrl(urlPath: string | null | undefined) {
  const relative = urlPath ? relativeUploadPathFromUrl(urlPath) : null;
  if (!relative) return;

  const candidates = [
    path.join(getUploadRoot(), relative),
    path.join(getLegacyUploadRoot(), relative),
  ];

  await Promise.all(candidates.map((filePath) => unlink(filePath).catch(() => undefined)));
}

/** Resolve an upload URL to an absolute file path if it exists on disk. */
export async function resolveExistingUploadFile(urlPath: string): Promise<string | null> {
  const relative = relativeUploadPathFromUrl(urlPath);
  if (!relative) return null;
  const subdir = relative.split(path.sep)[0];

  const candidates = [
    path.join(/*turbopackIgnore: true*/ getUploadRoot(), relative),
  ];
  if (subdir !== 'signatures' && subdir !== 'support') {
    candidates.push(
      path.join(/*turbopackIgnore: true*/ getLegacyUploadRoot(), relative),
    );
  }

  for (const filePath of candidates) {
    try {
      await access(/*turbopackIgnore: true*/ filePath);
      return filePath;
    } catch {
      // try next
    }
  }
  return null;
}
