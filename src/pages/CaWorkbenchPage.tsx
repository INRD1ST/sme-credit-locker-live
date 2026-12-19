import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  BadgeCheck,
  Building2,
  Calculator,
  CheckCircle2,
  ClipboardList,
  Eye,
  FileSignature,
  FileText,
  Loader2,
  MessageSquarePlus,
  Scale,
  Send,
  ShieldCheck,
  Users,
  Wallet,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { CA_MEMBERSHIP_NO } from '../data/catalog';
import { BANK_CERTIFICATE_DEFINITIONS } from '../lib/ca';
import { CASH_BRIDGE_BUCKET_DEFINITIONS, evaluateCashBridge } from '../lib/cashBridge';
import { computeAnalytics } from '../lib/finance';
import { openSignedDocument } from '../lib/supabaseStore';
import {
  formatDate,
  formatDateTime,
  formatLakhs,
  formatNumberIN,
  formatPct,
  initials,
  relativeTime,
  shortHash,
} from '../lib/format';
import type {
  CaBankCertificateType,
  ClarificationCategory,
  Profile,
  ProfileAnalytics,
  StatutoryChecklistId,
} from '../types';
import { Badge, Button, CopyButton, Modal, ProgressBar, cn, type BadgeTone } from '../components/ui';
import { CaLoanAuctionCard } from '../components/CaLoanAuctionCard';
import { CmaPanel } from '../components/CmaPanel';
import { RoleEmptyState } from '../components/RoleEmptyState';

const QUERY_CATEGORIES: Array<{ id: ClarificationCategory; label: string }> = [
  { id: 'missing_bills', label: 'Missing purchase bills / ITC invoices' },
  { id: 'gst_bank_gap', label: 'GST vs bank turnover gap' },
  { id: 'document', label: 'Pending document / information' },
  { id: 'insurance', label: 'Insurance / hypothecation clause' },
  { id: 'other', label: 'Other clarification' },
];

function varianceBadge(pct: number | null): { tone: BadgeTone; label: string } {
  if (pct === null) return { tone: 'amber', label: 'ITR JSON missing' };
  if (pct > 5) return { tone: 'red', label: `${formatPct(pct)} · flag` };
  if (pct > 3) return { tone: 'amber', label: `${formatPct(pct)} · watch` };
  return { tone: 'emerald', label: `${formatPct(pct)} · aligned` };
}

function ClientCard({
  client,
  analytics,
  active,
  onSelect,
}: {
  client: Profile;
  analytics: ProfileAnalytics;
  active: boolean;
  onSelect: () => void;
}) {
  const cert = client.caCertification;
  const openCaQueries = client.clarifications.filter(
    (item) => item.source === 'ca' && item.status === 'open',
  );
  const onHold = openCaQueries.length > 0;
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={active}
      className={cn(
        'relative flex items-start gap-3.5 rounded-2xl border bg-white p-4 text-left shadow-card transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lift',
        active ? 'border-navy-900 ring-2 ring-navy-900/90' : 'border-slate-200/80 hover:border-navy-300',
      )}
    >
      <span
        className={cn(
          'flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[12px] font-extrabold',
          active ? 'bg-gradient-to-br from-navy-800 to-navy-950 text-white' : 'bg-navy-50 text-navy-800',
        )}
      >
        {initials(client.name)}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-2">
          <span className="text-[13.5px] font-extrabold tracking-tight text-navy-950">{client.name}</span>
          {active && (
            <span className="rounded-full bg-navy-900 px-2 py-0.5 text-[9.5px] font-extrabold uppercase tracking-wider text-white">
              Open file
            </span>
          )}
        </span>
        <span className="mt-0.5 block text-[11.5px] font-medium text-slate-500">
          {client.entityType} · {client.city} · GSTIN <span className="font-mono">{client.gstin}</span>
        </span>
        <span className="mt-2.5 flex flex-wrap items-center gap-1.5">
          <Badge tone={cert ? 'emerald' : 'amber'} dot>
            {cert ? `CA-Certified · UDIN ${shortHash(cert.udin, 4, 4)}` : 'Certification pending'}
          </Badge>
          <Badge tone="navy">Score {analytics.score.total}/100</Badge>
          <Badge tone="slate">{client.missingInvoices.length} ITC invoice(s) missing</Badge>
          {onHold && (
            <Badge tone="red" dot>
              File on hold · {openCaQueries.length} query
            </Badge>
          )}
          {client.caBankCertificates.length > 0 && (
            <Badge tone="sky">{client.caBankCertificates.length}/4 bank cert(s)</Badge>
          )}
        </span>
      </span>
    </button>
  );
}

