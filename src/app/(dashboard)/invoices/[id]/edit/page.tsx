'use client';

import { use, useEffect, useState } from 'react';
import InvoiceEditor, { type EditableInvoice } from '@/components/invoices/InvoiceEditor';

export default function EditInvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [invoice, setInvoice] = useState<EditableInvoice | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    void fetch(`/api/invoices/${id}`)
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data?.error || 'Gagal memuat invoice');
        if (data.status !== 'DRAFT') throw new Error('Hanya draft yang dapat diubah');
        setInvoice(data);
      })
      .catch((reason) => setError(reason instanceof Error ? reason.message : 'Gagal memuat invoice'));
  }, [id]);

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Edit Invoice</h1>
          <p className="page-subtitle">Perubahan hanya tersedia selama invoice masih draft</p>
        </div>
      </div>
      {error ? (
        <div className="alert alert-danger">{error}</div>
      ) : invoice ? (
        <InvoiceEditor invoice={invoice} />
      ) : (
        <div className="empty-state">Memuat invoice…</div>
      )}
    </div>
  );
}
