import { CA_MEMBERSHIP_NO } from '../data/catalog';
import type {
  CaBankCertificate,
  CaBankCertificateType,
  Profile,
  StatutoryChecklistItem,
} from '../types';
import { sha256Hex, stableStringify } from './crypto';
import { formatLakhs, getPeriodLabels } from './format';

const UDIN_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

function randomUdinSuffix(length: number): string {
  let out = '';
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const buffer = new Uint8Array(length);
    crypto.getRandomValues(buffer);
    for (let i = 0; i < length; i += 1) {
      out += UDIN_ALPHABET[buffer[i] % UDIN_ALPHABET.length];
    }
    return out;
  }
  for (let i = 0; i < length; i += 1) {
    out += UDIN_ALPHABET[Math.floor(Math.random() * UDIN_ALPHABET.length)];
  }
  return out;
}

/**
 * Authentic 18-character ICAI UDIN format:
 * YY (2-digit year) + MMMMMM (6-digit CA membership number) + 10 random uppercase alphanumerics.
 * Example: 26148293AKTSBN1359. This is a simulated UDIN for the sandbox — not registered with ICAI.
 */
export function generateSimulatedUdin(
  membershipNo: string = CA_MEMBERSHIP_NO,
  now: Date = new Date(),
): string {
  const yy = String(now.getFullYear()).slice(-2).padStart(2, '0');
  const mrn = membershipNo.replace(/\D/g, '').padStart(6, '0').slice(-6);
  return `${yy}${mrn}${randomUdinSuffix(10)}`;
}

export interface BankCertificateDefinition {
  type: CaBankCertificateType;
  label: string;
  shortLabel: string;
  description: string;
}

export const BANK_CERTIFICATE_DEFINITIONS: BankCertificateDefinition[] = [
  {
    type: 'audited_bs_pl',
    label: 'Audited Balance Sheet & P&L',
    shortLabel: 'Audited BS & P&L',
    description: 'Certified audited financial statements for the financial year with separate UDIN.',
  },
  {
    type: 'net_worth',
    label: 'Net Worth Certificate',
    shortLabel: 'Net Worth',
    description: 'Certified net worth based on the A&L statement and audited financials.',
  },
  {
    type: 'turnover',
    label: 'Turnover Certificate',
    shortLabel: 'Turnover',
    description: 'Certified turnover reconciling GST, books and ITR for the financial year.',
  },
  {
    type: 'cma_projection',
    label: 'CMA Projection / End-Use Certificate',
    shortLabel: 'CMA / End-Use',
    description: 'Credit Monitoring Arrangement projections and end-use of proposed bank facility.',
  },
];

export function getBankCertificateDefinition(type: CaBankCertificateType): BankCertificateDefinition {
  return (
    BANK_CERTIFICATE_DEFINITIONS.find((item) => item.type === type) ??
    BANK_CERTIFICATE_DEFINITIONS[0]
  );
}

function assetLiabilityTotals(profile: Profile): { assets: number; liabilities: number; netWorth: number } {
  const assets = profile.assetLiability
    .filter((item) => item.type === 'asset')
    .reduce((total, item) => total + (Number(item.value) || 0), 0);
  const liabilities = profile.assetLiability
    .filter((item) => item.type === 'liability')
    .reduce((total, item) => total + (Number(item.value) || 0), 0);
  return {
    assets: Math.round(assets * 100) / 100,
    liabilities: Math.round(liabilities * 100) / 100,
    netWorth: Math.round((assets - liabilities) * 100) / 100,
  };
}

function sumSeries(values: number[]): number {
  return Math.round(values.reduce((total, value) => total + (Number.isFinite(value) ? value : 0), 0) * 100) / 100;
}

