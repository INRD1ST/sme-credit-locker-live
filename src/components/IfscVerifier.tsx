import { useEffect, useState, type FormEvent } from 'react';
import {
  Building2,
  CheckCircle2,
  Landmark,
  Loader2,
  Search,
  Wifi,
  WifiOff,
  XCircle,
} from 'lucide-react';
import { verifyIfsc, type IfscResult } from '../lib/indiaVerify';
import { Badge, Button, cn } from './ui';

function ServiceFlag({ label, value }: { label: string; value?: boolean }) {
  if (value === undefined) {
    return (
      <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-1 text-[10.5px] font-bold text-slate-500">
        {label} · n/a
      </span>
    );
  }
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-md px-2 py-1 text-[10.5px] font-bold',
        value ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700',
      )}
    >
      {value ? <CheckCircle2 className="h-3 w-3" aria-hidden="true" /> : <XCircle className="h-3 w-3" aria-hidden="true" />}
      {label} {value ? 'Yes' : 'No'}
    </span>
  );
}

export function IfscVerifier({
  defaultIfsc = 'SBIN0000300',
  compact = false,
  heading = 'Live Bank IFSC Verifier',
}: {
  defaultIfsc?: string;
  compact?: boolean;
  heading?: string;
}) {
  const [ifsc, setIfsc] = useState(defaultIfsc);
  const [result, setResult] = useState<IfscResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setIfsc(defaultIfsc);
    setResult(null);
    setError(null);
  }, [defaultIfsc]);

  const handleVerify = async (event?: FormEvent) => {
    event?.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const response = await verifyIfsc(ifsc);
      setResult(response);
      setIfsc(response.ifsc);
    } catch (err) {
      setResult(null);
      setError(err instanceof Error ? err.message : 'Could not verify this IFSC.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={cn('rounded-2xl border border-slate-200 bg-slate-50/70', compact ? 'p-3.5' : 'p-4')}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-[0.1em] text-slate-500">
          <Landmark className="h-3.5 w-3.5 text-navy-700" aria-hidden="true" />
          {heading}
        </p>
        <div className="flex items-center gap-1.5">
          <Badge tone="emerald">Live · no API key</Badge>
          <span className="text-[10px] font-semibold text-slate-400">ifsc.razorpay.com</span>
        </div>
      </div>

      <form onSubmit={(event) => void handleVerify(event)} className="mt-3 flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input
            type="text"
            value={ifsc}
            onChange={(event) => setIfsc(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 11))}
            placeholder="e.g. SBIN0000300 or HDFC0000240"
            aria-label="IFSC code"
            spellCheck={false}
            className="field h-10 py-2 pl-9 font-mono text-[12.5px] font-semibold uppercase tracking-wide"
          />
        </div>
        <Button type="submit" variant="primary" className="h-10 shrink-0" disabled={loading || ifsc.length !== 11}>
          {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Wifi className="h-4 w-4" aria-hidden="true" />}
          {loading ? 'Verifying…' : 'Verify IFSC'}
        </Button>
      </form>

      {error && (
        <p className="mt-2.5 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-[11.5px] font-semibold text-red-800" role="alert">
          {error}
        </p>
      )}

      {result && (
        <div className="mt-3 rounded-xl border border-slate-200 bg-white p-3.5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="flex items-start gap-2.5">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-navy-50 text-navy-800">
                <Building2 className="h-4 w-4" aria-hidden="true" />
              </span>
              <div>
                <p className="text-[13px] font-extrabold text-navy-950">{result.bank}</p>
                <p className="mt-0.5 text-[11.5px] font-semibold text-slate-600">{result.branch}</p>
                <p className="mt-0.5 text-[11px] font-medium text-slate-500">
                  {result.city}, {result.state}
                  {result.micr ? ` · MICR ${result.micr}` : ''}
                </p>
              </div>
            </div>
            <Badge tone={result.source === 'live' ? 'emerald' : 'amber'} dot>
              {result.source === 'live' ? (
                <>
                  <Wifi className="h-3 w-3" aria-hidden="true" />
                  Live response
                </>
              ) : (
                <>
                  <WifiOff className="h-3 w-3" aria-hidden="true" />
                  Offline fallback
                </>
              )}
            </Badge>
          </div>
          {result.address && <p className="mt-2 text-[10.5px] leading-relaxed text-slate-500">{result.address}</p>}
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            <ServiceFlag label="NEFT" value={result.neft} />
            <ServiceFlag label="RTGS" value={result.rtgs} />
            <ServiceFlag label="IMPS" value={result.imps} />
            <ServiceFlag label="UPI" value={result.upi} />
          </div>
          {result.note && <p className="mt-2 text-[10.5px] leading-relaxed text-amber-700">{result.note}</p>}
        </div>
      )}
    </div>
  );
}
