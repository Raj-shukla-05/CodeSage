import { AlertCircle } from 'lucide-react';

export function FormError({ message }: { message: string }) {
  if (!message) return null;
  return (
    <div className="form-error" role="alert">
      <AlertCircle size={18} />
      <span>{message}</span>
    </div>
  );
}
