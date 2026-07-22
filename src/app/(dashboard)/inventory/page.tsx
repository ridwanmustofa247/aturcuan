import { redirect } from 'next/navigation';

export default function InventoryPage() {
  redirect('/invoices?tab=inventori');
}