export function CaWorkbenchPage() {
  const {
    state,
    profile,
    analytics,
    now,
    appUser,
    switchProfile,
    certifyFinancials,
    certifyBankCertificate,
    attestCashBridge,
    raiseClarification,
    toggleStatutoryChecklist,
    toast,
  } = useApp();
  const [certifying, setCertifying] = useState(false);
  const [bankCertBusy, setBankCertBusy] = useState<CaBankCertificateType | null>(null);
  const [checklistBusy, setChecklistBusy] = useState<StatutoryChecklistId | null>(null);
  const [attestBusy, setAttestBusy] = useState(false);
  const [queryOpen, setQueryOpen] = useState(false);
  const [queryCategory, setQueryCategory] = useState<ClarificationCategory>('missing_bills');
  const [querySubject, setQuerySubject] = useState('');
  const [queryDetail, setQueryDetail] = useState('');
  const [queryBusy, setQueryBusy] = useState(false);
  const [queryError, setQueryError] = useState<string | null>(null);
  const clients = Object.values(state.profiles);
  const cert = profile.caCertification;
  const openCaQueries = profile.clarifications.filter(
    (item) => item.source === 'ca' && item.status === 'open',
  );
  const resolvedCaQueries = profile.clarifications.filter(
    (item) => item.source === 'ca' && item.status === 'resolved',
  );
  const onHold = openCaQueries.length > 0;
  const applicableChecklist = profile.statutoryChecklist.filter((item) => item.applicable);
  const doneChecklist = applicableChecklist.filter((item) => item.done).length;
  const cashBridge = evaluateCashBridge(profile);

  useEffect(() => {
    setQueryOpen(false);
    setQueryError(null);
    setQueryBusy(false);
    setBankCertBusy(null);
    setChecklistBusy(null);
    setAttestBusy(false);
  }, [profile.id]);

  if (clients.length === 0) {
    return (
      <RoleEmptyState
        icon={<Calculator className="h-7 w-7" aria-hidden="true" />}
        badge="CA Workbench"
        title="No SME clients assigned yet"
        description="Ask your SME client to add this exact email as their Assigned CA Email from the locker header (Assign / Change CA Email). Once assigned, PostgreSQL RLS exposes that locker here automatically — no manual linking required."
        email={appUser.email ?? ''}
        emailLabel="Your CA account email — share this with your SME client"
      >
        <div className="rounded-2xl border border-slate-200 bg-slate-50/70 px-4 py-3.5 text-[11.5px] leading-relaxed text-slate-600">
          <strong className="font-bold text-navy-950">What you can do once assigned:</strong> review GST vs ITR vs Balance Sheet discrepancies, inspect the missing ITC register,
          certify financials with a UDIN + SHA-256 stamp, attest the Cash Book, issue bank certificates and raise clarification queries that land directly in the SME&apos;s Contact Desk.
        </div>
      </RoleEmptyState>
    );
  }

  const handleAttestCashBook = async (next: boolean) => {
    setAttestBusy(true);
    try {
      await attestCashBridge(profile.id, next);
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Could not update Cash Book attestation.', 'error');
    } finally {
      setAttestBusy(false);
    }
  };

  const buildQueryTemplate = (category: ClarificationCategory): { subject: string; detail: string } => {
    if (category === 'missing_bills') {
      const invoiceLines =
        profile.missingInvoices.length > 0
          ? profile.missingInvoices
              .map(
                (invoice) =>
                  `• ${invoice.vendor} — Invoice ${invoice.invoiceNo} (${formatDate(invoice.invoiceDate)}): taxable ${formatLakhs(invoice.taxableValue)}, GST ${formatLakhs(invoice.gstAmount)} — ${invoice.issue}`,
              )
              .join('\n')
          : '• No missing ITC invoices are currently flagged in the register — please share any purchase bills not yet uploaded to the vault.';
      return {
        subject: `Missing purchase bills / ITC invoices — ${profile.shortName}`,
        detail: `Dear ${profile.legalName},\n\nPlease share the missing purchase bills / tax invoices and supporting documents for the following items before we finalise the GST reconciliation and certification:\n\n${invoiceLines}\n\nTotal GST currently at risk: ${formatLakhs(profile.missingInvoices.reduce((total, invoice) => total + invoice.gstAmount, 0))}.\n\nPlease upload the corrected bills to the Document Locker and reply through Contact Desk.`,
      };
    }
    if (category === 'gst_bank_gap') {
      return {
        subject: `GST vs bank turnover gap ${formatPct(analytics.metrics.gstBankVariancePct)} — ${profile.shortName}`,
        detail: `Dear ${profile.legalName},\n\nWe need to reconcile the following mismatch before certifying the turnover and CMA data:\n\n• Annual bank credits (12M): ${formatLakhs(analytics.metrics.annualBankCredits)}\n• GSTR-3B turnover (12M): ${formatLakhs(analytics.metrics.gstTurnover)}\n• Balance Sheet revenue (12M): ${formatLakhs(analytics.metrics.balanceSheetRevenue)}\n• Bank vs GST variance: ${formatPct(analytics.metrics.gstBankVariancePct)}\n• GSTR-1 vs GSTR-3B gap: ${formatPct(analytics.metrics.gstr1Vs3bPct)}\n\nPlease share a reconciliation of non-GST bank receipts (loan disbursements, inter-account transfers, capital introduced) and any unreported sales, along with the supporting bills / invoices.`,
      };
    }
    if (category === 'document') {
      return {
        subject: `Pending documents / information — ${profile.shortName}`,
        detail: `Dear ${profile.legalName},\n\nPlease upload the pending documents or information required for the credit file (e.g. audited financials, A&L statement, bank statements, KYC or Udyam registration) to the Document Locker so we can complete our review.`,
      };
    }
    if (category === 'insurance') {
      return {
        subject: `Insurance policy / hypothecation clause — ${profile.shortName}`,
        detail: `Dear ${profile.legalName},\n\nPlease share the current insurance policy schedule and confirm the Bank Hypothecation (Loss Payee) clause in favour of ${profile.insurance.requirement.hypothecationBankName}. Also confirm that the sum insured covers the live stock value shown in Stock & DP Builder.`,
      };
    }
    return {
      subject: `Clarification required — ${profile.shortName}`,
      detail: `Dear ${profile.legalName},\n\nPlease review and respond to the following clarification so we can proceed with your file:\n\n`,
    };
  };

  const applyQueryTemplate = (category: ClarificationCategory) => {
    setQueryCategory(category);
    const template = buildQueryTemplate(category);
    setQuerySubject(template.subject);
    setQueryDetail(template.detail);
  };

  const openQueryModal = () => {
    setQueryError(null);
    setQueryBusy(false);
    applyQueryTemplate('missing_bills');
    setQueryOpen(true);
  };

  const handleRaiseQuery = async () => {
    setQueryError(null);
    if (!querySubject.trim() || !queryDetail.trim()) {
      setQueryError('Enter both a subject and the clarification detail.');
      return;
    }
    setQueryBusy(true);
    try {
      await raiseClarification(profile.id, {
        source: 'ca',
        category: queryCategory,
        subject: querySubject,
        detail: queryDetail,
      });
      setQueryOpen(false);
    } catch (error) {
      setQueryError(error instanceof Error ? error.message : 'Could not raise the clarification request.');
    } finally {
      setQueryBusy(false);
    }
  };

  const handleCertifyBank = async (type: CaBankCertificateType) => {
    setBankCertBusy(type);
    try {
      await certifyBankCertificate(profile.id, type);
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Could not certify the bank certificate.', 'error');
    } finally {
      setBankCertBusy(null);
    }
  };

  const handleToggleChecklist = async (itemId: StatutoryChecklistId, done: boolean) => {
    setChecklistBusy(itemId);
    try {
      await toggleStatutoryChecklist(profile.id, itemId, done);
    } finally {
      setChecklistBusy(null);
    }
  };

  const gst3b = analytics.metrics.gstTurnover;
  const gstr1 = analytics.metrics.gstr1Turnover;
  const bsRevenue = analytics.metrics.balanceSheetRevenue;
  const itrGross = profile.itrJson?.grossTurnover;
  const itrVsGst = itrGross !== undefined && gst3b > 0 ? (Math.abs(itrGross - gst3b) / gst3b) * 100 : null;
  const itrVsBs = itrGross !== undefined && bsRevenue > 0 ? (Math.abs(itrGross - bsRevenue) / bsRevenue) * 100 : null;
  const gstVsBs = bsRevenue > 0 ? (Math.abs(gst3b - bsRevenue) / bsRevenue) * 100 : 0;
  const missingItcTotal = profile.missingInvoices.reduce((total, invoice) => total + invoice.gstAmount, 0);

  const turnoverRows: Array<{ label: string; value: number | undefined; sub: string; badge: { tone: BadgeTone; label: string } }> = [
    { label: 'GST — GSTR-3B turnover', value: gst3b, sub: 'Declared taxable turnover (12M)', badge: { tone: 'navy', label: 'GST reference' } },
    { label: 'GST — GSTR-1 outward supplies', value: gstr1, sub: `GSTR-1 vs 3B gap ${formatPct(analytics.metrics.gstr1Vs3bPct)}`, badge: varianceBadge(analytics.metrics.gstr1Vs3bPct) },
    { label: 'ITR JSON — gross turnover', value: itrGross, sub: profile.itrJson ? `${profile.itrJson.form} · AY ${profile.itrJson.assessmentYear} · PAN ${profile.itrJson.pan}` : 'No parsed ITR .json on file', badge: varianceBadge(itrVsGst) },
    { label: 'Balance Sheet — book revenue', value: bsRevenue, sub: 'Audited P&L revenue (12M)', badge: varianceBadge(gstVsBs) },
  ];

  const discrepancyRows: Array<{ label: string; left: string; right: string; pct: number | null; note: string }> = [
    { label: 'ITR gross turnover vs GSTR-3B', left: formatLakhs(itrGross ?? 0), right: formatLakhs(gst3b), pct: itrVsGst, note: 'Threshold: watch > 3%, flag > 5%' },
    { label: 'ITR gross turnover vs Balance Sheet revenue', left: formatLakhs(itrGross ?? 0), right: formatLakhs(bsRevenue), pct: itrVsBs, note: 'Book revenue should reconcile to ITR turnover' },
    { label: 'GSTR-3B turnover vs Balance Sheet revenue', left: formatLakhs(gst3b), right: formatLakhs(bsRevenue), pct: gstVsBs, note: 'GST vs books timing / unbilled differences' },
  ];

  const handleCertify = async () => {
    setCertifying(true);
    try {
      await certifyFinancials(profile.id);
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Could not certify financials.', 'error');
    } finally {
      setCertifying(false);
    }
  };

  const certifiedCount = clients.filter((client) => Boolean(client.caCertification)).length;

  return (
    <div className="space-y-5">
      {/* Intro */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h2 className="text-[18px] font-extrabold tracking-tight text-navy-950">CA Workbench — reconcile, review and certify.</h2>
          <p className="mt-1 max-w-3xl text-[12.5px] leading-relaxed text-slate-500">
            Assigned SME clients, GST vs ITR vs Balance Sheet discrepancies, missing ITC register and a 1-click <strong className="font-bold text-navy-950">Certify Financials &amp; Attach UDIN</strong> action that stamps a SHA-256 certificate onto the SME&apos;s locker.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Badge tone="navy">
            <Calculator className="h-3 w-3" aria-hidden="true" />
            {appUser.full_name || profile.ca.name} · M.No. {appUser.credential_id || CA_MEMBERSHIP_NO}
          </Badge>
          <Badge tone="amber">Simulated UDIN</Badge>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: 'Assigned SME clients', value: String(clients.length), hint: `${profile.ca.firm} review desk`, icon: Users, tone: 'bg-navy-50 text-navy-800' },
          { label: 'CA-Certified files', value: String(certifiedCount), hint: 'UDIN + SHA-256 stamp attached', icon: BadgeCheck, tone: 'bg-emerald-50 text-emerald-700' },
          { label: 'Pending certification', value: String(clients.length - certifiedCount), hint: 'Awaiting CA sign-off', icon: AlertTriangle, tone: clients.length - certifiedCount > 0 ? 'bg-amber-50 text-amber-700' : 'bg-slate-100 text-slate-500' },
          { label: 'Missing ITC — open file', value: formatLakhs(missingItcTotal), hint: `${profile.missingInvoices.length} invoice(s) to follow up`, icon: FileText, tone: 'bg-violet-50 text-violet-700' },
        ].map((stat) => {
          const Icon = stat.icon;
          return (
            <div key={stat.label} className="card flex items-start gap-3 p-4">
              <span className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-xl', stat.tone)}>
                <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="text-[10px] font-extrabold uppercase tracking-[0.1em] text-slate-400">{stat.label}</p>
                <p className="mt-0.5 text-[20px] font-extrabold leading-tight text-navy-950">{stat.value}</p>
                <p className="mt-0.5 truncate text-[11px] font-medium text-slate-500">{stat.hint}</p>
              </div>
            </div>
          );
        })}
      </div>

      {/* Clients */}
      <section>
        <div className="mb-2.5 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h3 className="text-[15px] font-extrabold tracking-tight text-navy-950">Assigned SME clients</h3>
            <p className="mt-0.5 text-[12px] font-medium text-slate-500">
              Select a client file to review discrepancies, missing ITC invoices and certify financials.
            </p>
          </div>
          <span className="text-[10.5px] font-semibold text-slate-400">Click a client card to switch the active file</span>
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          {clients.map((client) => (
            <ClientCard
              key={client.id}
              client={client}
              analytics={client.id === profile.id ? analytics : computeAnalytics(client, now)}
              active={client.id === profile.id}
              onSelect={() => {
                if (client.id !== profile.id) switchProfile(client.id);
              }}
            />
          ))}
        </div>
      </section>

      {/* Client documents — signed downloads */}
      <section className="card overflow-hidden">
        <div className="flex flex-col gap-2 border-b border-slate-100 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-navy-50 text-navy-800">
              <FileText className="h-[18px] w-[18px]" aria-hidden="true" />
            </span>
            <div>
              <h3 className="text-[15px] font-extrabold tracking-tight text-navy-950">Client Documents — Signed Downloads</h3>
              <p className="mt-0.5 text-[11.5px] font-medium text-slate-500">
                Documents uploaded by {profile.shortName}. Files are stored in private Supabase Storage; each download uses a 5-minute signed URL.
              </p>
            </div>
          </div>
          <Badge tone="navy">{profile.docs.length} document{profile.docs.length === 1 ? '' : 's'}</Badge>
        </div>
        {profile.docs.length === 0 ? (
          <p className="px-5 py-5 text-[12px] leading-relaxed text-slate-500">
            {profile.shortName} has not uploaded any documents to the vault yet. Ask them to upload GSTR returns, ITR JSON, audited financials and collateral records.
          </p>
        ) : (
          <div className="divide-y divide-slate-100">
            {profile.docs.map((doc) => (
              <div key={doc.id} className="flex flex-col gap-2 px-5 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2 text-[12px] font-extrabold text-navy-950">
                    <Badge tone="navy">{doc.category}</Badge>
                    <span className="truncate">{doc.name}</span>
                  </p>
                  <p className="mt-1 text-[10.5px] font-medium text-slate-500">
                    {doc.period} · {doc.issuer} · SHA-256 <span className="font-mono">{shortHash(doc.sha256, 12, 8)}</span>
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {doc.govVerified && <Badge tone="emerald">Gov-Verified</Badge>}
                  {doc.govRejected && !doc.govRejectionResolvedByDocId && <Badge tone="red">Registry rejected</Badge>}
                  {doc.storagePath ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        void openSignedDocument(doc.storagePath ?? '').catch((error) => {
                          toast(error instanceof Error ? error.message : 'Could not open the signed file link.', 'error');
                        });
                      }}
                    >
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                      View / Download File
                    </Button>
                  ) : (
                    <span className="text-[10px] font-semibold text-slate-400">Metadata only</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        {/* Left: discrepancies + ITC */}
        <div className="space-y-4 xl:col-span-8">
          <section className="card overflow-hidden">
            <div className="flex flex-col gap-2 border-b border-slate-100 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="text-[15px] font-extrabold tracking-tight text-navy-950">GST vs ITR vs Balance Sheet reconciliation</h3>
                <p className="mt-0.5 text-[12px] font-medium text-slate-500">
                  {profile.legalName} · {profile.itrJson ? `${profile.itrJson.form} AY ${profile.itrJson.assessmentYear} parsed from .json` : 'ITR JSON not parsed yet'}
                </p>
              </div>
              <Badge tone={itrVsGst === null || itrVsGst > 5 || (itrVsBs ?? 0) > 5 ? 'red' : itrVsGst > 3 || (itrVsBs ?? 0) > 3 ? 'amber' : 'emerald'} dot>
                {itrVsGst === null || itrVsGst > 5 || (itrVsBs ?? 0) > 5
                  ? 'Discrepancy needs attention'
                  : itrVsGst > 3 || (itrVsBs ?? 0) > 3
                    ? 'Minor discrepancies — review'
                    : 'Books, GST & ITR aligned'}
              </Badge>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[540px] border-collapse text-left">
                <thead className="table-head">
                  <tr>
                    <th className="px-5 py-3">Turnover source</th>
                    <th className="px-4 py-3 text-right">₹ Lakhs</th>
                    <th className="px-5 py-3 text-right">Reconciliation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {turnoverRows.map((row) => (
                    <tr key={row.label} className="hover:bg-slate-50/60">
                      <td className="px-5 py-3.5">
                        <p className="text-[12.5px] font-extrabold text-navy-950">{row.label}</p>
                        <p className="mt-0.5 text-[10.5px] font-medium text-slate-500">{row.sub}</p>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-right font-mono text-[13px] font-extrabold text-navy-950">
                        {row.value !== undefined ? formatNumberIN(row.value, 2) : '—'}
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5 text-right">
                        <Badge tone={row.badge.tone} dot>
                          {row.badge.label}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="border-t border-slate-100 px-5 py-4">
              <p className="mb-2.5 text-[11px] font-extrabold uppercase tracking-[0.1em] text-slate-400">Pairwise discrepancies</p>
              <div className="space-y-2.5">
                {discrepancyRows.map((row) => {
                  const badge = varianceBadge(row.pct);
                  const pctValue = row.pct === null ? 0 : Math.min(100, row.pct * 8);
                  return (
                    <div key={row.label} className="rounded-xl border border-slate-200 bg-white px-3.5 py-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-[12px] font-extrabold text-navy-950">{row.label}</p>
                        <Badge tone={badge.tone} dot>
                          {badge.label}
                        </Badge>
                      </div>
                      <div className="mt-2 flex items-center gap-3">
                        <span className="shrink-0 font-mono text-[11px] font-bold text-slate-500">{row.pct === null ? '—' : row.left}</span>
                        <div className="flex-1">
                          <ProgressBar value={pctValue} tone={badge.tone === 'red' ? 'red' : badge.tone === 'amber' ? 'amber' : 'emerald'} height="h-1.5" label={row.label} />
                        </div>
                        <span className="shrink-0 font-mono text-[11px] font-bold text-slate-500">{row.pct === null ? '—' : row.right}</span>
                      </div>
                      <p className="mt-1.5 text-[10.5px] font-medium text-slate-400">{row.note}</p>
                    </div>
                  );
                })}
              </div>
              {!profile.itrJson && (
                <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-[11.5px] leading-relaxed text-amber-900">
                  <strong className="font-bold">ITR JSON not parsed.</strong> Ask the SME to upload the ITR .json in Document Locker → Real ITR .json Auto-Parser so the CA can complete the three-way reconciliation.
                </p>
              )}
            </div>
          </section>

          {/* Missing ITC register */}
          <section className="card overflow-hidden">
            <div className="flex flex-col gap-2 border-b border-slate-100 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="text-[15px] font-extrabold tracking-tight text-navy-950">Missing ITC register</h3>
                <p className="mt-0.5 text-[12px] font-medium text-slate-500">
                  Purchase invoices in the books not reflected in GSTR-2B — follow up with vendors before the next GSTR-3B.
                </p>
              </div>
              <Badge tone={profile.missingInvoices.length > 0 ? 'amber' : 'emerald'}>
                {formatLakhs(missingItcTotal)} GST at risk
              </Badge>
            </div>
            {profile.missingInvoices.length === 0 ? (
              <div className="flex items-start gap-2.5 px-5 py-5">
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" aria-hidden="true" />
                <p className="text-[12.5px] leading-relaxed text-slate-600">
                  No missing ITC invoices identified for {profile.shortName}. All eligible vendor invoices are reflected in GSTR-2B.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[720px] border-collapse text-left">
                  <thead className="table-head">
                    <tr>
                      <th className="px-5 py-3">Vendor / invoice</th>
                      <th className="px-4 py-3">Invoice date</th>
                      <th className="px-4 py-3 text-right">Taxable (₹ L)</th>
                      <th className="px-4 py-3 text-right">GST at risk (₹ L)</th>
                      <th className="px-5 py-3">Issue</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {profile.missingInvoices.map((invoice) => (
                      <tr key={invoice.id} className="hover:bg-slate-50/60">
                        <td className="px-5 py-3">
                          <p className="text-[12px] font-extrabold text-navy-950">{invoice.vendor}</p>
                          <p className="mt-0.5 font-mono text-[10.5px] text-slate-500">{invoice.invoiceNo}</p>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-[11.5px] font-semibold text-slate-600">{formatDate(invoice.invoiceDate)}</td>
                        <td className="px-4 py-3 text-right font-mono text-[12px] font-semibold text-navy-950">{formatNumberIN(invoice.taxableValue, 2)}</td>
                        <td className="px-4 py-3 text-right font-mono text-[12px] font-extrabold text-amber-700">{formatNumberIN(invoice.gstAmount, 3)}</td>
                        <td className="px-5 py-3">
                          <Badge tone="amber">{invoice.issue}</Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="bg-slate-50 font-extrabold text-navy-950">
                      <td colSpan={3} className="px-5 py-3 text-[11px] uppercase tracking-wider text-slate-500">Total ITC at risk</td>
                      <td className="px-4 py-3 text-right font-mono text-[12.5px] text-amber-700">{formatNumberIN(missingItcTotal, 3)}</td>
                      <td />
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </section>
        </div>

        {/* Right: certification */}
        <div className="space-y-4 xl:col-span-4">
          <section className={cn('card overflow-hidden', cert ? 'border-emerald-200' : 'border-amber-200')}>
            <div className={cn('px-5 py-4', cert ? 'bg-gradient-to-br from-emerald-50 to-white' : 'bg-gradient-to-br from-amber-50 to-white')}>
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <span className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-xl', cert ? 'bg-emerald-600 text-white' : 'bg-amber-100 text-amber-700')}>
                    {cert ? <BadgeCheck className="h-5 w-5" aria-hidden="true" /> : <Scale className="h-5 w-5" aria-hidden="true" />}
                  </span>
                  <div>
                    <h3 className="text-[15px] font-extrabold tracking-tight text-navy-950">Certify Financials &amp; Attach UDIN</h3>
                    <p className="mt-0.5 text-[11.5px] font-medium text-slate-500">
                      {profile.legalName} · {profile.ca.firm}
                    </p>
                  </div>
                </div>
                <Badge tone={cert ? 'emerald' : 'amber'} dot className="shrink-0">
                  {cert ? 'CA-Certified' : 'Pending'}
                </Badge>
              </div>
            </div>

            <div className="p-5">
              <div className="grid grid-cols-2 gap-2.5">
                {[
                  ['Book revenue', formatLakhs(bsRevenue)],
                  ['EBITDA', formatLakhs(analytics.metrics.ebitda)],
                  ['Net worth', formatLakhs(profile.financials.netWorth)],
                  ['Total debt', formatLakhs(profile.financials.totalDebt)],
                ].map(([label, value]) => (
                  <div key={label} className="rounded-xl bg-slate-50 px-3 py-2.5">
                    <p className="text-[9.5px] font-extrabold uppercase tracking-[0.1em] text-slate-400">{label}</p>
                    <p className="mt-0.5 text-[15px] font-extrabold text-navy-950">{value}</p>
                  </div>
                ))}
              </div>

              {cert ? (
                <div className="mt-4 space-y-3">
                  <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-[10px] font-extrabold uppercase tracking-[0.1em] text-emerald-700">UDIN · {cert.financialYear}</p>
                        <p className="mt-1 font-mono text-[19px] font-extrabold tracking-[0.08em] text-navy-950">{cert.udin}</p>
                      </div>
                      <CopyButton text={cert.udin} compact />
                    </div>
                    <p className="mt-2 text-[11.5px] font-semibold leading-relaxed text-emerald-900">
                      Certified by {cert.caName} · {cert.caFirm} · M.No. {cert.membershipNo}
                    </p>
                    <p className="mt-0.5 text-[10.5px] font-medium text-emerald-900/70">Issued {formatDateTime(cert.certifiedAt)}</p>
                  </div>

                  <div className="rounded-2xl border border-slate-200 bg-slate-50/70 px-3.5 py-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[9.5px] font-extrabold uppercase tracking-[0.1em] text-slate-400">UDIN SHA-256 stamp</p>
                      <CopyButton text={cert.stampHash} compact />
                    </div>
                    <p className="mt-1 break-all font-mono text-[10px] leading-relaxed text-slate-600">{cert.stampHash}</p>
                    <p className="mt-2 text-[9.5px] font-extrabold uppercase tracking-[0.1em] text-slate-400">Statement hash</p>
                    <p className="mt-0.5 break-all font-mono text-[10px] leading-relaxed text-slate-600">{cert.statementHash}</p>
                  </div>

                  <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50/60 px-3.5 py-2.5 text-[11.5px] font-semibold leading-relaxed text-emerald-900">
                    <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
                    <span>{profile.shortName}&apos;s Document Locker status is now <strong>CA-Certified</strong>. The UDIN and SHA-256 stamp are visible to the SME and consented lenders in the BRE Pack.</span>
                  </div>

                  <Button variant="secondary" className="w-full" onClick={() => void handleCertify()} disabled={certifying}>
                    {certifying ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <BadgeCheck className="h-4 w-4" aria-hidden="true" />}
                    {certifying ? 'Generating fresh UDIN…' : 'Re-certify & issue fresh UDIN'}
                  </Button>
                </div>
              ) : (
                <div className="mt-4 space-y-3">
                  <div className="rounded-2xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-[11.5px] leading-relaxed text-amber-900">
                    <strong className="font-bold">Certification pending.</strong> Review the reconciliation and ITC register, then certify the financials. This generates a simulated 18-character UDIN (YY + 6-digit MRN + 10 alphanumeric) and a SHA-256 stamp bound to the SME&apos;s PAN and financial snapshot.
                  </div>
                  <Button variant="emerald" className="w-full" onClick={() => void handleCertify()} disabled={certifying}>
                    {certifying ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <BadgeCheck className="h-4 w-4" aria-hidden="true" />}
                    {certifying ? 'Generating UDIN & SHA-256 stamp…' : 'Certify Financials & Attach UDIN'}
                  </Button>
                </div>
              )}
            </div>
          </section>

          {/* Raise query / put file on hold */}
          <section className={cn('card overflow-hidden', onHold ? 'border-red-200' : 'border-slate-200')}>
            <div className={cn('px-5 py-4', onHold ? 'bg-gradient-to-br from-red-50 to-white' : 'bg-gradient-to-br from-slate-50 to-white')}>
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <span className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-xl', onHold ? 'bg-red-600 text-white' : 'bg-navy-50 text-navy-800')}>
                    <MessageSquarePlus className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <div>
                    <h3 className="text-[14.5px] font-extrabold tracking-tight text-navy-950">Clarification &amp; File Hold</h3>
                    <p className="mt-0.5 text-[11.5px] font-medium leading-relaxed text-slate-500">
                      Flag missing bills or GST / bank gaps. The query is pushed live to the SME Owner&apos;s dashboard and Contact Desk.
                    </p>
                  </div>
                </div>
                <Badge tone={onHold ? 'red' : 'emerald'} dot className="shrink-0">
                  {onHold ? 'File on hold' : 'File clear'}
                </Badge>
              </div>
            </div>
            <div className="space-y-3 p-5">
              {onHold ? (
                <div className="space-y-2.5">
                  {openCaQueries.map((query) => (
                    <div key={query.id} className="rounded-xl border border-red-200 bg-red-50/70 px-3.5 py-3">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-[12px] font-extrabold leading-snug text-red-950">{query.subject}</p>
                        <Badge tone="red" className="shrink-0">Open</Badge>
                      </div>
                      <p className="mt-1.5 line-clamp-3 text-[11px] leading-relaxed text-red-900/80">{query.detail}</p>
                      <p className="mt-1.5 text-[10px] font-semibold text-red-700/70">
                        Raised {relativeTime(query.requestedAt, now)} · {formatDateTime(query.requestedAt)}
                      </p>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/60 px-3.5 py-3 text-[11.5px] leading-relaxed text-emerald-950">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
                  <span>No open CA clarifications for {profile.shortName}. Raise a query to put the file on hold and request missing bills or explanations.</span>
                </div>
              )}
              {resolvedCaQueries.length > 0 && (
                <p className="text-[10.5px] font-medium text-slate-400">
                  {resolvedCaQueries.length} earlier CA clarification{resolvedCaQueries.length === 1 ? '' : 's'} resolved by the SME.
                </p>
              )}
              <Button variant={onHold ? 'secondary' : 'primary'} className="w-full" onClick={openQueryModal}>
                <MessageSquarePlus className="h-4 w-4" aria-hidden="true" />
                Raise Query / Put File on Hold
              </Button>
            </div>
          </section>

          <section className="card p-5">
            <h3 className="text-[14px] font-extrabold tracking-tight text-navy-950">Sign-off checklist</h3>
            <ul className="mt-3 space-y-2.5">
              {[
                { label: 'GST vs ITR vs Balance Sheet reconciled', done: itrVsGst !== null && itrVsGst <= 5 && (itrVsBs ?? 0) <= 5 },
                { label: 'Missing ITC invoices followed up', done: profile.missingInvoices.length === 0 },
                { label: 'A&L Net Worth agrees with financials', done: Math.abs(profile.financials.netWorth - profile.assetLiability.reduce((total, item) => total + (item.type === 'asset' ? item.value : -item.value), 0)) < 0.5 },
                { label: 'CA UDIN attached to financials', done: Boolean(cert) },
              ].map((item) => (
                <li key={item.label} className="flex items-start gap-2 text-[12px] font-medium text-slate-700">
                  {item.done ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
                  ) : (
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" aria-hidden="true" />
                  )}
                  <span>{item.label}</span>
                </li>
              ))}
            </ul>
            <div className="mt-4 rounded-xl bg-slate-50 px-3.5 py-3 text-[11px] leading-relaxed text-slate-500">
              <Building2 className="mr-1 inline h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
              Locker status:{' '}
              <strong className={cert ? 'font-bold text-emerald-700' : 'font-bold text-amber-700'}>
                {cert ? `CA-Certified · UDIN ${cert.udin}` : 'Not CA-certified'}
              </strong>
              {cert && (
                <>
                  {' '}· stamp <span className="font-mono">{shortHash(cert.stampHash, 8, 6)}</span>
                </>
              )}
            </div>
          </section>

          {/* Statutory audit & filing checklist */}
          <section className="card p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-violet-50 text-violet-700">
                  <ClipboardList className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <h3 className="text-[14px] font-extrabold tracking-tight text-navy-950">Statutory Audit &amp; Filing Checklist</h3>
                  <p className="mt-0.5 text-[11px] font-medium text-slate-500">{profile.legalName} · {profile.entityType}</p>
                </div>
              </div>
              <Badge tone={doneChecklist === applicableChecklist.length && applicableChecklist.length > 0 ? 'emerald' : 'amber'} className="shrink-0">
                {doneChecklist}/{applicableChecklist.length} done
              </Badge>
            </div>
            <div className="mt-3.5 space-y-2">
              {profile.statutoryChecklist.map((item) => {
                const busy = checklistBusy === item.id;
                return (
                  <div
                    key={item.id}
                    className={cn(
                      'rounded-xl border px-3.5 py-3',
                      !item.applicable
                        ? 'border-slate-200 bg-slate-50/70'
                        : item.done
                          ? 'border-emerald-200 bg-emerald-50/60'
                          : 'border-slate-200 bg-white',
                    )}
                  >
                    <div className="flex items-start gap-2.5">
                      <input
                        type="checkbox"
                        checked={item.done}
                        disabled={!item.applicable || busy}
                        onChange={(event) => void handleToggleChecklist(item.id, event.target.checked)}
                        aria-label={`${item.label} — mark ${item.done ? 'pending' : 'complete'}`}
                        className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-emerald-600 disabled:opacity-40"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className={cn('text-[12px] font-extrabold', item.done ? 'text-emerald-900' : 'text-navy-950')}>{item.label}</p>
                          {!item.applicable && <Badge tone="slate">Not applicable</Badge>}
                          {item.applicable && item.done && <Badge tone="emerald">Complete</Badge>}
                          {item.applicable && !item.done && <Badge tone="amber">Pending</Badge>}
                        </div>
                        <p className="mt-0.5 text-[10.5px] leading-relaxed text-slate-500">{item.description}</p>
                        {item.applicable && item.done && item.completedAt && (
                          <p className="mt-1 text-[10px] font-semibold text-emerald-700/80">
                            Completed {formatDate(item.completedAt)}{item.updatedBy ? ` · ${item.updatedBy}` : ''}
                          </p>
                        )}
                        {!item.applicable && (
                          <p className="mt-1 text-[10px] font-medium text-slate-400">
                            ROC / MCA annual filings apply to companies and LLPs, not {profile.entityType}.
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      </div>

      {/* Cash & Non-Bank Reconciliation Bridge — CA review */}
      <section className="card overflow-hidden border-emerald-200">
        <div className="flex flex-col gap-3 border-b border-slate-100 bg-gradient-to-r from-emerald-50/60 via-white to-white px-5 py-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
              <Wallet className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-[15px] font-extrabold tracking-tight text-navy-950">
                  Cash &amp; Non-Bank Bridge — CA review
                </h3>
                <Badge tone={cashBridge.caAttested ? 'emerald' : 'amber'} dot>
                  {cashBridge.caAttested ? 'Cash Book CA-attested' : 'Cash Book not attested'}
                </Badge>
                {cashBridge.compliance.flags.length > 0 && (
                  <Badge tone="red" dot>
                    {cashBridge.compliance.flags.length} cash compliance breach{cashBridge.compliance.flags.length === 1 ? '' : 'es'}
                  </Badge>
                )}
              </div>
              <p className="mt-0.5 max-w-3xl text-[11.5px] leading-relaxed text-slate-500">
                Review {profile.shortName}&apos;s non-bank bridge and statutory cash compliance flags. Attesting the Cash Book allows the Bank to include cash turnover at a conservative weight (default 25% lender haircut; 0% until attested).
              </p>
            </div>
          </div>
          <div className="flex shrink-0 flex-col items-stretch gap-1.5 sm:flex-row sm:items-center lg:flex-col lg:items-end">
            <Button
              variant={cashBridge.caAttested ? 'secondary' : 'emerald'}
              size="sm"
              aria-pressed={cashBridge.caAttested}
              disabled={attestBusy}
              onClick={() => void handleAttestCashBook(!cashBridge.caAttested)}
            >
              {attestBusy ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : cashBridge.caAttested ? (
                <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {attestBusy
                ? 'Updating attestation…'
                : cashBridge.caAttested
                  ? 'Cash Book Attested ✓ — Withdraw'
                  : 'Verify & Attest Cash Book'}
            </Button>
            <span className="text-[10px] font-medium text-slate-400">
              {cashBridge.caAttested
                ? `Attested by ${cashBridge.caAttestedBy ?? profile.ca.name}${cashBridge.caAttestedAt ? ` · ${formatDate(cashBridge.caAttestedAt)}` : ''}`
                : '1-click toggle · feeds Bank underwriting weight'}
            </span>
          </div>
        </div>

        <div className="grid gap-4 p-5 lg:grid-cols-12">
          <div className="space-y-3 lg:col-span-7">
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2.5">
                <p className="text-[9px] font-extrabold uppercase tracking-[0.09em] text-slate-400">Raw GST vs Bank Gap</p>
                <p className="mt-1 text-[16px] font-extrabold text-navy-950">{formatLakhs(cashBridge.rawGapLakhs)}</p>
                <p className="mt-0.5 text-[9.5px] font-semibold text-slate-500">{formatPct(cashBridge.rawGapPct)} raw</p>
              </div>
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 px-3 py-2.5">
                <p className="text-[9px] font-extrabold uppercase tracking-[0.09em] text-emerald-700">Explained Bridge</p>
                <p className="mt-1 text-[16px] font-extrabold text-emerald-900">{formatLakhs(cashBridge.explainedBridgeLakhs)}</p>
                <p className="mt-0.5 text-[9.5px] font-semibold text-emerald-800/80">{formatPct(cashBridge.bridgeCoveragePct)} coverage</p>
              </div>
              <div className={cn('rounded-xl border px-3 py-2.5', cashBridge.trueMismatchFlag ? 'border-red-200 bg-red-50/70' : 'border-slate-200 bg-slate-50/70')}>
                <p className={cn('text-[9px] font-extrabold uppercase tracking-[0.09em]', cashBridge.trueMismatchFlag ? 'text-red-700' : 'text-slate-400')}>Residual Unexplained</p>
                <p className={cn('mt-1 text-[16px] font-extrabold', cashBridge.trueMismatchFlag ? 'text-red-900' : 'text-navy-950')}>{formatLakhs(cashBridge.residualUnexplainedLakhs)}</p>
                <p className={cn('mt-0.5 text-[9.5px] font-semibold', cashBridge.trueMismatchFlag ? 'text-red-800/80' : 'text-slate-500')}>{formatPct(cashBridge.residualUnexplainedPct)} residual</p>
              </div>
              <div className="rounded-xl border border-navy-100 bg-navy-50/50 px-3 py-2.5">
                <p className="text-[9px] font-extrabold uppercase tracking-[0.09em] text-navy-600">Underwriting Turnover</p>
                <p className="mt-1 text-[16px] font-extrabold text-navy-950">{formatLakhs(cashBridge.conservativeTurnoverLakhs)}</p>
                <p className="mt-0.5 text-[9.5px] font-semibold text-slate-500">haircut {formatNumberIN(cashBridge.lenderHaircutPct, 0)}%</p>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-3.5">
              <p className="text-[10px] font-extrabold uppercase tracking-[0.1em] text-slate-400">Non-bank bridge buckets</p>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                {CASH_BRIDGE_BUCKET_DEFINITIONS.map((definition) => (
                  <div key={definition.key} className="flex items-start justify-between gap-3 rounded-lg bg-slate-50/80 px-3 py-2">
                    <div className="flex min-w-0 items-start gap-2">
                      <span className="mt-1 h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: definition.color }} />
                      <span className="text-[10.5px] font-semibold leading-snug text-slate-600">{definition.shortLabel}</span>
                    </div>
                    <span className="shrink-0 font-mono text-[11px] font-extrabold text-navy-950">{formatLakhs(cashBridge.buckets[definition.key])}</span>
                  </div>
                ))}
              </div>
              <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg bg-slate-50 px-3 py-2 text-[10.5px] font-semibold text-slate-500">
                <span>AA bank credits 100%: <strong className="font-mono text-navy-950">{formatLakhs(cashBridge.annualBankCreditsLakhs)}</strong></span>
                <span>Cash accepted ({formatNumberIN(100 - cashBridge.lenderHaircutPct, 0)}%): <strong className="font-mono text-emerald-700">{formatLakhs(cashBridge.acceptedCashTurnoverLakhs)}</strong></span>
                <span>Excluded cash: <strong className="font-mono text-amber-700">{formatLakhs(cashBridge.unacceptedCashTurnoverLakhs)}</strong></span>
              </div>
            </div>
          </div>

          <div className="space-y-3 lg:col-span-5">
            {cashBridge.compliance.flags.length > 0 ? (
              <div className="rounded-2xl border border-red-200 bg-red-50/70 p-3.5" role="alert">
                <p className="flex items-center gap-1.5 text-[11.5px] font-extrabold text-red-900">
                  <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                  Statutory cash compliance red flags ({cashBridge.compliance.flags.length})
                </p>
                <div className="mt-2 space-y-2">
                  {cashBridge.compliance.flags.slice(0, 4).map((flag, index) => (
                    <div key={`${flag.entryId}-${index}`} className="rounded-xl bg-white/85 px-3 py-2 ring-1 ring-red-200/70">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-[10.5px] font-extrabold text-red-950">{flag.title}</p>
                        <Badge tone="red">{flag.consequence}</Badge>
                      </div>
                      <p className="mt-1 text-[10px] leading-relaxed text-red-900/90">{flag.detail}</p>
                      <p className="mt-1 text-[9px] font-bold uppercase tracking-[0.08em] text-red-700/70">{flag.section} · {flag.legacySection}</p>
                    </div>
                  ))}
                  {cashBridge.compliance.flags.length > 4 && (
                    <p className="text-[10px] font-semibold text-red-800">+{cashBridge.compliance.flags.length - 4} more flagged entries in AA Reconciler.</p>
                  )}
                </div>
              </div>
            ) : (
              <div className="flex items-start gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50/60 px-3.5 py-3 text-[11px] leading-relaxed text-emerald-950">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
                <span>
                  <strong className="font-extrabold">No statutory cash compliance breaches.</strong> Logged cash entries are within Sec 186 (old 269ST), Sec 36(4)/36(6) (old 40A(3)) and Sec 185/188 (old 269SS/269T) limits.
                </span>
              </div>
            )}

            <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-3 text-[10.5px] leading-relaxed text-slate-500">
              <p className="font-extrabold text-navy-950">Cash Book / Ledger evidence</p>
              {cashBridge.cashBookFile ? (
                <>
                  <p className="mt-1 truncate font-semibold text-navy-950">{cashBridge.cashBookFile.name}</p>
                  <p className="mt-0.5">Uploaded {formatDate(cashBridge.cashBookFile.uploadedAt)} · SHA-256 <span className="font-mono">{shortHash(cashBridge.cashBookFile.sha256, 16, 10)}</span></p>
                  {cashBridge.cashBookFile.storagePath && (
                    <Button
                      variant="secondary"
                      size="sm"
                      className="mt-2"
                      onClick={() => {
                        void openSignedDocument(cashBridge.cashBookFile?.storagePath ?? '').catch((error) => {
                          toast(error instanceof Error ? error.message : 'Could not open the signed file link.', 'error');
                        });
                      }}
                    >
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                      View / Download File
                    </Button>
                  )}
                </>
              ) : (
                <p className="mt-1 text-amber-800">No Cash Book / Ledger file attached by the SME yet — request it via Raise Query before attesting if required.</p>
              )}
              {!cashBridge.caAttested && (
                <p className="mt-2 rounded-lg bg-amber-50 px-2.5 py-2 text-amber-900">
                  Until attested, the Bank BRE Pack applies <strong>0% weight</strong> to cash book turnover and does not give credit for unbanked cash.
                </p>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Client reverse loan auctions — read-only advisory */}
      <CaLoanAuctionCard lockerId={profile.id} />

      {/* CMA & Working Capital — editable and certifiable by the CA */}
      <CmaPanel />

      {/* Bank Certificates & CMA Desk */}
      <section className="card overflow-hidden">
        <div className="flex flex-col gap-2 border-b border-slate-100 px-5 py-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-700">
              <FileSignature className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h3 className="text-[15px] font-extrabold tracking-tight text-navy-950">Bank Certificates &amp; CMA Desk</h3>
              <p className="mt-0.5 max-w-2xl text-[11.5px] leading-relaxed text-slate-500">
                Individually certify and attach a separate simulated UDIN to each bank certificate for {profile.shortName}. Every certified document syncs live into the Bank / BRE Underwriting Pack.
              </p>
            </div>
          </div>
          <Badge tone={profile.caBankCertificates.length === BANK_CERTIFICATE_DEFINITIONS.length ? 'emerald' : 'amber'} dot className="shrink-0">
            {profile.caBankCertificates.length} of {BANK_CERTIFICATE_DEFINITIONS.length} certified
          </Badge>
        </div>
        <div className="grid gap-3 p-4 sm:p-5 md:grid-cols-2 xl:grid-cols-4">
          {BANK_CERTIFICATE_DEFINITIONS.map((definition) => {
            const certificate = profile.caBankCertificates.find((item) => item.type === definition.type);
            const busy = bankCertBusy === definition.type;
            return (
              <article
                key={definition.type}
                className={cn(
                  'flex flex-col rounded-2xl border p-4 transition',
                  certificate ? 'border-emerald-200 bg-emerald-50/40' : 'border-slate-200 bg-white',
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-[12.5px] font-extrabold leading-snug text-navy-950">{definition.label}</p>
                    <p className="mt-1 text-[10.5px] leading-relaxed text-slate-500">{definition.description}</p>
                  </div>
                  <Badge tone={certificate ? 'emerald' : 'amber'} className="shrink-0">
                    {certificate ? 'Certified' : 'Pending'}
                  </Badge>
                </div>

                {certificate ? (
                  <>
                    <div className="mt-3 rounded-xl border border-emerald-200 bg-white px-3 py-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-[9.5px] font-extrabold uppercase tracking-[0.1em] text-emerald-700">Simulated UDIN · {certificate.financialYear}</p>
                        <CopyButton text={certificate.udin} compact />
                      </div>
                      <p className="mt-1 break-all font-mono text-[12px] font-extrabold tracking-[0.04em] text-navy-950">{certificate.udin}</p>
                      <p className="mt-1 text-[10px] font-medium text-slate-500">Issued {formatDateTime(certificate.certifiedAt)}</p>
                    </div>
                    <div className="mt-2.5 grid grid-cols-2 gap-2">
                      {certificate.figures.map((figure) => (
                        <div key={figure.label} className="rounded-lg bg-white px-2.5 py-2 ring-1 ring-slate-200/80">
                          <p className="text-[8.5px] font-extrabold uppercase tracking-[0.08em] text-slate-400">{figure.label}</p>
                          <p className="mt-0.5 text-[11.5px] font-extrabold text-navy-950">{figure.value}</p>
                        </div>
                      ))}
                    </div>
                    <div className="mt-2.5 rounded-lg bg-white px-2.5 py-2 ring-1 ring-slate-200/80">
                      <p className="text-[8.5px] font-extrabold uppercase tracking-[0.08em] text-slate-400">Stamp SHA-256</p>
                      <p className="mt-0.5 break-all font-mono text-[9px] leading-relaxed text-slate-500">{certificate.stampHash}</p>
                    </div>
                  </>
                ) : (
                  <div className="mt-3 flex-1 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-3 py-3 text-[11px] leading-relaxed text-slate-500">
                    Not certified yet. Click below to generate a separate simulated UDIN and SHA-256 stamp for this certificate.
                  </div>
                )}

                <Button
                  variant={certificate ? 'secondary' : 'emerald'}
                  size="sm"
                  className="mt-3 w-full"
                  disabled={busy}
                  onClick={() => void handleCertifyBank(definition.type)}
                >
                  {busy ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  {busy ? 'Certifying…' : certificate ? 'Re-certify & issue fresh UDIN' : 'Certify & Attach UDIN'}
                </Button>
              </article>
            );
          })}
        </div>
        <div className="border-t border-slate-100 bg-slate-50/50 px-5 py-3 text-[11px] leading-relaxed text-slate-500">
          Each certificate carries its own 18-character simulated UDIN (YY + MRN + 10 alphanumeric) and SHA-256 stamp. Certified items appear in the Bank / BRE Pack under &ldquo;CA Bank Certificates &amp; CMA&rdquo;.
        </div>
      </section>

      <p className="text-[11px] leading-relaxed text-slate-400">
        Sandbox note: UDINs and SHA-256 stamps are simulated locally for demonstration and are not registered with ICAI. A real UDIN must be generated on the ICAI UDIN portal. The review desk is read/write for assigned clients on this browser only.
      </p>

      {/* Raise query modal */}
      <Modal
        open={queryOpen}
        onClose={() => {
          if (!queryBusy) setQueryOpen(false);
        }}
        title="Raise Query / Put File on Hold"
        subtitle={`${profile.legalName} · pushes a live Clarification Request to the SME Owner's Overview dashboard and Contact Desk.`}
        icon={<MessageSquarePlus className="h-5 w-5" aria-hidden="true" />}
        size="lg"
        hideClose={queryBusy}
        closeOnBackdrop={!queryBusy}
        footer={
          <>
            <Button variant="secondary" onClick={() => setQueryOpen(false)} disabled={queryBusy}>
              Cancel
            </Button>
            <Button variant="danger" onClick={() => void handleRaiseQuery()} disabled={queryBusy}>
              {queryBusy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Send className="h-4 w-4" aria-hidden="true" />}
              {queryBusy ? 'Sending query…' : 'Raise Query & Put File on Hold'}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {queryError && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-[12px] font-semibold text-red-800" role="alert">
              {queryError}
            </div>
          )}
          <div className="flex items-start gap-2.5 rounded-2xl border border-red-200 bg-red-50/70 px-4 py-3 text-[11.5px] leading-relaxed text-red-950">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              Raising this query puts <strong>{profile.shortName}</strong> on <strong>File Hold</strong> in the CA Workbench and shows an open Clarification Request on the SME Owner&apos;s dashboard and Contact Desk until the SME marks it resolved.
            </span>
          </div>
          <label className="block">
            <span className="mb-1 block text-[11.5px] font-bold text-slate-700">Query category</span>
            <select
              value={queryCategory}
              onChange={(event) => applyQueryTemplate(event.target.value as ClarificationCategory)}
              className="field h-10 py-2 text-[12.5px] font-bold"
              style={{ height: 40 }}
            >
              {QUERY_CATEGORIES.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-[11.5px] font-bold text-slate-700">Subject</span>
            <input
              type="text"
              value={querySubject}
              onChange={(event) => setQuerySubject(event.target.value)}
              className="field h-10 py-2 text-[12.5px] font-semibold"
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-[11.5px] font-bold text-slate-700">Clarification detail / missing bills</span>
            <textarea
              value={queryDetail}
              onChange={(event) => setQueryDetail(event.target.value)}
              rows={9}
              className="w-full resize-y rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-3 font-sans text-[11.5px] leading-relaxed text-slate-700 focus:border-navy-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-navy-500/15"
            />
          </label>
          <p className="text-[10.5px] leading-relaxed text-slate-400">
            The SME can resolve the request from the Overview dashboard or Contact Desk. Resolving the last open CA query lifts the file hold automatically.
          </p>
        </div>
      </Modal>
    </div>
  );
}
