import { ExternalLink, Globe2, Landmark, ShieldCheck } from 'lucide-react';
import {
  CERSAI_PUBLIC_SEARCH_URL,
  GST_PORTAL_SEARCH_URL,
  MCA_LOOKUP_URL,
  UDYAM_VERIFY_URL,
  getLandRegistryPortal,
} from '../lib/govPublicApis';
import { cn } from './ui';

/**
 * State-aware official Land Records (Bhulekh / Dharitree / Mahabhumi / Bhoomi / Patta Chitta / AnyROR /
 * Loucha Pathap …) + CERSAI Public Search, GST Portal, Udyam and MCA deep links.
 * Used on Offline Collateral, Government Verifier and Bank BRE screens.
 */
export function OfficialRegistryLinks({
  state,
  gstin,
  cin,
  compact = false,
  className,
}: {
  state?: string;
  gstin?: string;
  cin?: string;
  compact?: boolean;
  className?: string;
}) {
  const portal = getLandRegistryPortal(state);
  const cleanGstin = (gstin ?? '').trim().toUpperCase();
  const links: Array<{ label: string; sublabel: string; href: string; tone: 'emerald' | 'navy' | 'amber' | 'slate' }> = [
    {
      label: portal.portalName,
      sublabel: portal.matched ? `Official ${portal.stateName} land records portal` : 'Find your State Bhulekh / land records portal',
      href: portal.url,
      tone: portal.matched ? 'emerald' : 'slate',
    },
    {
      label: 'CERSAI Public Search',
      sublabel: 'Check registered security interest / charge on collateral',
      href: CERSAI_PUBLIC_SEARCH_URL,
      tone: 'navy',
    },
    {
      label: 'GST Portal — Search Taxpayer',
      sublabel: cleanGstin ? `Cross-check GSTIN ${cleanGstin} filing & registration status` : 'Cross-check GST registration & return filing status',
      href: GST_PORTAL_SEARCH_URL,
      tone: 'amber',
    },
    {
      label: 'Udyam Registration Verify',
      sublabel: 'Confirm MSME Udyam registration number',
      href: UDYAM_VERIFY_URL,
      tone: 'slate',
    },
    {
      label: 'MCA Master Data',
      sublabel: cin ? `Company master data for CIN ${cin}` : 'Company / LLP incorporation & director records',
      href: MCA_LOOKUP_URL,
      tone: 'slate',
    },
  ];

  if (compact) {
    return (
      <div className={cn('flex flex-wrap items-center gap-1.5', className)}>
        {links.map((link) => (
          <a
            key={link.label}
            href={link.href}
            target="_blank"
            rel="noreferrer"
            title={link.sublabel}
            className={cn(
              'inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-extrabold transition',
              link.tone === 'emerald'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:border-emerald-300 hover:bg-emerald-100'
                : link.tone === 'amber'
                  ? 'border-amber-200 bg-amber-50 text-amber-800 hover:border-amber-300 hover:bg-amber-100'
                  : link.tone === 'navy'
                    ? 'border-navy-200 bg-navy-50 text-navy-800 hover:border-navy-300 hover:bg-navy-100'
                    : 'border-[#E2E8F0] bg-white text-slate-600 hover:border-slate-300 hover:text-navy-900',
            )}
          >
            {link.label}
            <ExternalLink className="h-2.5 w-2.5" aria-hidden="true" />
          </a>
        ))}
      </div>
    );
  }

  return (
    <section className={cn('card overflow-hidden', className)}>
      <div className="flex flex-col gap-2 border-b border-slate-100 px-5 py-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
            <Landmark className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-[15px] font-extrabold tracking-tight text-[#0F172A]">Official Registry &amp; Government Deep Links</h3>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[9.5px] font-extrabold text-emerald-700 ring-1 ring-inset ring-emerald-600/15">
                <Globe2 className="h-3 w-3" aria-hidden="true" />
                No API key
              </span>
            </div>
            <p className="mt-0.5 text-[12px] font-medium text-slate-500">
              State mapped from your profile ({portal.stateName}) — 1-click cross-check on official land records, CERSAI, GST, Udyam and MCA portals.
            </p>
          </div>
        </div>
      </div>
      <div className="grid gap-2.5 p-4 sm:grid-cols-2 xl:grid-cols-3">
        {links.map((link) => (
          <a
            key={link.label}
            href={link.href}
            target="_blank"
            rel="noreferrer"
            className={cn(
              'group flex items-start justify-between gap-3 rounded-xl border px-3.5 py-3 transition hover:shadow-card',
              link.tone === 'emerald'
                ? 'border-emerald-200 bg-emerald-50/50 hover:border-emerald-300'
                : link.tone === 'amber'
                  ? 'border-amber-200 bg-amber-50/50 hover:border-amber-300'
                  : link.tone === 'navy'
                    ? 'border-navy-100 bg-navy-50/50 hover:border-navy-200'
                    : 'border-[#E2E8F0] bg-white hover:border-slate-300',
            )}
          >
            <span className="min-w-0">
              <span className="flex items-center gap-1 text-[12px] font-extrabold text-[#0F172A]">
                {link.tone === 'emerald' && <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />}
                {link.label}
              </span>
              <span className="mt-0.5 block text-[10.5px] leading-relaxed text-slate-500">{link.sublabel}</span>
            </span>
            <ExternalLink className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400 transition group-hover:text-navy-900" aria-hidden="true" />
          </a>
        ))}
      </div>
    </section>
  );
}
