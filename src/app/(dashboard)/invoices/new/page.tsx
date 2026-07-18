import InvoiceEditor from '@/components/invoices/InvoiceEditor';

export default function NewInvoicePage() {
  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Buat Invoice</h1>
          <p className="page-subtitle">Susun invoice baru dan simpan sebagai draft</p>
        </div>
      </div>
      <InvoiceEditor />
    </div>
  );
}
