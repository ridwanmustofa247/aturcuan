import { rm } from 'node:fs/promises';
import { isAbsolute, relative, resolve } from 'node:path';

const workspaceRoot = resolve(process.cwd());
const generatedDevTypes = resolve(workspaceRoot, '.next', 'dev', 'types');
const relativeTarget = relative(workspaceRoot, generatedDevTypes);

if (
  !relativeTarget ||
  relativeTarget.startsWith('..') ||
  isAbsolute(relativeTarget)
) {
  throw new Error(`Refusing to clean an unsafe path: ${generatedDevTypes}`);
}

// next dev and next build share tsconfig includes. If dev type generation was
// interrupted, a partial validator can make a production build fail before
// Next has a chance to regenerate it.
await rm(generatedDevTypes, { recursive: true, force: true });
