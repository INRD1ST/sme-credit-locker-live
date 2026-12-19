import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BadgeCheck,
  Ban,
  Calculator,
  Clock,
  Cpu,
  History,
  KeyRound,
  Landmark,
  Lock,
  Plus,
  ShieldCheck,
  Unlock,
  User,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { LENDERS, getLender, getScope } from '../data/catalog';
import {
  formatDate,
  formatDateTime,
  formatExpiryRemaining,
  getConsentStatus,
  shortHash,
} from '../lib/format';
import type { AuditAction, AuditActor, ConsentGrant, ConsentStatus } from '../types';
import { ConsentComposerModal } from '../components/ConsentComposerModal';
import {
  Badge,
  Button,
  CopyButton,
  EmptyState,
  Modal,
  cn,
  type BadgeTone,
} from '../components/ui';

const ACTION_TONES: Record<AuditAction, BadgeTone> = {
  consent_granted: 'emerald',
  consent_revoked: 'red',
  lender_access: 'sky',
  document_viewed: 'navy',
  memo_viewed: 'navy',
  data_room_denied: 'amber',
  tax_paid: 'emerald',
  aa_linked: 'sky',
  aa_synced: 'slate',
  data_imported: 'navy',
  ca_brief_sent: 'emerald',
  pack_exported: 'violet',
  documents_fetched: 'violet',
  document_uploaded: 'navy',
  financials_updated: 'slate',
  ca_certified: 'emerald',
  registry_verified: 'emerald',
  itr_parsed: 'sky',
  stock_updated: 'violet',
  al_statement_updated: 'navy',
  business_profile_updated: 'slate',
  insurance_requirement_updated: 'sky',
  insurance_policy_activated: 'emerald',
  insurance_policy_uploaded: 'emerald',
  contact_message_sent: 'violet',
  business_created: 'emerald',
  vault_restored: 'sky',
  ca_bank_certificate_certified: 'emerald',
  ca_query_raised: 'amber',
  bank_query_raised: 'amber',
  clarification_resolved: 'emerald',
  ca_checklist_updated: 'navy',
  sanction_decision_recorded: 'emerald',
  cersai_readiness_updated: 'sky',
  registry_rejected: 'red',
  cash_bridge_attested: 'emerald',
  cash_book_uploaded: 'sky',
  cash_entry_logged: 'amber',
  cash_entry_removed: 'slate',
  gst_json_parsed: 'sky',
  bank_statement_parsed: 'sky',
  cma_updated: 'slate',
  cma_certified: 'emerald',
  loan_rfq_published: 'sky',
  loan_rfq_cancelled: 'slate',
  loan_auction_awarded: 'emerald',
  voice_vault_update: 'violet',
  passport_issued: 'emerald',
  passport_revoked: 'red',
  geo_tagged: 'sky',
};