function certificateFigures(
  profile: Profile,
  type: CaBankCertificateType,
): { summary: string; figures: Array<{ label: string; value: string }> } {
  const fin = profile.financials;
  const gstTurnover = sumSeries(fin.monthlyGstr3b);
  const gstr1Turnover = sumSeries(fin.monthlyGstr1);
  const bookRevenue = sumSeries(fin.monthlyBsRevenue);
  const ebitda = Math.round((bookRevenue - fin.operatingExpenses) * 100) / 100;
  const al = assetLiabilityTotals(profile);
  const annualDebtService = Math.round((fin.existingMonthlyEmi + fin.proposedMonthlyEmi) * 12 * 100) / 100;
  const dscr = annualDebtService > 0 ? ebitda / annualDebtService : ebitda > 0 ? 99 : 0;

  switch (type) {
    case 'audited_bs_pl':
      return {
        summary: `Audited financial statements for ${profile.legalName} — book revenue ${formatLakhs(bookRevenue)}, EBITDA ${formatLakhs(ebitda)}.`,
        figures: [
          { label: 'Book revenue', value: formatLakhs(bookRevenue) },
          { label: 'EBITDA', value: formatLakhs(ebitda) },
          { label: 'Net worth', value: formatLakhs(fin.netWorth) },
          { label: 'Total debt', value: formatLakhs(fin.totalDebt) },
        ],
      };
    case 'net_worth':
      return {
        summary: `Net worth certificate for ${profile.legalName} — A&L net worth ${formatLakhs(al.netWorth)}; financials net worth ${formatLakhs(fin.netWorth)}.`,
        figures: [
          { label: 'A&L net worth', value: formatLakhs(al.netWorth) },
          { label: 'Financials net worth', value: formatLakhs(fin.netWorth) },
          { label: 'Total assets', value: formatLakhs(al.assets) },
          { label: 'Total liabilities', value: formatLakhs(al.liabilities) },
        ],
      };
    case 'turnover':
      return {
        summary: `Turnover certificate for ${profile.legalName} — GSTR-3B ${formatLakhs(gstTurnover)}, books ${formatLakhs(bookRevenue)}${profile.itrJson ? `, ITR ${formatLakhs(profile.itrJson.grossTurnover)}` : ', ITR not parsed'}.`,
        figures: [
          { label: 'GSTR-3B turnover', value: formatLakhs(gstTurnover) },
          { label: 'GSTR-1 turnover', value: formatLakhs(gstr1Turnover) },
          { label: 'Book revenue', value: formatLakhs(bookRevenue) },
          {
            label: 'ITR gross turnover',
            value: profile.itrJson ? formatLakhs(profile.itrJson.grossTurnover) : 'Not parsed',
          },
        ],
      };
    case 'cma_projection':
    default: {
      const projectedRevenue = Math.round(bookRevenue * 1.12 * 100) / 100;
      const projectedEbitda = Math.round(ebitda * 1.15 * 100) / 100;
      return {
        summary: `CMA projection / end-use certificate for ${profile.legalName} — projected revenue ${formatLakhs(projectedRevenue)}, projected EBITDA ${formatLakhs(projectedEbitda)}.`,
        figures: [
          { label: 'Projected revenue (+12%)', value: formatLakhs(projectedRevenue) },
          { label: 'Projected EBITDA (+15%)', value: formatLakhs(projectedEbitda) },
          { label: 'Annual debt service', value: formatLakhs(annualDebtService) },
          { label: 'Projected DSCR', value: dscr >= 90 ? 'Nil debt' : `${dscr.toFixed(2)}×` },
        ],
      };
    }
  }
}

export async function buildBankCertificate(args: {
  profile: Profile;
  type: CaBankCertificateType;
  certifiedAt: Date;
  membershipNo?: string;
}): Promise<CaBankCertificate> {
  const { profile, type, certifiedAt } = args;
  const definition = getBankCertificateDefinition(type);
  const membershipNo = args.membershipNo ?? CA_MEMBERSHIP_NO;
  const periods = getPeriodLabels(certifiedAt);
  const financialYear = periods.bs.replace(' (Audited)', '');
  const { summary, figures } = certificateFigures(profile, type);
  const udin = generateSimulatedUdin(membershipNo, certifiedAt);
  const statementHash = await sha256Hex(
    stableStringify({
      profileId: profile.id,
      pan: profile.pan,
      type,
      financialYear,
      financials: profile.financials,
      assetLiability: profile.assetLiability,
      itrJson: profile.itrJson ?? null,
      documentHashes: profile.docs.map((doc) => doc.sha256),
    }),
  );
  const stampHash = await sha256Hex(
    stableStringify({
      udin,
      type,
      pan: profile.pan,
      caName: profile.ca.name,
      caFirm: profile.ca.firm,
      membershipNo,
      statementHash,
      financialYear,
      certifiedAt: certifiedAt.toISOString(),
    }),
  );
  return {
    type,
    label: definition.label,
    udin,
    stampHash,
    statementHash,
    certifiedAt: certifiedAt.toISOString(),
    certifiedBy: profile.ca.name,
    caName: profile.ca.name,
    caFirm: profile.ca.firm,
    membershipNo,
    financialYear,
    summary,
    figures,
  };
}

export function isCompanyOrLlp(entityType: string): boolean {
  return /pvt|private|limited|llp/i.test(entityType);
}

export function buildDefaultStatutoryChecklist(entityType: string): StatutoryChecklistItem[] {
  return [
    {
      id: 'tax_audit_3cd',
      label: 'Tax Audit — Form 3CD',
      description: 'Tax audit report under Section 44AB with Form 3CD/3CE details.',
      applicable: true,
      done: false,
    },
    {
      id: 'gstr_9',
      label: 'GSTR-9 Annual Return',
      description: 'Annual GST return reconciliation for the financial year.',
      applicable: true,
      done: false,
    },
    {
      id: 'roc_mca',
      label: 'ROC / MCA filings',
      description: 'AOC-4 / MGT-7 or LLP annual filings with the Registrar of Companies.',
      applicable: isCompanyOrLlp(entityType),
      done: false,
    },
  ];
}
