import { describe, expect, it } from 'vitest';
import { matchAccountByName, resolveExplicitReference } from './helpers';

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

describe('matchAccountByName', () => {
  const accounts = [{ name: 'BCA' }, { name: 'Kas Tunai' }, { name: 'BCA Bisnis' }];

  it('matches exact name', () => {
    expect(matchAccountByName(accounts, 'BCA')).toEqual({ match: { name: 'BCA' } });
  });

  it('matches unique partial name', () => {
    expect(matchAccountByName(accounts, 'tunai')).toEqual({ match: { name: 'Kas Tunai' } });
  });

  it('flags ambiguous partial matches', () => {
    const result = matchAccountByName(accounts, 'BCA');
    expect(result).toEqual({ match: { name: 'BCA' } });
    expect(matchAccountByName(accounts, 'bc')).toMatchObject({ ambiguous: expect.any(Array) });
  });

  it('flags missing accounts', () => {
    expect(matchAccountByName(accounts, 'Mandiri')).toEqual({ notFound: true });
  });
});
