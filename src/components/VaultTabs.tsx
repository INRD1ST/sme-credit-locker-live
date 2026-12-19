import { Building2, FileText, Link2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { OFFLINE_COLLATERAL_CATEGORIES } from '../data/catalog';
import { cn } from './ui';

export function VaultTabs({ active }: { active: 'documents' | 'collateral' | 'audit' }) {
  const { profile, navigate, state } = useApp();
  const offlineCount = profile.docs.filter((doc) => OFFLINE_COLLATERAL_CATEGORIES.includes(doc.category)).length;
  const onlineCount = profile.docs.length - offlineCount;
  const chainCount = state.chainEvents?.[profile.id]?.length ?? 0;

  const tabs = [
    {
      id: 'documents' as const,
      label: 'Online Vault Documents',
      hint: `${onlineCount} documents · ITR .json parser`,
      icon: FileText,
      page: 'locker' as const,
    },
    {
      id: 'collateral' as const,
      label: 'Offline Collateral & Physical Records',
      hint: `${offlineCount} records · A&L editor · registry status`,
      icon: Building2,
      page: 'collateral' as const,
    },
    {
      id: 'audit' as const,
      label: 'Audit Chain',
      hint: `${chainCount} hash-chained event${chainCount === 1 ? '' : 's'} · tamper-proof`,
      icon: Link2,
      page: 'audit-chain' as const,
    },
  ];

  return (
    <div className="flex flex-col gap-2 rounded-2xl border border-slate-200/80 bg-white p-1.5 shadow-card sm:flex-row">
      {tabs.map((tab) => {
        const Icon = tab.icon;
        const selected = active === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            onClick={() => navigate(tab.page)}
            aria-current={selected ? 'page' : undefined}
            className={cn(
              'flex flex-1 items-center gap-3 rounded-xl px-3.5 py-2.5 text-left transition',
              selected ? 'bg-navy-900 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-50',
            )}
          >
            <span
              className={cn(
                'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl',
                selected ? 'bg-white/10 text-emerald-300' : 'bg-slate-100 text-navy-800',
              )}
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
            </span>
            <span className="min-w-0">
              <span className={cn('block truncate text-[12.5px] font-extrabold', selected ? 'text-white' : 'text-navy-950')}>
                {tab.label}
              </span>
              <span className={cn('mt-0.5 block truncate text-[10.5px] font-semibold', selected ? 'text-navy-200' : 'text-slate-400')}>
                {tab.hint}
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
