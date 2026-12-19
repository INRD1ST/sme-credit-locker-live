import { useEffect, useMemo, useState } from 'react';
import { Coins, Loader2, RefreshCw } from 'lucide-react';
import {
  FOREX_CURRENCIES,
  convertForeignToInr,
  fetchInrForexRates,
  type ForexCurrency,
  type ForexRates,
} from '../lib/govPublicApis';
import { formatDateTime, formatNumberIN } from '../lib/format';
import { Badge, cn } from './ui';

/**
 * Compact "Export Receivables Forex Helper" (USD / EUR / AED / GBP → INR).
 * Live daily rates from open.er-api.com with 12h cache and static fallback.
 */
export function ForexHelper({ className }: { className?: string }) {
  const [rates, setRates] = useState<ForexRates | null>(null);
  const [loading, setLoading] = useState(true);
  const [amount, setAmount] = useState('10000');
  const [currency, setCurrency] = useState<ForexCurrency>('USD');

  const load = async (force = false) => {
    setLoading(true);
    try {
      const next = await fetchInrForexRates(force);
      setRates(next);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const numericAmount = Number(amount);
  const inrValue = useMemo(
    () => (rates ? convertForeignToInr(Number.isFinite(numericAmount) ? numericAmount : 0, currency, rates) : 0),
    [rates, numericAmount, currency],
  );
  const rate = rates?.inrPerUnit[currency] ?? 0;
  const sourceTone = rates?.source === 'live' ? 'emerald' : rates?.source === 'cache' ? 'sky' : 'amber';
  const sourceLabel = rates?.source === 'live' ? 'Live daily rate' : rates?.source === 'cache' ? 'Cached daily rate' : 'Indicative fallback';

  return (
    <section className={cn('card overflow-hidden', className)}>
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 px-4 py-3.5">
        <div className="flex items-start gap-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
            <Coins className="h-[18px] w-[18px]" aria-hidden="true" />
          </span>
          <div>
            <h3 className="text-[13.5px] font-extrabold tracking-tight text-[#0F172A]">Export Receivables Forex Helper</h3>
            <p className="mt-0.5 text-[11px] font-medium text-slate-500">
              Convert foreign buyer invoices to INR at live daily rates — USD · EUR · AED · GBP → INR
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <Badge tone={sourceTone} dot>
            {loading && !rates ? 'Fetching…' : sourceLabel}
          </Badge>
          <button
            type="button"
            onClick={() => void load(true)}
            disabled={loading}
            className="rounded-lg border border-[#E2E8F0] bg-white p-1.5 text-slate-500 transition hover:border-slate-300 hover:text-navy-900 disabled:opacity-50"
            aria-label="Refresh forex rates"
            title="Refresh live rates"
          >
            <RefreshCw className={cn('h-3.5 w-3.5', loading && 'animate-spin')} aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="space-y-3 p-4">
        <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_110px]">
          <label className="block">
            <span className="mb-1 block text-[10px] font-extrabold uppercase tracking-[0.08em] text-slate-500">Invoice amount</span>
            <input
              type="number"
              min={0}
              step="any"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              className="field h-9 py-1.5 text-right font-mono text-[13px] font-bold"
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-[10px] font-extrabold uppercase tracking-[0.08em] text-slate-500">Currency</span>
            <select
              value={currency}
              onChange={(event) => setCurrency(event.target.value as ForexCurrency)}
              className="field h-9 py-1.5 font-mono text-[12.5px] font-bold"
            >
              {FOREX_CURRENCIES.map((code) => (
                <option key={code} value={code}>
                  {code} → INR
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 px-3.5 py-3">
          <p className="text-[9.5px] font-extrabold uppercase tracking-[0.1em] text-emerald-700">Converted receivable value</p>
          <p className="mt-1 text-[21px] font-extrabold leading-tight tracking-tight text-[#0F172A]">
            {loading && !rates ? (
              <span className="inline-flex items-center gap-2 text-[13px] font-semibold text-slate-500">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Fetching daily INR rates…
              </span>
            ) : (
              <>₹{formatNumberIN(inrValue, 2)}</>
            )}
          </p>
          <p className="mt-1 text-[10.5px] font-semibold text-slate-600">
            {currency} 1 = <span className="font-mono font-extrabold text-[#0F172A]">₹{rate.toFixed(4)}</span>
            {rates?.updatedAt ? ` · rates updated ${formatDateTime(rates.updatedAt)}` : ''}
          </p>
        </div>

        {rates && (
          <div className="grid grid-cols-4 gap-1.5">
            {FOREX_CURRENCIES.map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => setCurrency(code)}
                className={cn(
                  'rounded-lg border px-2 py-1.5 text-center transition',
                  currency === code ? 'border-emerald-600 bg-emerald-50 text-emerald-900' : 'border-[#E2E8F0] bg-white text-slate-600 hover:border-slate-300',
                )}
              >
                <span className="block font-mono text-[10.5px] font-extrabold">{code}</span>
                <span className="block font-mono text-[9.5px] font-semibold text-slate-500">₹{rates.inrPerUnit[code].toFixed(2)}</span>
              </button>
            ))}
          </div>
        )}

        <p className="text-[9.5px] leading-relaxed text-slate-400">
          {rates?.note ? `${rates.note} ` : ''}
          Source: open.er-api.com (free, no key). Indicative conversion only — book at your bank&apos;s actual realisation rate. Use this figure for export
          receivables in your Stock &amp; DP and CMA projections.
        </p>
      </div>
    </section>
  );
}
