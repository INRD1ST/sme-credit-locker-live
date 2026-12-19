import { ArrowRight, Gavel, Package, ShieldAlert, Umbrella } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { NpaShieldPanel } from '../components/NpaShieldPanel';
import { Button } from '../components/ui';

export function NpaShieldPage() {
  const { navigate, profile } = useApp();

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 rounded-2xl border border-[#E2E8F0] bg-white px-4 py-4 shadow-card sm:flex-row sm:items-center sm:justify-between sm:px-5">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
            <ShieldAlert className="h-[18px] w-[18px]" aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-[16px] font-extrabold tracking-tight text-[#0F172A]">Post-sanction NPA Shield for {profile.shortName}</h2>
            <p className="mt-0.5 text-[12px] leading-relaxed text-slate-500">
              Your always-on guard against stale stock statements, lapsed insurance cover and underinsurance — plus the interest your auction saved.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2 sm:shrink-0">
          <Button variant="secondary" size="sm" onClick={() => navigate('stock-dp')}>
            <Package className="h-3.5 w-3.5" aria-hidden="true" />
            Stock &amp; DP
          </Button>
          <Button variant="secondary" size="sm" onClick={() => navigate('insurance')}>
            <Umbrella className="h-3.5 w-3.5" aria-hidden="true" />
            Insurance
          </Button>
          <Button variant="emerald" size="sm" onClick={() => navigate('loan-auction')}>
            <Gavel className="h-3.5 w-3.5" aria-hidden="true" />
            Loan Auction
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Button>
        </div>
      </div>

      <NpaShieldPanel />
    </div>
  );
}
