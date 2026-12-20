import React, { createContext, useCallback, useContext, useState } from 'react';
import { X } from 'lucide-react';

export type ToastTone = 'success' | 'error' | 'warning' | 'info';

export interface ToastItem {
  id: string;
  title: string;
  description?: string;
  tone: ToastTone;
}

interface ToastContextValue {
  showToast: (toast: Omit<ToastItem, 'id'>) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

const BAR_CLASS: Record<ToastTone, string> = {
  success: 'border-l-swiggy-green',
  error: 'border-l-swiggy-red',
  warning: 'border-l-swiggy-yellow',
  info: 'border-l-swiggy-orange',
};

export function ToastCard({
  toast,
  onDismiss,
}: {
  toast: ToastItem;
  onDismiss?: () => void;
}) {
  return (
    <div
      role="status"
      className={`flex items-start justify-between gap-3 rounded-card border border-swiggy-border border-l-4 ${BAR_CLASS[toast.tone]} bg-swiggy-white p-3.5 shadow-swiggy-card max-w-sm w-full`}
    >
      <div>
        <div className="text-[13px] font-bold text-swiggy-text-primary">{toast.title}</div>
        {toast.description && (
          <div className="text-[12px] text-swiggy-text-secondary mt-0.5">{toast.description}</div>
        )}
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss notification"
          className="rounded p-1 text-swiggy-text-secondary hover:bg-swiggy-bg-grey"
        >
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismiss = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback(
    (toast: Omit<ToastItem, 'id'>) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev.slice(-3), { ...toast, id }]);
      window.setTimeout(() => dismiss(id), 4200);
    },
    [dismiss],
  );

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      <div
        aria-live="polite"
        className="fixed bottom-20 md:bottom-6 right-4 z-50 flex flex-col gap-2 pointer-events-none"
      >
        {toasts.map((t) => (
          <div key={t.id} className="pointer-events-auto">
            <ToastCard toast={t} onDismiss={() => dismiss(t.id)} />
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used within ToastProvider');
  return ctx;
}
