import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  Clock,
  KeyRound,
  Landmark,
  Loader2,
  Lock,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { AVAILABLE_AA_ACCOUNTS } from '../data/catalog';
import { randomHex, sha256Hex } from '../lib/crypto';
import {
  expiryFromOption,
  expiryOptionLabel,
  formatDate,
  formatDateTime,
  shortHash,
} from '../lib/format';
import type { BankAccount, ConsentExpiryOption } from '../types';
import { IfscVerifier } from './IfscVerifier';
import { Badge, Button, CopyButton, Modal, cn } from './ui';

const AA_PROVIDERS = [
  { id: 'finvu', name: 'Finvu AA', tag: 'Sahamati-style · Sandbox' },
  { id: 'onemoney', name: 'OneMoney AA', tag: 'Sahamati-style · Sandbox' },
  { id: 'saafe', name: 'Saafe AA', tag: 'Sahamati-style · Sandbox' },
];

const PURPOSES = [
  'Business credit assessment',
  'Working capital underwriting',
  'Loan eligibility check',
  'GST–bank turnover reconciliation',
];

const FREQUENCIES = ['Monthly refresh', 'One-time fetch', 'Weekly refresh'];

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function randomOtp(): string {
  let otp = '';
  for (let i = 0; i < 6; i += 1) otp += Math.floor(Math.random() * 10).toString();
  return otp;
}

interface Artefact {
  id: string;
  hash: string;
  providerName: string;
  accounts: BankAccount[];
  expiresAt: string;
  purpose: string;
  frequency: string;
}

