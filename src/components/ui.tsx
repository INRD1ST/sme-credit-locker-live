import {
  useEffect,
  useId,
  useState,
  type ButtonHTMLAttributes,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { Check, Copy, Info, X } from 'lucide-react';
import { copyToClipboard } from '../lib/files';
import { clamp } from '../lib/format';

export function cn(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(' ');
}

/* ------------------------------------------------------------------ */
/* Button                                                              */
/* ------------------------------------------------------------------ */

type ButtonVariant = 'primary' | 'emerald' | 'secondary' | 'ghost' | 'danger' | 'outline-light';
type ButtonSize = 'sm' | 'md' | 'lg';

const buttonVariants: Record<ButtonVariant, string> = {
  primary: 'btn-primary',
  emerald: 'btn-emerald',
  secondary: 'btn-secondary',
  ghost: 'btn-ghost',
  danger: 'btn-danger',
  'outline-light': 'border border-white/20 bg-white/[0.06] text-white hover:bg-white/[0.12]',
};

const buttonSizes: Record<ButtonSize, string> = {
  sm: 'h-8 gap-1.5 px-3 text-xs',
  md: 'h-10 gap-2 px-4 text-sm',
  lg: 'h-11 gap-2 px-5 text-sm',
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

export function Button({
  variant = 'primary',
  size = 'md',
  className,
  type = 'button',
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={cn('btn', buttonVariants[variant], buttonSizes[size], className)}
      {...rest}
    >
      {children}
    </button>
  );
}

/* ------------------------------------------------------------------ */
/* Badge                                                               */
/* ------------------------------------------------------------------ */

export type BadgeTone = 'emerald' | 'navy' | 'amber' | 'red' | 'slate' | 'sky' | 'violet';

const badgeTones: Record<BadgeTone, string> = {
  emerald: 'bg-emerald-50 text-emerald-700 ring-emerald-600/15',
  navy: 'bg-navy-50 text-navy-800 ring-navy-600/15',
  amber: 'bg-amber-50 text-amber-800 ring-amber-600/20',
  red: 'bg-red-50 text-red-700 ring-red-600/15',
  slate: 'bg-slate-100 text-slate-600 ring-slate-500/15',
  sky: 'bg-sky-50 text-sky-700 ring-sky-600/15',
  violet: 'bg-violet-50 text-violet-700 ring-violet-600/15',
};

const badgeDots: Record<BadgeTone, string> = {
  emerald: 'bg-emerald-500',
  navy: 'bg-navy-600',
  amber: 'bg-amber-500',
  red: 'bg-red-500',
  slate: 'bg-slate-400',
  sky: 'bg-sky-500',
  violet: 'bg-violet-500',
};

export function Badge({
  tone = 'slate',
  dot = false,
  className,
  children,
}: {
  tone?: BadgeTone;
  dot?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-[10.5px] font-bold leading-4 ring-1 ring-inset',
        badgeTones[tone],
        className,
      )}
    >
      {dot && <span className={cn('h-1.5 w-1.5 rounded-full', badgeDots[tone])} aria-hidden="true" />}
      {children}
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Modal                                                               */
/* ------------------------------------------------------------------ */

type ModalSize = 'sm' | 'md' | 'lg' | 'xl' | '2xl' | '3xl';

const modalSizes: Record<ModalSize, string> = {
  sm: 'sm:max-w-md',
  md: 'sm:max-w-lg',
  lg: 'sm:max-w-2xl',
  xl: 'sm:max-w-4xl',
  '2xl': 'sm:max-w-5xl',
  '3xl': 'sm:max-w-6xl',
};

export interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  subtitle?: ReactNode;
  icon?: ReactNode;
  size?: ModalSize;
  children: ReactNode;
  footer?: ReactNode;
  hideClose?: boolean;
  closeOnBackdrop?: boolean;
  bodyClassName?: string;
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  icon,
  size = 'md',
  children,
  footer,
  hideClose = false,
  closeOnBackdrop = true,
  bodyClassName,
}: ModalProps) {
  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !hideClose) onClose();
    };
    // Intentionally do NOT set document.body.style.overflow = 'hidden' — a stuck body lock
    // can make the whole app unscrollable. The portal overlay traps interaction visually instead.
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose, hideClose]);

  if (!open) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[80] flex items-end justify-center overflow-y-auto overscroll-contain bg-navy-950/60 p-0 backdrop-blur-[3px] animate-fadeIn sm:items-center sm:p-6"
      onMouseDown={(event) => {
        if (closeOnBackdrop && event.target === event.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        className={cn(
          'tech-corner-bracket relative flex max-h-[93vh] w-full flex-col overflow-hidden rounded-none border border-emerald-500/25 bg-white shadow-modal animate-slideUp',
          modalSizes[size],
        )}
      >
        <div className="flex items-start gap-3.5 border-b border-slate-200/80 px-5 py-4 sm:px-6 sm:py-5">
          {icon && (
            <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-navy-50 text-navy-800">
              {icon}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <h2 className="text-[17px] font-extrabold tracking-tight text-navy-950 sm:text-lg">{title}</h2>
            {subtitle && <div className="mt-1 text-[12.5px] leading-relaxed text-slate-500">{subtitle}</div>}
          </div>
          {!hideClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close dialog"
              className="-mr-1 -mt-1 rounded-xl p-2 text-slate-400 transition hover:bg-slate-100 hover:text-navy-900"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          )}
        </div>
        <div className={cn('flex-1 overflow-y-auto overscroll-contain px-5 py-5 sm:px-6', bodyClassName)}>{children}</div>
        {footer && (
          <div className="flex flex-col-reverse gap-2 border-t border-slate-200/80 bg-slate-50/70 px-5 py-4 sm:flex-row sm:justify-end sm:px-6">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}

/* ------------------------------------------------------------------ */
/* Toggle                                                              */
/* ------------------------------------------------------------------ */

export function Toggle({
  checked,
  onChange,
  disabled = false,
  label,
  size = 'md',
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  label?: string;
  size?: 'sm' | 'md';
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        'relative inline-flex shrink-0 items-center rounded-full border border-transparent transition-colors duration-200 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50',
        size === 'sm' ? 'h-5 w-9' : 'h-6 w-11',
        checked ? 'bg-emerald-600' : 'bg-slate-300',
      )}
    >
      <span
        className={cn(
          'inline-block transform rounded-full bg-white shadow-sm transition-transform duration-200',
          size === 'sm' ? 'h-4 w-4' : 'h-5 w-5',
          checked ? (size === 'sm' ? 'translate-x-[18px]' : 'translate-x-[22px]') : 'translate-x-0.5',
        )}
      />
    </button>
  );
}

/* ------------------------------------------------------------------ */
/* Progress bar                                                        */
/* ------------------------------------------------------------------ */

export function ProgressBar({
  value,
  tone = 'emerald',
  className,
  height = 'h-2',
  label,
}: {
  value: number;
  tone?: 'emerald' | 'navy' | 'amber' | 'red' | 'sky';
  className?: string;
  height?: string;
  label?: string;
}) {
  const tones: Record<string, string> = {
    emerald: 'bg-emerald-500',
    navy: 'bg-navy-700',
    amber: 'bg-amber-500',
    red: 'bg-red-500',
    sky: 'bg-sky-500',
  };
  return (
    <div
      className={cn('w-full overflow-hidden rounded-full bg-slate-100', height, className)}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(clamp(value, 0, 100))}
      aria-label={label}
    >
      <div
        className={cn('h-full rounded-full transition-[width] duration-700 ease-out', tones[tone])}
        style={{ width: `${clamp(value, 0, 100)}%` }}
      />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Copy button                                                         */
/* ------------------------------------------------------------------ */

export function CopyButton({
  text,
  label,
  className,
  compact = false,
  onCopied,
}: {
  text: string;
  label?: string;
  className?: string;
  compact?: boolean;
  onCopied?: (ok: boolean) => void;
}) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    const ok = await copyToClipboard(text);
    onCopied?.(ok);
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    }
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      title={copied ? 'Copied!' : label ?? 'Copy to clipboard'}
      aria-label={label ?? 'Copy to clipboard'}
      className={cn(
        'inline-flex items-center gap-1.5 rounded-lg font-semibold text-slate-500 transition hover:bg-slate-100 hover:text-navy-900',
        compact ? 'px-1.5 py-1 text-[11px]' : 'border border-slate-200 bg-white px-2.5 py-1.5 text-xs shadow-sm',
        copied && 'text-emerald-700',
        className,
      )}
    >
      {copied ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : <Copy className="h-3.5 w-3.5" aria-hidden="true" />}
      {(label || copied) && <span>{copied ? 'Copied' : label}</span>}
    </button>
  );
}

/* ------------------------------------------------------------------ */
/* Hint                                                                */
/* ------------------------------------------------------------------ */

export function InfoHint({ text, className }: { text: string; className?: string }) {
  return (
    <span
      title={text}
      className={cn('inline-flex cursor-help items-center text-slate-400 transition hover:text-navy-700', className)}
    >
      <Info className="h-3.5 w-3.5" aria-hidden="true" />
      <span className="sr-only">{text}</span>
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Score gauge                                                         */
/* ------------------------------------------------------------------ */

export function ScoreGauge({
  score,
  band,
  size = 168,
  stroke = 12,
  onDark = false,
  caption,
}: {
  score: number;
  band?: string;
  size?: number;
  stroke?: number;
  onDark?: boolean;
  caption?: string;
}) {
  const gradientId = useId().replace(/[^a-zA-Z0-9]/g, '');
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - clamp(score, 0, 100) / 100);

  let from = '#DC2626';
  let to = '#F87171';
  if (score >= 85) {
    from = '#047857';
    to = '#34D399';
  } else if (score >= 70) {
    from = '#0E9F6E';
    to = '#6EE7B7';
  } else if (score >= 50) {
    from = '#B45309';
    to = '#FBBF24';
  }

  return (
    <div
      className="relative inline-flex shrink-0 items-center justify-center"
      style={{ width: size, height: size }}
      role="img"
      aria-label={`Credit readiness score ${score} out of 100${band ? `, ${band}` : ''}`}
    >
      <svg width={size} height={size} className="-rotate-90">
        <defs>
          <linearGradient id={gradientId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={from} />
            <stop offset="100%" stopColor={to} />
          </linearGradient>
        </defs>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={onDark ? 'rgba(255,255,255,0.12)' : '#E2E8F0'}
          strokeWidth={stroke}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={`url(#${gradientId})`}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className="transition-[stroke-dashoffset] duration-700 ease-out"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        {caption && (
          <span
            className={cn(
              'text-[9px] font-bold uppercase tracking-[0.14em]',
              onDark ? 'text-navy-200' : 'text-slate-400',
            )}
          >
            {caption}
          </span>
        )}
        <span
          className={cn(
            'font-extrabold leading-none tracking-tight',
            onDark ? 'text-white' : 'text-navy-950',
          )}
          style={{ fontSize: size * 0.28 }}
        >
          {score}
        </span>
        <span
          className={cn(
            'mt-0.5 text-[10px] font-bold uppercase tracking-[0.12em]',
            onDark ? 'text-navy-300' : 'text-slate-400',
          )}
        >
          / 100
        </span>
        {band && (
          <span
            className={cn(
              'mt-1 text-[11px] font-extrabold',
              onDark ? 'text-emerald-300' : score >= 70 ? 'text-emerald-700' : score >= 50 ? 'text-amber-700' : 'text-red-700',
            )}
          >
            {band}
          </span>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Markdown-lite renderer for AI answers                               */
/* ------------------------------------------------------------------ */

function renderInline(text: string, keyPrefix: string): ReactNode[] {
  const tokens = text.split(/(\*\*[^*]+\*\*|`[^`]+`|_[^_]+_)/g).filter((part) => part !== '');
  return tokens.map((part, index) => {
    const key = `${keyPrefix}-${index}`;
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={key} className="font-bold text-navy-950">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code key={key} className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[0.92em] text-navy-900">
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith('_') && part.endsWith('_') && part.length > 2) {
      return (
        <em key={key} className="italic text-slate-600">
          {part.slice(1, -1)}
        </em>
      );
    }
    return <span key={key}>{part}</span>;
  });
}

export function MarkdownText({ content, className }: { content: string; className?: string }) {
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  const blocks: ReactNode[] = [];
  let listItems: string[] = [];
  let listType: 'ul' | 'ol' | null = null;
  let blockKey = 0;

  const flushList = () => {
    if (listItems.length === 0) return;
    const key = `list-${blockKey}`;
    blockKey += 1;
    const items = listItems.map((item, index) => (
      <li key={`${key}-${index}`} className="pl-1 marker:text-slate-400">
        {renderInline(item, `${key}-${index}`)}
      </li>
    ));
    if (listType === 'ol') {
      blocks.push(
        <ol key={key} className="ml-4 list-decimal space-y-1.5 text-[13px] leading-relaxed text-slate-700">
          {items}
        </ol>,
      );
    } else {
      blocks.push(
        <ul key={key} className="ml-4 list-disc space-y-1.5 text-[13px] leading-relaxed text-slate-700">
          {items}
        </ul>,
      );
    }
    listItems = [];
    listType = null;
  };

  lines.forEach((line) => {
    const trimmed = line.trim();
    if (!trimmed) {
      flushList();
      return;
    }
    if (trimmed.startsWith('### ')) {
      flushList();
      const key = `h3-${blockKey}`;
      blockKey += 1;
      blocks.push(
        <h4 key={key} className="pt-1 text-[14.5px] font-extrabold tracking-tight text-navy-950">
          {renderInline(trimmed.slice(4), key)}
        </h4>,
      );
      return;
    }
    if (trimmed.startsWith('## ') || trimmed.startsWith('# ')) {
      flushList();
      const key = `h2-${blockKey}`;
      blockKey += 1;
      blocks.push(
        <h3 key={key} className="pt-1 text-[15px] font-extrabold tracking-tight text-navy-950">
          {renderInline(trimmed.replace(/^#+\s+/, ''), key)}
        </h3>,
      );
      return;
    }
    const unordered = trimmed.match(/^[-*]\s+(.*)$/);
    if (unordered) {
      if (listType === 'ol') flushList();
      listType = 'ul';
      listItems.push(unordered[1]);
      return;
    }
    const ordered = trimmed.match(/^\d+\.\s+(.*)$/);
    if (ordered) {
      if (listType === 'ul') flushList();
      listType = 'ol';
      listItems.push(ordered[1]);
      return;
    }
    flushList();
    const key = `p-${blockKey}`;
    blockKey += 1;
    blocks.push(
      <p key={key} className="text-[13px] leading-relaxed text-slate-700">
        {renderInline(trimmed, key)}
      </p>,
    );
  });
  flushList();

  return <div className={cn('space-y-2.5', className)}>{blocks}</div>;
}

/* ------------------------------------------------------------------ */
/* Empty state                                                         */
/* ------------------------------------------------------------------ */

export function EmptyState({
  icon,
  title,
  description,
  action,
  tone = 'slate',
}: {
  icon: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
  tone?: 'slate' | 'emerald' | 'amber' | 'red';
}) {
  const tones: Record<string, string> = {
    slate: 'bg-slate-100 text-slate-500',
    emerald: 'bg-emerald-50 text-emerald-700',
    amber: 'bg-amber-50 text-amber-700',
    red: 'bg-red-50 text-red-700',
  };
  return (
    <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
      <div className={cn('flex h-14 w-14 items-center justify-center rounded-2xl', tones[tone])}>{icon}</div>
      <h3 className="mt-4 text-base font-extrabold tracking-tight text-navy-950">{title}</h3>
      {description && <p className="mt-1.5 max-w-md text-[13px] leading-relaxed text-slate-500">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
