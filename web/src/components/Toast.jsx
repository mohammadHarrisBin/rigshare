import { AlertTriangle, Check, Info, X } from 'lucide-react';

export function Toast({ toast, onClose }) {
  if (!toast) return null;
  const Icon = toast.tone === 'error' ? AlertTriangle : toast.tone === 'info' ? Info : Check;
  return (
    <div className={`toast ${toast.tone || 'ok'}`} role="status" aria-live="polite" key={toast.key}>
      <Icon size={15} aria-hidden="true" />
      <span>{toast.message}</span>
      <button type="button" onClick={onClose} aria-label="Dismiss message"><X size={14} /></button>
    </div>
  );
}
