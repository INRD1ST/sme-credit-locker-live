import { useEffect, useMemo, useState } from 'react';
import {
  BadgeCheck,
  Calculator,
  Clock,
  Cpu,
  History,
  Landmark,
  Link2,
  ShieldAlert,
  ShieldCheck,
  User,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { verifyChainIntegrity, type ChainVerificationResult } from '../lib/supabaseStore';
import { formatDateTime, shortHash } from '../lib/format';
import type { ChainEvent } from '../types';
import { Badge, CopyButton, cn } from './ui';

const EVENT_LABELS: Record<string, string> = {
  locker_created: 'Locker Created',
  document_uploaded: 'Document Uploaded',
  itr_parsed: 'ITR Parsed',
  ca_udin_issued: 'CA UDIN Issued',
  ca_cash_book_attested: 'CA Cash Book Attested',
  gov_verified: 'Gov Verified',
  gov_rejected: 'Gov Rejected',
  consent_granted: 'Consent Granted',
  consent_revoked: 'Consent Revoked',
  insurance_policy_activated: 'Insurance Policy Activated',
  bre_sanction_decision: 'BRE Sanction Decision',
  GST_JSON_PARSED: 'GST JSON Parsed',
  BANK_STATEMENT_PARSED: 'Bank Statement Parsed',
  AUCTION_RFQ_PUBLISHED: 'Loan Auction Published',
  AUCTION_CANCELLED: 'Loan Auction Cancelled',
  AUCTION_AWARDED_CONSENT_GRANTED: 'Auction Awarded · Consent Granted',
  VOICE_VAULT_UPDATE: 'Speak to Vault Update',
  PASSPORT_ISSUED: 'Credit Passport Issued',
  PASSPORT_REVOKED: 'Credit Passport Revoked',
  GEO_TAG_SAVED: 'Location Geo-Tagged',
};

const EVENT_TONES: Record<string, 'emerald' | 'red' | 'sky' | 'violet' | 'amber' | 'navy'> = {
  locker_created: 'navy',
  document_uploaded: 'sky',
  itr_parsed: 'violet',
  ca_udin_issued: 'emerald',
  ca_cash_book_attested: 'emerald',
  gov_verified: 'emerald',
  gov_rejected: 'red',
  consent_granted: 'sky',
  consent_revoked: 'red',
  insurance_policy_activated: 'emerald',
  bre_sanction_decision: 'amber',
  GST_JSON_PARSED: 'sky',
  BANK_STATEMENT_PARSED: 'sky',
  AUCTION_RFQ_PUBLISHED: 'sky',
  AUCTION_CANCELLED: 'amber',
  AUCTION_AWARDED_CONSENT_GRANTED: 'emerald',
  VOICE_VAULT_UPDATE: 'violet',
  PASSPORT_ISSUED: 'emerald',
  PASSPORT_REVOKED: 'red',
  GEO_TAG_SAVED: 'sky',
};

function roleLabel(role: string): string {
  switch (role) {
    case 'sme':
      return 'SME Owner';
    case 'ca':
      return 'Chartered Accountant';
    case 'bank':
      return 'Bank / BRE Partner';
    case 'gov':
      return 'Government Verifier';
    default:
      return role;
  }
}

function ActorIcon({ role }: { role: string }) {
  if (role === 'ca') return <Calculator className="h-3.5 w-3.5" aria-hidden="true" />;
  if (role === 'bank') return <Landmark className="h-3.5 w-3.5" aria-hidden="true" />;
  if (role === 'gov') return <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />;
  if (role === 'system') return <Cpu className="h-3.5 w-3.5" aria-hidden="true" />;
  return <User className="h-3.5 w-3.5" aria-hidden="true" />;
}

function eventDescription(event: ChainEvent): string {
  const description = event.metadata && typeof event.metadata.description === 'string' ? event.metadata.description : '';
  if (description) return description;
  const payload = event.metadata && typeof event.metadata.payload === 'object' && event.metadata.payload
    ? (event.metadata.payload as Record<string, unknown>)
    : null;
  if (payload) {
    const parts = Object.entries(payload)
      .filter(([, value]) => value !== null && value !== undefined && typeof value !== 'object')
      .slice(0, 4)
      .map(([key, value]) => `${key}: ${String(value)}`);
    if (parts.length > 0) return parts.join(' · ');
  }
  return event.eventType.replace(/_/g, ' ');
}

export function AuditChainPanel({ lockerId }: { lockerId: string }) {
  const { state } = useApp();
  const events = useMemo(() => state.chainEvents?.[lockerId] ?? [], [state.chainEvents, lockerId]);
  const [verification, setVerification] = useState<ChainVerificationResult | null>(null);
  const [verifying, setVerifying] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setVerifying(true);
    void verifyChainIntegrity(events).then((result) => {
      if (cancelled) return;
      setVerification(result);
      setVerifying(false);
    });
    return () => {
      cancelled = true;
    };
  }, [events]);

  const ordered = useMemo(
    () => [...events].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    [events],
  );
  const chainValid = verification?.valid ?? true;

  return (
    <section className="card overflow-hidden">
      <div className="flex flex-col gap-3 border-b border-slate-100 px-4 py-4 sm:px-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-navy-50 text-navy-800">
            <Link2 className="h-[18px] w-[18px]" aria-hidden="true" />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-[15px] font-extrabold tracking-tight text-navy-950">Tamper-Proof Audit Chain</h3>
              {verifying && !verification ? (
                <Badge tone="slate">Verifying chain…</Badge>
              ) : chainValid ? (
                <Badge tone="emerald">
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  Chain intact · {events.length} event{events.length === 1 ? '' : 's'}
                </Badge>
              ) : (
                <Badge tone="red">
                  <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                  Chain integrity failed
                </Badge>
              )}
            </div>
            <p className="mt-0.5 max-w-3xl text-[12px] leading-relaxed text-slate-500">
              Every critical action is appended to <span className="font-mono">public.mirror_chain_events</span>. Each event stores{' '}
              <span className="font-mono">chain_hash = SHA-256(prev_hash | event_type | payload_hash | timestamp)</span>, so any edit or deletion breaks
              every subsequent hash.
            </p>
          </div>
        </div>
        <div className="flex shrink-0 flex-col items-start gap-1 text-[10.5px] font-semibold text-slate-500 lg:items-end">
          <span className="inline-flex items-center gap-1.5">
            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
            {verification ? `${verification.checked} of ${events.length} hashes recomputed` : 'Recomputing SHA-256 links…'}
          </span>
          {verification && !verification.valid && (
            <span className="text-red-700">
              Broken at #{verification.brokenAtIndex !== undefined ? verification.brokenAtIndex + 1 : '?'} · {verification.reason ?? 'hash mismatch'}
            </span>
          )}
        </div>
      </div>

      {ordered.length === 0 ? (
        <div className="flex flex-col items-center justify-center px-6 py-10 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-500">
            <History className="h-5 w-5" aria-hidden="true" />
          </div>
          <p className="mt-3 text-[14px] font-extrabold text-navy-950">No chained events yet</p>
          <p className="mt-1 max-w-md text-[12px] leading-relaxed text-slate-500">
            Upload a document, issue a CA UDIN, grant consent or record a BRE decision — the event will be hash-chained here automatically.
          </p>
        </div>
      ) : (
        <div className="max-h-[620px] overflow-auto">
          <ol className="divide-y divide-slate-100">
            {ordered.map((event, index) => {
              const broken = verification && !verification.valid && verification.brokenAtId === event.id;
              const seq = ordered.length - index;
              return (
                <li key={event.id} className={cn('px-4 py-4 transition sm:px-5', broken ? 'bg-red-50/70' : 'hover:bg-slate-50/60')}>
                  <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                    <div className="flex min-w-0 items-start gap-3">
                      <span
                        className={cn(
                          'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-[11px] font-extrabold',
                          broken ? 'bg-red-100 text-red-700' : 'bg-navy-900 text-emerald-300',
                        )}
                      >
                        {broken ? <ShieldAlert className="h-4 w-4" aria-hidden="true" /> : `#${seq}`}
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge tone={EVENT_TONES[event.eventType] ?? 'slate'}>{EVENT_LABELS[event.eventType] ?? event.eventType.replace(/_/g, ' ')}</Badge>
                          <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-2 py-0.5 text-[10.5px] font-bold text-slate-600">
                            <ActorIcon role={event.actorRole} />
                            {roleLabel(event.actorRole)}
                          </span>
                          <span className="text-[10.5px] font-medium text-slate-400">{formatDateTime(event.createdAt)}</span>
                        </div>
                        <p className="mt-1.5 text-[12px] font-semibold leading-relaxed text-navy-950">{eventDescription(event)}</p>
                        <div className="mt-2 grid gap-1.5 rounded-xl bg-slate-50 px-3 py-2 sm:grid-cols-3">
                          {[
                            ['Prev hash', event.prevHash],
                            ['Payload hash', event.payloadHash],
                            ['Chain hash', event.chainHash],
                          ].map(([label, value]) => (
                            <div key={label} className="min-w-0">
                              <p className="text-[8.5px] font-extrabold uppercase tracking-[0.1em] text-slate-400">{label}</p>
                              <div className="mt-0.5 flex items-center gap-1">
                                <span className="truncate font-mono text-[10px] font-semibold text-slate-600" title={value}>
                                  {value === 'GENESIS' ? 'GENESIS' : shortHash(value, 10, 8)}
                                </span>
                                <CopyButton text={value} compact />
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                    <details className="w-full shrink-0 lg:w-auto lg:max-w-[300px]">
                      <summary className="cursor-pointer list-none rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-center text-[10.5px] font-bold text-navy-800 transition hover:border-navy-300 hover:bg-slate-50">
                        Inspect event
                      </summary>
                      <pre className="mt-2 max-h-64 w-full overflow-auto whitespace-pre-wrap rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 font-mono text-[10px] leading-relaxed text-slate-600 lg:w-[340px]">
                        {JSON.stringify(
                          {
                            id: event.id,
                            locker_id: event.lockerId,
                            actor_id: event.actorId,
                            actor_role: event.actorRole,
                            event_type: event.eventType,
                            payload_hash: event.payloadHash,
                            prev_hash: event.prevHash,
                            chain_hash: event.chainHash,
                            created_at: event.createdAt,
                            payload: event.metadata?.payload ?? null,
                            metadata: event.metadata
                              ? Object.fromEntries(Object.entries(event.metadata).filter(([key]) => key !== 'payload' && key !== 'payloadJson'))
                              : null,
                          },
                          null,
                          2,
                        )}
                      </pre>
                    </details>
                  </div>
                </li>
              );
            })}
          </ol>
        </div>
      )}
      <div className="flex flex-col gap-1 border-t border-slate-100 bg-slate-50/50 px-5 py-3 text-[11px] font-medium text-slate-500 sm:flex-row sm:items-center sm:justify-between">
        <span>
          Genesis hash: <strong className="font-mono font-bold text-navy-950">GENESIS</strong> · {ordered.length} immutable event{ordered.length === 1 ? '' : 's'} for this locker
        </span>
        <span>Verified locally in your browser with Web Crypto SHA-256</span>
      </div>
    </section>
  );
}
