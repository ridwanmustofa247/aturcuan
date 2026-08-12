import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import ModalErrorAlert from '@/components/ModalErrorAlert';

const modalErrorBindings = [
  {
    file: 'src/components/invoices/ProductsView.tsx',
    bindings: ['modalError'],
  },
  {
    file: 'src/components/invoices/CustomersView.tsx',
    bindings: ['modalError'],
  },
  {
    file: 'src/components/inventory/InventoryView.tsx',
    bindings: ['adjustError', 'historyError'],
  },
  {
    file: 'src/app/(dashboard)/settings/page.tsx',
    bindings: ['categoryModalError', 'memberModalError'],
  },
  {
    file: 'src/app/(dashboard)/debts/page.tsx',
    bindings: ['debtModalError', 'detailModalError', 'paymentFormError'],
  },
  {
    file: 'src/app/(dashboard)/payroll/page.tsx',
    bindings: ['employeeModalError', 'payModalError', 'lineModalError'],
  },
  {
    file: 'src/app/(admin)/admin/plans/page.tsx',
    bindings: ['priceModalError', 'entitlementModalError'],
  },
] as const;

describe('ModalErrorAlert', () => {
  it('renders an assertive, modal-local error message', () => {
    const markup = renderToStaticMarkup(
      <ModalErrorAlert error="Data tidak dapat disimpan" />
    );

    expect(markup).toContain('role="alert"');
    expect(markup).toContain('aria-live="assertive"');
    expect(markup).toContain('alert-danger');
    expect(markup).toContain('Data tidak dapat disimpan');
  });

  it('renders nothing when there is no error', () => {
    expect(renderToStaticMarkup(<ModalErrorAlert error="" />)).toBe('');
  });

  it('keeps every affected modal wired to a local error alert', () => {
    for (const { file, bindings } of modalErrorBindings) {
      const source = readFileSync(join(process.cwd(), file), 'utf8');

      for (const binding of bindings) {
        expect(
          source.includes(`<ModalErrorAlert error={${binding}} />`),
          `${file} tidak menampilkan ${binding} di dalam modal`
        ).toBe(true);
      }
    }
  });
});
