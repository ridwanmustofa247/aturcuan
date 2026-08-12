import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { adminAuthErrorBody } from '@/lib/admin';
import {
  TWO_FACTOR_SENSITIVE_REQUIRED,
  TWO_FACTOR_SENSITIVE_REQUIRED_MESSAGE,
} from '@/lib/two-factor-constants';

vi.mock('server-only', () => ({}));

function findRouteFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return findRouteFiles(path);
    return entry.name === 'route.ts' ? [path] : [];
  });
}

describe('adminAuthErrorBody', () => {
  it('includes the client trigger for a sensitive re-authentication response', () => {
    expect(
      adminAuthErrorBody({
        error: TWO_FACTOR_SENSITIVE_REQUIRED_MESSAGE,
        status: 403,
      })
    ).toEqual({
      error: TWO_FACTOR_SENSITIVE_REQUIRED_MESSAGE,
      code: TWO_FACTOR_SENSITIVE_REQUIRED,
    });
  });

  it('does not label unrelated authorization failures as re-authentication', () => {
    expect(adminAuthErrorBody({ error: 'Forbidden', status: 403 })).toEqual({
      error: 'Forbidden',
    });
  });

  it('keeps every sensitive admin route wired to the client modal trigger', () => {
    const adminApiDirectory = join(process.cwd(), 'src', 'app', 'api', 'admin');
    const sensitiveRoutes = findRouteFiles(adminApiDirectory).filter((file) =>
      readFileSync(file, 'utf8').includes('requireTwoFactor: true')
    );

    expect(sensitiveRoutes.length).toBeGreaterThan(0);
    for (const file of sensitiveRoutes) {
      const source = readFileSync(file, 'utf8');
      expect(
        source.includes('adminAuthErrorBody(auth)'),
        `${relative(process.cwd(), file)} tidak mengirim pemicu modal re-autentikasi`
      ).toBe(true);
    }
  });
});