export function AAConnectModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { profile, linkBankAccounts } = useApp();
  const availableAccounts = useMemo(() => {
    const mapped = AVAILABLE_AA_ACCOUNTS[profile.id];
    if (mapped && mapped.length > 0) return mapped;
    const primary = profile.bankAccounts[0];
    if (!primary) return [];
    return [
      primary,
      {
        id: `${profile.id}-od-aa`,
        bankName: primary.bankName,
        accountType: 'OD A/C',
        maskedNumber: '•••• 7734',
        ifsc: primary.ifsc || 'HDFC0000240',
      },
    ];
  }, [profile.id, profile.bankAccounts]);
  const linkedIds = useMemo(() => new Set(profile.bankAccounts.map((account) => account.id)), [profile.bankAccounts]);
  const unlinkedAccounts = useMemo(
    () => availableAccounts.filter((account) => !linkedIds.has(account.id)),
    [availableAccounts, linkedIds],
  );

  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [providerId, setProviderId] = useState('finvu');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [purpose, setPurpose] = useState(PURPOSES[0]);
  const [frequency, setFrequency] = useState(FREQUENCIES[0]);
  const [expiry, setExpiry] = useState<ConsentExpiryOption>('7d');
  const [otp, setOtp] = useState('');
  const [otpInput, setOtpInput] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otpError, setOtpError] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [artefact, setArtefact] = useState<Artefact | null>(null);

  useEffect(() => {
    if (!open) return;
    setStep(1);
    setProviderId('finvu');
    setSelected(new Set(unlinkedAccounts.map((account) => account.id)));
    setPurpose(PURPOSES[0]);
    setFrequency(FREQUENCIES[0]);
    setExpiry('7d');
    setOtp(randomOtp());
    setOtpInput('');
    setOtpSent(false);
    setOtpError(null);
    setVerifying(false);
    setArtefact(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const provider = AA_PROVIDERS.find((item) => item.id === providerId) ?? AA_PROVIDERS[0];
  const selectedAccounts = availableAccounts.filter((account) => selected.has(account.id) && !linkedIds.has(account.id));
  const mobileMask = profile.id === 'apex' ? '+91 98••••••21' : '+91 99••••••47';

  const toggleAccount = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSendOtp = () => {
    setOtp(randomOtp());
    setOtpSent(true);
    setOtpInput('');
    setOtpError(null);
    setStep(3);
  };

  const handleVerify = async () => {
    if (otpInput.trim().length !== 6) {
      setOtpError('Enter the 6-digit OTP.');
      return;
    }
    if (otpInput.trim() !== otp) {
      setOtpError('Incorrect OTP. Use the sandbox OTP shown above.');
      return;
    }
    setOtpError(null);
    setVerifying(true);
    await sleep(750);
    const linkedAt = new Date().toISOString();
    const newAccounts: BankAccount[] = selectedAccounts.map((account) => ({
      ...account,
      status: 'linked',
      linkedAt,
    }));
    const artefactId = `AA-${provider.id.slice(0, 3).toUpperCase()}-${profile.id.toUpperCase()}-${randomHex(4).toUpperCase()}`;
    const expiresAt = expiryFromOption(expiry, new Date()).toISOString();
    const hash = await sha256Hex(
      JSON.stringify({
        artefactId,
        provider: provider.name,
        accounts: newAccounts.map((account) => account.id),
        purpose,
        frequency,
        expiry,
        linkedAt,
      }),
    );
    await linkBankAccounts(
      newAccounts,
      `Linked ${newAccounts.length} bank account${newAccounts.length === 1 ? '' : 's'} via ${provider.name} (Sandbox AA) with OTP consent — artefact ${artefactId}.`,
    );
    setArtefact({
      id: artefactId,
      hash,
      providerName: provider.name,
      accounts: newAccounts,
      expiresAt,
      purpose,
      frequency,
    });
    setVerifying(false);
    setStep(4);
  };

  const steps = [
    { number: 1, label: 'Bank accounts' },
    { number: 2, label: 'Consent terms' },
    { number: 3, label: 'OTP verification' },
  ];

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!verifying) onClose();
      }}
      title="Link bank accounts via Account Aggregator"
      subtitle="RBI Account Aggregator-style consent flow (Sahamati pattern) — fully simulated in sandbox with an OTP consent artefact."
      icon={<Landmark className="h-5 w-5" aria-hidden="true" />}
      size="lg"
      hideClose={verifying}
      closeOnBackdrop={!verifying}
      footer={
        step === 1 ? (
          <>
            <Button variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button
              variant="primary"
              disabled={selectedAccounts.length === 0}
              onClick={() => setStep(2)}
            >
              Review consent terms
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          </>
        ) : step === 2 ? (
          <>
            <Button variant="secondary" onClick={() => setStep(1)}>
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Back
            </Button>
            <Button variant="primary" onClick={handleSendOtp}>
              <Smartphone className="h-4 w-4" aria-hidden="true" />
              Send OTP to {mobileMask}
            </Button>
          </>
        ) : step === 3 ? (
          <>
            <Button variant="secondary" onClick={() => setStep(2)} disabled={verifying}>
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Back
            </Button>
            <Button variant="emerald" onClick={() => void handleVerify()} disabled={verifying}>
              {verifying ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              )}
              {verifying ? 'Verifying & linking…' : 'Verify OTP & link accounts'}
            </Button>
          </>
        ) : (
          <Button variant="primary" onClick={onClose}>
            Done
          </Button>
        )
      }
    >
      <div className="space-y-5">
        <div className="sandbox-stripe flex items-start gap-2.5 rounded-xl border border-amber-300/80 bg-amber-50/70 px-4 py-3 text-[12px] leading-relaxed text-amber-950">
          <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
          <span>
            <strong>Sandbox simulation.</strong> No real bank, AA or Sahamati connection is made. No money moves and no real OTP is
            sent. Linking updates the profile&apos;s bank accounts, audit trail and reconciliation metadata.
          </span>
        </div>

        {step < 4 && (
          <ol className="flex items-center gap-2">
            {steps.map((item, index) => {
              const active = step === item.number;
              const done = step > item.number;
              return (
                <li key={item.number} className="flex flex-1 items-center gap-2">
                  <span
                    className={cn(
                      'flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-extrabold',
                      done
                        ? 'bg-emerald-600 text-white'
                        : active
                          ? 'bg-navy-900 text-white'
                          : 'bg-slate-100 text-slate-400',
                    )}
                  >
                    {done ? <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> : item.number}
                  </span>
                  <span
                    className={cn(
                      'hidden text-[11.5px] font-bold sm:inline',
                      active ? 'text-navy-950' : done ? 'text-emerald-700' : 'text-slate-400',
                    )}
                  >
                    {item.label}
                  </span>
                  {index < steps.length - 1 && <span className="h-px flex-1 bg-slate-200" aria-hidden="true" />}
                </li>
              );
            })}
          </ol>
        )}

        {step === 1 && (
          <div className="space-y-4">
            <div>
              <p className="label mb-2">1 · Choose Account Aggregator (sandbox)</p>
              <div className="grid gap-2 sm:grid-cols-3">
                {AA_PROVIDERS.map((item) => {
                  const active = item.id === providerId;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setProviderId(item.id)}
                      aria-pressed={active}
                      className={cn(
                        'rounded-xl border px-3 py-3 text-left transition',
                        active ? 'border-navy-900 bg-navy-50/60 ring-1 ring-navy-900' : 'border-slate-200 bg-white hover:border-slate-300',
                      )}
                    >
                      <span className="flex items-center justify-between gap-2">
                        <span className="text-[12.5px] font-extrabold text-navy-950">{item.name}</span>
                        {active && <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden="true" />}
                      </span>
                      <span className="mt-1 block text-[10.5px] font-semibold text-slate-500">{item.tag}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between gap-2">
                <p className="label">2 · Select business bank accounts to link</p>
                <span className="text-[11px] font-semibold text-slate-400">
                  {selectedAccounts.length} selected
                </span>
              </div>
              <div className="space-y-2">
                {availableAccounts.map((account) => {
                  const alreadyLinked = linkedIds.has(account.id);
                  const checked = !alreadyLinked && selected.has(account.id);
                  return (
                    <label
                      key={account.id}
                      className={cn(
                        'flex items-center gap-3 rounded-xl border px-3.5 py-3 transition',
                        alreadyLinked
                          ? 'cursor-default border-slate-200 bg-slate-50/70'
                          : checked
                            ? 'cursor-pointer border-navy-200 bg-navy-50/50'
                            : 'cursor-pointer border-slate-200 bg-white hover:border-slate-300',
                      )}
                    >
                      <input
                        type="checkbox"
                        checked={checked || alreadyLinked}
                        disabled={alreadyLinked}
                        onChange={() => toggleAccount(account.id)}
                        className="h-4 w-4 shrink-0 rounded border-slate-300 accent-emerald-600"
                      />
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white text-navy-800 ring-1 ring-slate-200">
                        <Building2 className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[12.5px] font-extrabold text-navy-950">
                          {account.bankName} · {account.accountType}
                        </span>
                        <span className="mt-0.5 block font-mono text-[10.5px] text-slate-500">
                          {account.maskedNumber} · IFSC {account.ifsc}
                        </span>
                      </span>
                      {alreadyLinked ? (
                        <Badge tone="emerald" dot className="ml-auto shrink-0">
                          Already linked
                        </Badge>
                      ) : account.primary ? (
                        <Badge tone="navy" className="ml-auto shrink-0">
                          Primary
                        </Badge>
                      ) : null}
                    </label>
                  );
                })}
              </div>
              {unlinkedAccounts.length === 0 && (
                <p className="mt-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-[11.5px] leading-relaxed text-slate-500">
                  All available bank accounts for {profile.shortName} are already linked. No new account can be linked in this demo profile.
                </p>
              )}
            </div>

            <IfscVerifier
              defaultIfsc={availableAccounts[0]?.ifsc ?? 'SBIN0000300'}
              compact
              heading="Bank details check — live IFSC verifier"
            />
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1 block text-[11.5px] font-bold text-slate-700">Purpose of consent</span>
                <select
                  value={purpose}
                  onChange={(event) => setPurpose(event.target.value)}
                  className="field h-10 py-2 text-[12.5px] font-semibold"
                >
                  {PURPOSES.map((item) => (
                    <option key={item}>{item}</option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block text-[11.5px] font-bold text-slate-700">Fetch frequency</span>
                <select
                  value={frequency}
                  onChange={(event) => setFrequency(event.target.value)}
                  className="field h-10 py-2 text-[12.5px] font-semibold"
                >
                  {FREQUENCIES.map((item) => (
                    <option key={item}>{item}</option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block text-[11.5px] font-bold text-slate-700">Data range</span>
                <input type="text" value="Last 12 months (trailing)" readOnly className="field h-10 bg-slate-50 py-2 text-[12.5px] font-semibold text-slate-500" />
              </label>
              <div>
                <span className="mb-1 block text-[11.5px] font-bold text-slate-700">Consent expiry</span>
                <div className="inline-flex w-full rounded-xl bg-slate-100 p-1 ring-1 ring-inset ring-slate-200">
                  {(['24h', '7d', '30d'] as ConsentExpiryOption[]).map((option) => (
                    <button
                      key={option}
                      type="button"
                      onClick={() => setExpiry(option)}
                      className={cn(
                        'flex-1 rounded-lg px-2 py-1.5 text-[11.5px] font-bold transition',
                        expiry === option ? 'bg-white text-navy-950 shadow-sm' : 'text-slate-500 hover:text-navy-900',
                      )}
                    >
                      {option === '24h' ? '24 hours' : option === '7d' ? '7 days' : '30 days'}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-navy-100 bg-navy-50/50 p-4">
              <p className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-[0.1em] text-navy-700">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                Consent artefact summary
              </p>
              <dl className="mt-3 grid gap-x-6 gap-y-2 text-[12px] sm:grid-cols-2">
                {[
                  ['AA provider', `${provider.name} (Sandbox)`],
                  ['Purpose', purpose],
                  ['Accounts', `${selectedAccounts.length} account${selectedAccounts.length === 1 ? '' : 's'}`],
                  ['Data range', 'Last 12 months'],
                  ['Frequency', frequency],
                  ['Consent expiry', expiryOptionLabel(expiry)],
                ].map(([label, value]) => (
                  <div key={label} className="flex justify-between gap-3 border-b border-navy-100/70 py-1.5">
                    <dt className="font-medium text-slate-500">{label}</dt>
                    <dd className="text-right font-bold text-navy-950">{value}</dd>
                  </div>
                ))}
              </dl>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {selectedAccounts.map((account) => (
                  <Badge key={account.id} tone="navy">
                    {account.bankName} {account.accountType} {account.maskedNumber}
                  </Badge>
                ))}
              </div>
            </div>
            <p className="text-[11.5px] leading-relaxed text-slate-500">
              By continuing, a simulated AA consent artefact will be created for <strong>{profile.legalName}</strong>. It appears in the Consent Manager audit log and can be revoked there at any time. Data is used only for the stated purpose.
            </p>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-4">
            <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-5 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-navy-900 text-white">
                <Smartphone className="h-5 w-5" aria-hidden="true" />
              </div>
              <p className="mt-3 text-[14px] font-extrabold text-navy-950">Enter the OTP sent to {mobileMask}</p>
              <p className="mt-1 text-[11.5px] leading-relaxed text-slate-500">
                A consent OTP is required by the Account Aggregator before any bank data is shared. This is a sandbox simulation.
              </p>
              {otpSent && (
                <div className="mx-auto mt-3 inline-flex flex-wrap items-center justify-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-amber-800">Sandbox OTP</span>
                  <span className="font-mono text-[16px] font-extrabold tracking-[0.25em] text-amber-950">{otp}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setOtpInput(otp);
                      setOtpError(null);
                    }}
                    className="text-[11px] font-extrabold text-navy-800 underline decoration-navy-300 underline-offset-2 hover:text-navy-950"
                  >
                    Autofill
                  </button>
                </div>
              )}
              <div className="mx-auto mt-4 max-w-xs">
                <label htmlFor="aa-otp" className="sr-only">
                  6-digit OTP
                </label>
                <input
                  id="aa-otp"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={otpInput}
                  onChange={(event) => {
                    setOtpInput(event.target.value.replace(/\D/g, '').slice(0, 6));
                    setOtpError(null);
                  }}
                  placeholder="••••••"
                  className="field h-12 text-center font-mono text-[20px] font-extrabold tracking-[0.4em]"
                />
                {otpError && <p className="mt-2 text-[12px] font-bold text-red-700">{otpError}</p>}
              </div>
              <button
                type="button"
                onClick={() => {
                  setOtp(randomOtp());
                  setOtpInput('');
                  setOtpError(null);
                }}
                disabled={verifying}
                className="mt-3 inline-flex items-center gap-1.5 text-[11.5px] font-bold text-navy-700 hover:underline disabled:opacity-50"
              >
                <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                Resend sandbox OTP
              </button>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-[11.5px] leading-relaxed text-slate-500">
              Linking will create a consent artefact for <strong>{provider.name}</strong> covering {selectedAccounts.length} account
              {selectedAccounts.length === 1 ? '' : 's'} for {expiryOptionLabel(expiry)}. The artefact SHA-256 hash is recorded in the audit log.
            </div>
          </div>
        )}

        {step === 4 && artefact && (
          <div className="space-y-4">
            <div className="flex flex-col items-center rounded-2xl border border-emerald-200 bg-emerald-50/70 px-5 py-6 text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-600 text-white shadow-lg shadow-emerald-600/20">
                <CheckCircle2 className="h-7 w-7" aria-hidden="true" />
              </div>
              <h3 className="mt-3 text-[16px] font-extrabold tracking-tight text-navy-950">
                {artefact.accounts.length} bank account{artefact.accounts.length === 1 ? '' : 's'} linked successfully
              </h3>
              <p className="mt-1 max-w-md text-[12px] leading-relaxed text-slate-600">
                Linked via <strong>{artefact.providerName} (Sandbox)</strong> with OTP consent. Cashflow, MAB, reconciliation ratios and credit scores have been refreshed.
              </p>
            </div>

            <div className="grid gap-2 sm:grid-cols-2">
              {artefact.accounts.map((account) => (
                <div key={account.id} className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-3.5 py-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                    <Landmark className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[12.5px] font-extrabold text-navy-950">
                      {account.bankName} · {account.accountType}
                    </p>
                    <p className="mt-0.5 font-mono text-[10.5px] text-slate-500">{account.maskedNumber}</p>
                  </div>
                  <Badge tone="emerald" dot>
                    Linked
                  </Badge>
                </div>
              ))}
            </div>

            <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
              <div className="grid gap-x-6 gap-y-2.5 sm:grid-cols-2">
                <div>
                  <p className="text-[10px] font-extrabold uppercase tracking-[0.1em] text-slate-400">Consent artefact ID</p>
                  <p className="mt-1 font-mono text-[12px] font-semibold text-navy-950">{artefact.id}</p>
                </div>
                <div>
                  <p className="text-[10px] font-extrabold uppercase tracking-[0.1em] text-slate-400">Valid until</p>
                  <p className="mt-1 flex items-center gap-1.5 text-[12px] font-bold text-navy-950">
                    <Clock className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                    {formatDateTime(artefact.expiresAt)} ({expiryOptionLabel(expiry)} from now)
                  </p>
                </div>
                <div>
                  <p className="text-[10px] font-extrabold uppercase tracking-[0.1em] text-slate-400">Purpose</p>
                  <p className="mt-1 text-[12px] font-semibold text-navy-950">{artefact.purpose} · {artefact.frequency}</p>
                </div>
                <div>
                  <p className="text-[10px] font-extrabold uppercase tracking-[0.1em] text-slate-400">Linked on</p>
                  <p className="mt-1 text-[12px] font-semibold text-navy-950">{formatDate(new Date())}</p>
                </div>
              </div>
              <div className="mt-3.5 border-t border-slate-200 pt-3">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-[10px] font-extrabold uppercase tracking-[0.1em] text-slate-400">Consent artefact SHA-256</p>
                  <CopyButton text={artefact.hash} compact />
                </div>
                <p className="mt-1 break-all font-mono text-[11px] leading-relaxed text-slate-600">{artefact.hash}</p>
                <p className="mt-2 text-[10.5px] text-slate-400">Short reference: {shortHash(artefact.hash, 12, 10)}</p>
              </div>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
