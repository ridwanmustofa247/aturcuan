import { describe, expect, it } from 'vitest';
import { resolveExplicitReference } from './helpers';

describe('resolveExplicitReference', () => {
  const rows = [{ id: 'cmabc123full' }, { id: 'cmdef456full' }, { id: 'shared-one' }, { id: 'shared-two' }];

  it('accepts an exact id', () => {
    expect(resolveExplicitReference(rows, 'cmabc123full')?.id).toBe('cmabc123full');
  });

  it('accepts one unambiguous prefix', () => {
    expect(resolveExplicitReference(rows, 'cmdef456')?.id).toBe('cmdef456full');
  });

  it('rejects ambiguous prefixes', () => {
    expect(resolveExplicitReference(rows, 'shared')).toBeNull();
  });
});
