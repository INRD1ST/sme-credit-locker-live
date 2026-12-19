import type { ReactNode } from 'react';
import { CopyButton } from './ui';

export function RoleEmptyState({
  icon,
  badge,
  title,
  description,
  email,
  emailLabel,
  children,
}: {
  icon: ReactNode;
  badge: string;
  title: string;
  description: string;
  email?: string;
  emailLabel?: string;
  children?: ReactNode;
}) {
  return (
    <div className="mx-auto max-w-3xl">
      <section className="card overflow-hidden">
        <div className="hero-grid relative overflow-hidden bg-gradient-to-br from-navy-950 via-navy-900 to-[#173B66] px-6 py-8 text-center text-white sm:px-10 sm:py-10">
          <div className="pointer-events-none absolute -right-20 -top-24 h-64 w-64 rounded-full bg-emerald-400/10 blur-3xl" aria-hidden="true" />
          <div className="relative z-10 mx-auto flex h-16 w-16 items-center justify-center rounded-2xl border border-white/15 bg-white/[0.07] text-emerald-300">
            {icon}
          </div>
          <div className="relative z-10 mt-4 flex justify-center">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300/30 bg-emerald-300/10 px-3 py-1 text-[10.5px] font-extrabold uppercase tracking-[0.12em] text-emerald-200">
              {badge}
            </span>
          </div>
          <h2 className="relative z-10 mt-3 text-2xl font-extrabold tracking-tight sm:text-[27px]">{title}</h2>
          <p className="relative z-10 mx-auto mt-2 max-w-xl text-[13px] leading-relaxed text-navy-100/90">{description}</p>
        </div>
        <div className="space-y-4 px-6 py-6 sm:px-10">
          {email && (
            <div className="rounded-2xl border border-navy-100 bg-navy-50/60 px-4 py-3.5">
              <p className="text-[9.5px] font-extrabold uppercase tracking-[0.11em] text-navy-600">{emailLabel ?? 'Your account email'}</p>
              <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
                <p className="break-all font-mono text-[14px] font-extrabold text-navy-950">{email}</p>
                <CopyButton text={email} label="Copy email" compact />
              </div>
            </div>
          )}
          {children}
        </div>
      </section>
    </div>
  );
}