function actionLabel(action: string): string {
  return action
    .split('_')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

function ActorIcon({ actor }: { actor: AuditActor }) {
  if (actor === 'Lender') return <Landmark className="h-3.5 w-3.5" aria-hidden="true" />;
  if (actor === 'System') return <Cpu className="h-3.5 w-3.5" aria-hidden="true" />;
  if (actor === 'CA') return <Calculator className="h-3.5 w-3.5" aria-hidden="true" />;
  if (actor === 'Government Verifier') return <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />;
  return <User className="h-3.5 w-3.5" aria-hidden="true" />;
}

function statusBadge(status: ConsentStatus, now: Date, consent: ConsentGrant): { tone: BadgeTone; label: string } {
  if (status === 'revoked') return { tone: 'red', label: 'Revoked' };
  if (status === 'expired') return { tone: 'slate', label: 'Expired' };
  const remaining = new Date(consent.expiresAt).getTime() - now.getTime();
  if (remaining < 48 * 3600 * 1000) return { tone: 'amber', label: 'Expiring soon' };
  return { tone: 'emerald', label: 'Active' };
}

export function ConsentManagerPage() {
  const {
    profile,
    now,
    consentComposerOpen,
    openConsentComposer,
    closeConsentComposer,
    revokeConsent,
  } = useApp();
  const [revokeTarget, setRevokeTarget] = useState<ConsentGrant | null>(null);
  const [lenderFilter, setLenderFilter] = useState<'all' | string>('all');

  const consents = useMemo(
    () => [...profile.consents].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    [profile.consents],
  );
  const activeConsents = consents.filter((consent) => getConsentStatus(consent, now) === 'active');
  const expiringSoon = activeConsents.filter(
    (consent) => new Date(consent.expiresAt).getTime() - now.getTime() < 48 * 3600 * 1000,
  );
  const inactiveConsents = consents.length - activeConsents.length;

  const auditEvents = useMemo(() => {
    return [...profile.auditLog]
      .filter((event) => lenderFilter === 'all' || event.lenderId === lenderFilter)
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  }, [profile.auditLog, lenderFilter]);

  const handleConfirmRevoke = () => {
    if (!revokeTarget) return;
    void revokeConsent(revokeTarget.id);
    setRevokeTarget(null);
  };

  return (
    <div className="space-y-5">
      {/* Intro */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-[18px] font-extrabold tracking-tight text-navy-950">You control who sees what — for how long.</h2>
          <p className="mt-1 max-w-2xl text-[12.5px] leading-relaxed text-slate-500">
            Grant granular, time-bound access to any real Bank / NBFC account by banker email. Consent is stored in <span className="font-mono">public.lender_consents</span> and enforced by PostgreSQL RLS on every locker table and private Storage object — revocation cuts the lender off immediately.
          </p>
        </div>
        <Button variant="primary" onClick={() => openConsentComposer()} className="shrink-0 self-start sm:self-auto">
          <Plus className="h-4 w-4" aria-hidden="true" />
          New Consent Grant
        </Button>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: 'Active consents', value: String(activeConsents.length), hint: 'Lenders with live access', icon: ShieldCheck, tone: 'bg-emerald-50 text-emerald-700' },
          { label: 'Expiring within 48h', value: String(expiringSoon.length), hint: expiringSoon.length > 0 ? 'Renew or let expire' : 'No imminent expiry', icon: Clock, tone: 'bg-amber-50 text-amber-700' },
          { label: 'Revoked / expired', value: String(inactiveConsents), hint: 'No access possible', icon: Ban, tone: 'bg-slate-100 text-slate-500' },
          { label: 'Audit events', value: String(profile.auditLog.length), hint: 'Append-only log', icon: History, tone: 'bg-navy-50 text-navy-800' },
        ].map((stat) => {
          const Icon = stat.icon;
          return (
            <div key={stat.label} className="card flex items-start gap-3 p-4">
              <span className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-xl', stat.tone)}>
                <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="text-[10px] font-extrabold uppercase tracking-[0.1em] text-slate-400">{stat.label}</p>
                <p className="mt-0.5 text-[21px] font-extrabold leading-tight text-navy-950">{stat.value}</p>
                <p className="mt-0.5 truncate text-[11px] font-medium text-slate-500">{stat.hint}</p>
              </div>
            </div>
          );
        })}
      </div>

      {/* Consent grants */}
      <section>
        <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h3 className="text-[15px] font-extrabold tracking-tight text-navy-950">Consent grants</h3>
            <p className="mt-0.5 text-[12px] font-medium text-slate-500">
              Scoped to specific lenders, documents and expiry windows. Revocation is immediate and irreversible.
            </p>
          </div>
          <span className="text-[10.5px] font-semibold text-slate-400">Database-enforced via RLS · public.lender_consents</span>
        </div>

        {consents.length === 0 ? (
          <div className="card">
            <EmptyState
              icon={<ShieldCheck className="h-6 w-6" aria-hidden="true" />}
              title="No consent grants yet"
              description="Banks and NBFCs cannot see any documents until you create a scoped, time-bound consent grant."
              action={
                <Button variant="primary" onClick={() => openConsentComposer()}>
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Create first consent grant
                </Button>
              }
            />
          </div>
        ) : (
          <div className="grid gap-4 xl:grid-cols-2">
            {consents.map((consent) => {
              const lender = getLender(consent.lenderId);
              const status = getConsentStatus(consent, now);
              const badge = statusBadge(status, now, consent);
              const isActive = status === 'active';
              return (
                <article
                  key={consent.id}
                  className={cn(
                    'card flex flex-col p-5 transition duration-200',
                    isActive ? 'border-slate-200/80' : 'bg-slate-50/40',
                  )}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <span
                        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[10.5px] font-extrabold"
                        style={{ backgroundColor: lender.bg, color: lender.color }}
                      >
                        {lender.short}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-[14px] font-extrabold tracking-tight text-navy-950">{lender.name}</p>
                        <p className="mt-0.5 truncate text-[10.5px] font-semibold text-slate-500">
                          {consent.lenderEmail ?? `${lender.category} · ${lender.productHint}`}
                        </p>
                      </div>
                    </div>
                    <Badge tone={badge.tone} dot className="shrink-0">
                      {badge.label}
                    </Badge>
                  </div>

                  <p className="mt-3 text-[12px] font-medium leading-relaxed text-slate-600">{consent.purpose}</p>

                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {consent.scopes.map((scopeId) => (
                      <span
                        key={scopeId}
                        className={cn(
                          'rounded-lg px-2 py-1 text-[10.5px] font-bold ring-1 ring-inset',
                          isActive ? 'bg-navy-50 text-navy-800 ring-navy-600/10' : 'bg-slate-100 text-slate-500 ring-slate-300/40',
                        )}
                      >
                        {getScope(scopeId).label}
                      </span>
                    ))}
                  </div>

                  <div className="mt-4 grid gap-x-5 gap-y-2 rounded-xl border border-slate-200/80 bg-white px-3.5 py-3 text-[11.5px] sm:grid-cols-2">
                    <div>
                      <p className="text-[9.5px] font-extrabold uppercase tracking-[0.1em] text-slate-400">Created</p>
                      <p className="mt-0.5 font-bold text-navy-950">{formatDateTime(consent.createdAt)}</p>
                    </div>
                    <div>
                      <p className="text-[9.5px] font-extrabold uppercase tracking-[0.1em] text-slate-400">
                        {status === 'revoked' ? 'Revoked' : status === 'expired' ? 'Expired' : 'Expires'}
                      </p>
                      <p className="mt-0.5 font-bold text-navy-950">
                        {status === 'revoked' && consent.revokedAt
                          ? formatDateTime(consent.revokedAt)
                          : status === 'expired'
                            ? formatDateTime(consent.expiresAt)
                            : `${formatDateTime(consent.expiresAt)} · ${formatExpiryRemaining(consent.expiresAt, now)}`}
                      </p>
                    </div>
                    <div>
                      <p className="text-[9.5px] font-extrabold uppercase tracking-[0.1em] text-slate-400">Access mode</p>
                      <p className="mt-0.5 flex items-center gap-1.5 font-bold text-navy-950">
                        {consent.readOnly ? (
                          <>
                            <Lock className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                            Read-only · downloads disabled
                          </>
                        ) : (
                          <>
                            <Unlock className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
                            Read &amp; download allowed
                          </>
                        )}
                      </p>
                    </div>
                    <div>
                      <p className="text-[9.5px] font-extrabold uppercase tracking-[0.1em] text-slate-400">Expiry window</p>
                      <p className="mt-0.5 font-bold text-navy-950">
                        {consent.expiryOption === '24h' ? '24 hours' : consent.expiryOption === '7d' ? '7 days' : '30 days'}
                      </p>
                    </div>
                  </div>

                  <div className="mt-3 rounded-xl bg-slate-50 px-3.5 py-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="flex items-center gap-1.5 text-[9.5px] font-extrabold uppercase tracking-[0.1em] text-slate-400">
                        <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                        SHA-256 access token
                      </p>
                      <CopyButton text={consent.token} compact />
                    </div>
                    <p className="mt-1 break-all font-mono text-[10.5px] leading-relaxed text-slate-600" title={consent.token}>
                      {shortHash(consent.token, 24, 16)}
                    </p>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center gap-2">
                    {isActive ? (
                      <>
                        {consent.lenderEmail && <CopyButton text={consent.lenderEmail} label="Copy banker email" compact />}
                        <Button variant="danger" size="sm" onClick={() => setRevokeTarget(consent)}>
                          <Ban className="h-3.5 w-3.5" aria-hidden="true" />
                          Revoke Consent
                        </Button>
                      </>
                    ) : (
                      <>
                        <Button variant="secondary" size="sm" onClick={() => openConsentComposer(consent.lenderId)}>
                          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                          Grant new consent
                        </Button>
                        <span className="text-[11px] font-semibold text-slate-400">
                          {status === 'revoked'
                            ? `Access ended ${consent.revokedAt ? formatDate(consent.revokedAt) : 'earlier'}.`
                            : `Consent lapsed on ${formatDate(consent.expiresAt)}.`}
                        </span>
                      </>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Audit log */}
      <section className="card overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-slate-100 px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-navy-50 text-navy-800">
              <History className="h-[18px] w-[18px]" aria-hidden="true" />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-[15px] font-extrabold tracking-tight text-navy-950">Consent audit log</h3>
                <Badge tone="navy">
                  <Lock className="h-3 w-3" aria-hidden="true" />
                  Append-only
                </Badge>
              </div>
              <p className="mt-0.5 text-[12px] font-medium text-slate-500">
                Every grant, access, revocation and data event is recorded with a SHA-256 token. No edit or delete controls exist.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="audit-lender-filter" className="text-[11px] font-bold text-slate-500">
              Filter by lender
            </label>
            <select
              id="audit-lender-filter"
              value={lenderFilter}
              onChange={(event) => setLenderFilter(event.target.value)}
              className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-[12px] font-bold text-navy-950 focus:border-navy-500 focus:outline-none focus:ring-2 focus:ring-navy-500/15"
            >
              <option value="all">All lenders &amp; system</option>
              {LENDERS.map((lender) => (
                <option key={lender.id} value={lender.id}>
                  {lender.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {auditEvents.length === 0 ? (
          <EmptyState
            icon={<History className="h-6 w-6" aria-hidden="true" />}
            title="No audit events for this filter"
            description="Choose another lender or view all events to inspect the full append-only trail."
          />
        ) : (
          <>
            {/* Mobile audit cards */}
            <div className="space-y-3 p-4 md:hidden">
              {auditEvents.map((event) => (
                <article key={event.id} className="rounded-2xl border border-[#E2E8F0] bg-white p-4 shadow-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-2 py-1 text-[10.5px] font-bold text-slate-600">
                      <ActorIcon actor={event.actor} />
                      {event.actor}
                    </span>
                    <span className="text-[10.5px] font-semibold text-slate-500">
                      {formatDate(event.timestamp)} ·{' '}
                      {new Intl.DateTimeFormat('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true }).format(new Date(event.timestamp))}
                    </span>
                  </div>
                  <div className="mt-2">
                    <Badge tone={ACTION_TONES[event.action] ?? 'slate'}>{actionLabel(event.action)}</Badge>
                  </div>
                  <p className="mt-2 text-[11.5px] font-medium leading-relaxed text-slate-600">{event.detail}</p>
                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5 rounded-xl bg-slate-50 px-3 py-2">
                    <span className="hash" title={event.token}>
                      {shortHash(event.token, 12, 10)}
                    </span>
                    <CopyButton text={event.token} compact />
                    <span className="text-[9.5px] font-medium text-slate-400">SHA-256 token</span>
                  </div>
                </article>
              ))}
            </div>

            {/* Desktop audit table */}
            <div className="hidden max-h-[540px] overflow-auto md:block">
              <table className="w-full min-w-[980px] border-collapse text-left">
                <thead className="table-head sticky top-0 z-10">
                <tr>
                  <th className="px-5 py-3">Timestamp</th>
                  <th className="px-4 py-3">Actor</th>
                  <th className="px-4 py-3">Event</th>
                  <th className="px-4 py-3">Details</th>
                  <th className="px-5 py-3">Token (SHA-256)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {auditEvents.map((event) => (
                  <tr key={event.id} className="align-top transition hover:bg-slate-50/70">
                    <td className="whitespace-nowrap px-5 py-3.5">
                      <p className="text-[11.5px] font-bold text-navy-950">{formatDate(event.timestamp)}</p>
                      <p className="mt-0.5 text-[10.5px] font-medium text-slate-400">
                        {new Intl.DateTimeFormat('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true }).format(
                          new Date(event.timestamp),
                        )}
                      </p>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5">
                      <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-2 py-1 text-[10.5px] font-bold text-slate-600">
                        <ActorIcon actor={event.actor} />
                        {event.actor}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5">
                      <Badge tone={ACTION_TONES[event.action] ?? 'slate'}>{actionLabel(event.action)}</Badge>
                    </td>
                    <td className="max-w-[360px] px-4 py-3.5">
                      <p className="text-[11.5px] font-medium leading-relaxed text-slate-600">{event.detail}</p>
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5">
                      <div className="flex items-center gap-1">
                        <span className="hash" title={event.token}>
                          {shortHash(event.token, 10, 8)}
                        </span>
                        <CopyButton text={event.token} compact />
                      </div>
                    </td>
                  </tr>
                ))}
                </tbody>
              </table>
            </div>
          </>
        )}
        <div className="flex flex-col gap-1 border-t border-slate-100 bg-slate-50/50 px-5 py-3 text-[11px] font-medium text-slate-500 sm:flex-row sm:items-center sm:justify-between">
          <span>
            Showing <strong className="font-bold text-navy-950">{auditEvents.length}</strong> of {profile.auditLog.length} audit event{profile.auditLog.length === 1 ? '' : 's'} for {profile.shortName}
          </span>
          <span>Tokens are SHA-256 digests · sandbox environment</span>
        </div>
      </section>

      <p className="text-[11px] leading-relaxed text-slate-400">
        Consent enforcement note: grants are written to <span className="font-mono">public.lender_consents</span> and enforced by PostgreSQL Row-Level Security for lockers, documents, messages and the private <span className="font-mono">credit-documents</span> Storage bucket. Revoking a grant sets <span className="font-mono">status = &apos;revoked&apos;</span> and <span className="font-mono">revoked_at = now()</span>.
      </p>

      <ConsentComposerModal open={consentComposerOpen} onClose={closeConsentComposer} />

      <Modal
        open={Boolean(revokeTarget)}
        onClose={() => setRevokeTarget(null)}
        title="Revoke consent immediately?"
        subtitle={
          revokeTarget
            ? `${getLender(revokeTarget.lenderId).name} will lose access to ${profile.shortName}'s data room, documents and credit memo the moment you confirm.`
            : undefined
        }
        icon={<AlertTriangle className="h-5 w-5 text-red-600" aria-hidden="true" />}
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setRevokeTarget(null)}>
              Keep access
            </Button>
            <Button variant="danger" onClick={handleConfirmRevoke}>
              <Ban className="h-4 w-4" aria-hidden="true" />
              Revoke Consent
            </Button>
          </>
        }
      >
        {revokeTarget && (
          <div className="space-y-3">
            <div className="rounded-xl border border-red-200 bg-red-50/70 px-4 py-3 text-[12.5px] leading-relaxed text-red-900">
              <strong>This action cannot be undone.</strong> {getLender(revokeTarget.lenderId).name} will see an “Access Restricted” screen on their next action. A new consent grant would be required to restore access.
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3 text-[12px] leading-relaxed text-slate-600">
              <p>
                <strong className="font-bold text-navy-950">Consent:</strong> {revokeTarget.purpose}
              </p>
              <p className="mt-1">
                <strong className="font-bold text-navy-950">Scopes:</strong> {revokeTarget.scopes.map((scopeId) => getScope(scopeId).label).join(', ')}
              </p>
              <p className="mt-1 break-all font-mono text-[10.5px] text-slate-500">Token: {revokeTarget.token}</p>
            </div>
            <p className="text-[11.5px] leading-relaxed text-slate-500">
              A <strong>Consent Revoked</strong> event with the original SHA-256 access token will be appended to the immutable audit log.
            </p>
          </div>
        )}
      </Modal>
    </div>
  );
}
