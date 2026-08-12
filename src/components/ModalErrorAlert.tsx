import { AlertTriangle } from 'lucide-react';

type ModalErrorAlertProps = {
  error: string;
};

export default function ModalErrorAlert({ error }: ModalErrorAlertProps) {
  if (!error) return null;

  return (
    <div
      className="alert alert-danger"
      role="alert"
      aria-live="assertive"
      style={{ marginBottom: 16 }}
    >
      <AlertTriangle size={18} aria-hidden="true" />
      <span>{error}</span>
    </div>
  );
}
