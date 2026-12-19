import { AlertTriangle, ExternalLink, KeyRound, RefreshCw, Server, ShieldCheck } from 'lucide-react';
import { SUPABASE_CONFIG_MESSAGE, SUPABASE_CONFIGURED } from '../lib/supabase';

/**
 * Shown instead of a blank white page when the deployment is missing Supabase env vars.
 * Never displays secret values — only key names and the public project URL host.
 */
export function ConfigErrorScreen({ isVerifyRoute = false }: { isVerifyRoute?: boolean }) {
  if (SUPABASE_CONFIGURED) return null;
  const host = typeof window !== 'undefined' ? window.location.host : 'local';

  return (
    <div className="hero-grid flex min-h-screen items-center justify-center bg-[#081321] px-4 py-10 text-white">
      <div className="w-full max-w-2xl overflow-hidden rounded-3xl border border-white/10 bg-white text-[#0F172A] shadow-modal">
        <div className="border-b border-[#E2E8F0] bg-gradient-to-r from-[#0B1626] via-[#0F2135] to-[#0C2A2B] px-6 py-5 text-white">
          <div className="flex items-start gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-amber-300/30 bg-amber-400/15 text-amber-200">
              <AlertTriangle className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <p className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-amber-200">Deployment configuration required</p>
              <h1 className="mt-1 text-[21px] font-extrabold leading-tight tracking-tight">SME Credit Locker needs Supabase keys to start</h1>
              <p className="mt-1 text-[12px] leading-relaxed text-slate-200/90">
                The app loaded correctly, but this deployment is missing its Supabase environment variables. Add them in your hosting dashboard and redeploy —
                nothing is wrong with your data.
              </p>
            </div>
          </div>
        </div>

        <div className="space-y-4 p-6">
          <div className="rounded-2xl border border-amber-200 bg-amber-50/80 px-4 py-3 text-[12px] font-semibold leading-relaxed text-amber-950">
            {SUPABASE_CONFIG_MESSAGE}
            <span className="mt-1 block text-[11px] font-medium text-amber-900/90">
              Hosting note: <span className="font-mono">SUPABASE_URL</span> and <span className="font-mono">SUPABASE_ANON_KEY</span> (without the{' '}
              <span className="font-mono">VITE_</span> prefix) are also accepted at build time — but never use a service-role / secret key in the browser.
            </span>
          </div>

          <div>
            <p className="text-[10px] font-extrabold uppercase tracking-[0.12em] text-slate-500">Required environment variables</p>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              <div className="rounded-xl border border-[#E2E8F0] bg-slate-50/70 px-3.5 py-3">
                <p className="flex items-center gap-1.5 font-mono text-[12px] font-extrabold text-[#0F172A]">
                  <KeyRound className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                  VITE_SUPABASE_URL
                </p>
                <p className="mt-1 text-[10.5px] leading-relaxed text-slate-500">
                  Project URL from Supabase → Project Settings → API, e.g. <span className="font-mono">https://&lt;ref&gt;.supabase.co</span> (no{' '}
                  <span className="font-mono">/rest/v1/</span> suffix needed — it is stripped automatically).
                </p>
              </div>
              <div className="rounded-xl border border-[#E2E8F0] bg-slate-50/70 px-3.5 py-3">
                <p className="flex items-center gap-1.5 font-mono text-[12px] font-extrabold text-[#0F172A]">
                  <KeyRound className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                  VITE_SUPABASE_ANON_KEY
                </p>
                <p className="mt-1 text-[10.5px] leading-relaxed text-slate-500">Publishable / anon key. Never use a service-role key in the browser.</p>
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-[#E2E8F0] bg-white px-4 py-3.5">
            <p className="flex items-center gap-1.5 text-[12px] font-extrabold text-[#0F172A]">
              <Server className="h-4 w-4 text-navy-700" aria-hidden="true" />
              Vercel / Netlify fix (live deployment)
            </p>
            <ol className="mt-2 list-decimal space-y-1.5 pl-4 text-[11.5px] leading-relaxed text-slate-600">
              <li>Open your project → <strong>Settings → Environment Variables</strong> (or Site configuration → Environment variables).</li>
              <li>Add both variables above for <strong>Production</strong> (and Preview if needed), then save.</li>
              <li>Go to <strong>Deployments</strong> and trigger <strong>Redeploy</strong> — Vite bakes these values in at build time, so a redeploy is required.</li>
              <li>Ensure <strong>Framework Preset</strong> is Vite (or Other) with build command <span className="font-mono">npm run build</span> and output directory <span className="font-mono">dist</span>.</li>
            </ol>
          </div>

          <div className="rounded-2xl border border-[#E2E8F0] bg-white px-4 py-3.5">
            <p className="flex items-center gap-1.5 text-[12px] font-extrabold text-[#0F172A]">
              <ShieldCheck className="h-4 w-4 text-emerald-600" aria-hidden="true" />
              Local development fix
            </p>
            <p className="mt-1.5 text-[11.5px] leading-relaxed text-slate-600">
              Copy <span className="font-mono">.env.example</span> to <span className="font-mono">.env.local</span>, fill in your Supabase URL and anon key, then restart{' '}
              <span className="font-mono">npm run dev</span> (or rebuild for production).
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4">
            <span className="inline-flex items-center gap-1.5 text-[10.5px] font-semibold text-slate-400">
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              Deployment host: <span className="font-mono">{host}</span> · {isVerifyRoute ? '/verify' : '/'}
            </span>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#059669] px-4 py-2.5 text-[12px] font-extrabold text-white shadow-sm transition hover:bg-[#047857]"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Reload after redeploy
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
