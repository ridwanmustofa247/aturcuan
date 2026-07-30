import { cp, mkdir, readdir, rm, stat } from 'node:fs/promises';
import path from 'node:path';

const workspaceRoot = path.resolve(process.cwd());
const publicSignatureRoot = path.resolve(workspaceRoot, 'public', 'uploads', 'signatures');
const privateSignatureRoot = path.resolve(workspaceRoot, 'storage', 'uploads', 'signatures');

function assertInsideWorkspace(target) {
  const relative = path.relative(workspaceRoot, target);
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) {
    throw new Error(`Target migrasi upload tidak aman: ${target}`);
  }
}

assertInsideWorkspace(publicSignatureRoot);
assertInsideWorkspace(privateSignatureRoot);

async function exists(target) {
  try {
    await stat(target);
    return true;
  } catch {
    return false;
  }
}

if (await exists(publicSignatureRoot)) {
  await mkdir(privateSignatureRoot, { recursive: true });
  const entries = await readdir(publicSignatureRoot, { withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isFile()) continue;
    const source = path.resolve(publicSignatureRoot, entry.name);
    const destination = path.resolve(privateSignatureRoot, entry.name);
    assertInsideWorkspace(source);
    assertInsideWorkspace(destination);
    if (!(await exists(destination))) {
      await cp(source, destination, { errorOnExist: true });
    }
    await rm(source);
  }
  await rm(publicSignatureRoot, { recursive: true, force: true });
  console.log('[security] Private signature uploads migrated out of public/.');
}
