import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Globe, Sparkles, X } from 'lucide-react';
import { cn } from './ui';

export function RegionStatusPill({
  surface = 'light',
  compact = false,
  align = 'right',
  className,
}: {
  surface?: 'light' | 'dark';
  compact?: boolean;
  align?: 'left' | 'right';
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (event: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div ref={wrapRef} className={cn('relative inline-flex', className)}>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-haspopup="dialog"
        title="Coverage: Live production rails for India · Open for global testing"
        className={cn(
          'inline-flex items-center gap-1.5 rounded-full border font-extrabold transition',
          compact ? 'px-2.5 py-1 text-[10px]' : 'px-3 py-1.5 text-[10.5px]',
          surface === 'dark'
            ? 'border-violet-300/30 bg-white/[0.07] text-slate-100 hover:border-violet-300/50 hover:bg-white/[0.12]'
            : 'border-violet-200 bg-violet-50/75 text-navy-900 hover:border-violet-300 hover:bg-violet-50',
        )}
      >
        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.7)]" aria-hidden="true" />
        <Globe className={cn('h-3 w-3 shrink-0', surface === 'dark' ? 'text-violet-300' : 'text-violet-600')} aria-hidden="true" />
        <span className="whitespace-nowrap">India Live</span>
        <span className={surface === 'dark' ? 'text-white/35' : 'text-slate-300'}>·</span>
        <span className={cn('whitespace-nowrap', surface === 'dark' ? 'text-violet-200' : 'text-violet-700')}>
          {compact ? 'Global Test' : 'Global Test Mode'}
        </span>
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Regional coverage and global testing information"
          className={cn(
            'absolute top-[calc(100%+8px)] z-50 w-[min(340px,calc(100vw-1.5rem))] overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white p-4 text-left text-ink shadow-modal animate-slideUp',
            align === 'left' ? 'left-0' : 'right-0',
          )}
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="inline-flex items-center gap-1.5 font-mono text-[9.5px] font-bold uppercase tracking-[0.12em] text-violet-700">
                <Sparkles className="h-3 w-3" aria-hidden="true" />
                BOM Protocol Corridor Status
              </p>
              <p className="mt-1 text-[13px] font-extrabold text-[#0F172A]">India Live · Open for Global Testing</p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close regional status"
              className="rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-navy-900"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          <div className="mt-3 space-y-2.5 text-[11px] leading-relaxed text-slate-600">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-2.5">
              <p className="flex items-center gap-1.5 font-extrabold text-emerald-900">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
                Live Production Rails — India
              </p>
              <p className="mt-1 text-emerald-950/85">
                Full statutory underwriting for Indian MSMEs: GSTIN, GSTR-1/3B, ITR JSON, Udyam, Bank CSV, RBI Nayak WC, CA UDIN &amp; Patta Registry.
              </p>
            </div>

            <div className="rounded-xl border border-violet-200 bg-violet-50/70 p-2.5">
              <p className="flex items-center gap-1.5 font-extrabold text-violet-900">
                <Globe className="h-3.5 w-3.5 shrink-0 text-violet-600" aria-hidden="true" />
                Testable from Any Country
              </p>
              <p className="mt-1 text-violet-950/85">
                International founders, lenders, and reviewers can create an account using sample IDs to test the full vault, AI copilot, SHA-256 proofs, and blind Reverse Loan Auction.
              </p>
            </div>

            <p className="border-t border-slate-100 pt-2 font-mono text-[10px] font-semibold text-slate-500">
              Next corridors on roadmap: UAE / MENA &amp; APAC rails
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
