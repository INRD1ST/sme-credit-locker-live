import { LogOut, RefreshCw, ShieldCheck } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { BRAND_BYLINE } from '../data/catalog';
import { initials } from '../lib/format';
import { AddBusinessModal } from '../components/AddBusinessModal';
import { ToastStack } from '../components/ToastStack';

export function SmeOnboardingPage() {
  const { appUser, signOut, refreshData } = useApp();
  const roleLabel = 'SME Owner';

  return (
    <div className="min-h-screen bg-[#F8F9FB]">
      <header className="border-b border-slate-200/80 bg-white/95 backdrop-blur">
        <div className="mx-auto flex w-full max-w-[1180px] flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-navy-900 to-navy-950 shadow-sm">
              <ShieldCheck className="h-5 w-5 text-emerald-400" aria-hidden="true" />
            </span>
            <div>
              <p className="text-[15px] font-extrabold leading-tight tracking-tight text-navy-950">SME Credit Locker</p>
              <p className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-slate-400">Business Credit Vault · Onboarding</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void refreshData()}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-[11.5px] font-bold text-slate-600 shadow-sm transition hover:border-slate-300 hover:text-navy-900"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Refresh
            </button>
            <div className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 shadow-sm">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-navy-900 text-[11px] font-extrabold text-emerald-300">
                {initials(appUser.full_name || appUser.email || 'SME')}
              </span>
              <div className="min-w-0">
                <p className="truncate text-[11.5px] font-extrabold leading-tight text-navy-950">{appUser.full_name || 'SME Owner'}</p>
                <p className="truncate text-[10px] font-semibold text-slate-500">
                  {roleLabel} · {appUser.email}
                  {appUser.org_name ? ` · ${appUser.org_name}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void signOut()}
                className="ml-1 inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10px] font-bold text-slate-600 transition hover:border-red-200 hover:bg-red-50 hover:text-red-700"
              >
                <LogOut className="h-3 w-3" aria-hidden="true" />
                Sign Out
              </button>
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[920px] px-4 py-6 sm:px-6 lg:py-8">
        <AddBusinessModal variant="inline" />
        <p className="mt-4 text-center text-[10.5px] font-medium text-slate-400">
          Signed in as {appUser.email} · {BRAND_BYLINE}
        </p>
      </main>
      <ToastStack />
    </div>
  );
}
