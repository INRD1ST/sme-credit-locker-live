import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { ToastItem } from '../types';
import { cn } from './ui';

const toneConfig: Record<
  ToastItem['tone'],
  { icon: typeof CheckCircle2; wrap: string; iconClass: string }
> = {
  success: {
    icon: CheckCircle2,
    wrap: 'border-emerald-200 bg-white',
    iconClass: 'text-emerald-600',
  },
  info: {
    icon: Info,
    wrap: 'border-sky-200 bg-white',
    iconClass: 'text-sky-600',
  },
  warning: {
    icon: AlertTriangle,
    wrap: 'border-amber-200 bg-white',
    iconClass: 'text-amber-600',
  },
  error: {
    icon: XCircle,
    wrap: 'border-red-200 bg-white',
    iconClass: 'text-red-600',
  },
};

export function ToastStack() {
  const { toasts, dismissToast } = useApp();

  if (toasts.length === 0) return null;

  return (
    <div
      className="pointer-events-none fixed bottom-36 right-4 z-[70] flex w-[min(390px,calc(100vw-2rem))] flex-col gap-2 md:bottom-4"
      aria-live="polite"
      aria-atomic="false"
    >
      {toasts.map((toast) => {
        const config = toneConfig[toast.tone];
        const Icon = config.icon;
        return (
          <div
            key={toast.id}
            className={cn(
              'pointer-events-auto flex items-start gap-3 rounded-2xl border px-4 py-3 shadow-lift animate-slideInRight',
              config.wrap,
            )}
          >
            <Icon className={cn('mt-0.5 h-[18px] w-[18px] shrink-0', config.iconClass)} aria-hidden="true" />
            <p className="flex-1 text-[12.5px] font-semibold leading-relaxed text-navy-950">{toast.message}</p>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              className="-mr-1 -mt-0.5 rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-navy-900"
              aria-label="Dismiss notification"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
