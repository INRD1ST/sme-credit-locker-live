import type {
  ConsentScopeId,
  DocCategory,
  DocSource,
  LenderOffer,
  ProfileId,
} from '../types';

export const STATE_VERSION = 5;
export const STORAGE_KEY = 'sme_credit_locker_state_v1';
export const SETTINGS_KEY = 'sme_credit_locker_settings_v1';
export const SESSION_KEY = 'sme_credit_locker_session_key_v1';

export const FIREWORKS_URL = 'https://api.fireworks.ai/inference/v1/chat/completions';
export const FIREWORKS_MODEL = 'auto';
export const ANALYZE_PROXY_URL = '/api/analyze';

export const BRAND_BYLINE = 'by BOM Protocol · sme.bom.ae';
export const BRAND_URL = 'https://sme.bom.ae';

export const CA_MEMBERSHIP_NO = '148293';
export const CA_EMAIL = 'rohan@deshmukhca.in';
export const CA_PHONE = '+91 98220 41182';

export const BRE_OFFICER_CREDENTIALS: Record<
  string,
  { officer: string; empId: string; desk: string }
> = {
  hdfc: { officer: 'Priya Nair', empId: 'HDFC-BRE-2041', desk: 'MSME BRE — Working Capital' },
  sbi: { officer: 'Arjun Mehta', empId: 'SBI-BRE-1187', desk: 'MSME Credit — Term Loan' },
  icici: { officer: 'Kavya Rao', empId: 'ICICI-BRE-3320', desk: 'InstaOD Digital Underwriting' },
  bajaj: { officer: 'Rahul Sethi', empId: 'BAJAJ-BRE-0916', desk: 'SME Flexi — Credit Risk' },
};

export const VERIFIER_CREDENTIALS: Record<string, { node: string; officer: string; id: string }> = {
  Maharashtra: { node: 'Maharashtra e-Registry Node', officer: 'Registrar Verifier', id: 'GOV-MH-0412' },
  Delhi: { node: 'Delhi e-Registry Node', officer: 'Sub-Registrar Verifier', id: 'GOV-DL-0208' },
};

export const ITR_JSON_CATEGORY: DocCategory = 'ITR JSON';
export const INSURANCE_DOC_CATEGORY: DocCategory = 'Insurance Policy';

export const DOC_CATEGORIES: DocCategory[] = [
  'GSTR-1',
  'GSTR-3B',
  'ITR Acknowledgement',
  'Balance Sheet & P&L',
  'Udyam Registration',
  'Bank Statement',
];

export const CORE_DOC_CATEGORIES: DocCategory[] = [...DOC_CATEGORIES];

export const OFFLINE_COLLATERAL_CATEGORIES: DocCategory[] = [
  'Land Patta / Title Deed',
  'Lease / Rent Agreement',
  'Shop / Municipal Trade License',
  'Asset & Liability Statement',
];

export const REGISTRY_DOC_CATEGORIES: DocCategory[] = [
  'Land Patta / Title Deed',
  'Lease / Rent Agreement',
  'Shop / Municipal Trade License',
];

export const ALL_DOC_CATEGORIES: DocCategory[] = [
  ...DOC_CATEGORIES,
  ITR_JSON_CATEGORY,
  INSURANCE_DOC_CATEGORY,
  ...OFFLINE_COLLATERAL_CATEGORIES,
];

export interface LenderDefinition {
  id: string;
  name: string;
  short: string;
  category: 'Bank' | 'NBFC';
  color: string;
  bg: string;
  productHint: string;
}

export const LENDERS: LenderDefinition[] = [
  {
    id: 'hdfc',
    name: 'HDFC Bank',
    short: 'HDFC',
    category: 'Bank',
    color: '#0B3B8C',
    bg: '#E8EEFB',
    productHint: 'Working Capital CC/OD',
  },
  {
    id: 'sbi',
    name: 'SBI',
    short: 'SBI',
    category: 'Bank',
    color: '#14639B',
    bg: '#E4F3FA',
    productHint: 'MSME Smart Term Loan',
  },
  {
    id: 'icici',
    name: 'ICICI Bank',
    short: 'ICICI',
    category: 'Bank',
    color: '#A32035',
    bg: '#FCECEF',
    productHint: 'InstaOD Business',
  },
  {
    id: 'bajaj',
    name: 'Bajaj Finance',
    short: 'BAJAJ',
    category: 'NBFC',
    color: '#1D3F8F',
    bg: '#EDF1FF',
    productHint: 'SME Flexi Loan',
  },
];

/**
 * Dynamic lender registry for real bank / NBFC accounts created through
 * Consent Manager or derived from a signed-in banker's profile.
 */
const CUSTOM_LENDERS = new Map<string, LenderDefinition>();

export function registerCustomLender(lender: LenderDefinition): LenderDefinition {
  const existing = CUSTOM_LENDERS.get(lender.id);
  if (existing) return existing;
  CUSTOM_LENDERS.set(lender.id, lender);
  return lender;
}

export function getLender(lenderId: string): LenderDefinition {
  return LENDERS.find((lender) => lender.id === lenderId) ?? CUSTOM_LENDERS.get(lenderId) ?? LENDERS[0];
}

export function slugifyLender(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
}

/** Resolve a real bank / NBFC name + email to a stable lender id, registering it if unknown. */
export function resolveLenderIdForBank(bankName: string, bankEmail = ''): string {
  const name = bankName.trim();
  const email = bankEmail.trim().toLowerCase();
  const haystack = `${name} ${email}`.toLowerCase();
  const known = LENDERS.find((lender) => {
    const lenderName = lender.name.toLowerCase();
    const short = lender.short.toLowerCase();
    const domainToken = email.split('@')[1]?.split('.')[0] ?? '';
    return (
      (name && lenderName === name.toLowerCase()) ||
      (name && haystack.includes(lenderName)) ||
      (domainToken && (domainToken === short || domainToken.startsWith(short) || domainToken.includes(short))) ||
      (name && name.toLowerCase().split(/\s+/)[0] === short)
    );
  });
  if (known) return known.id;

  const displayName = name || (email ? email.split('@')[1] : '') || 'Bank Partner';
  const id = `ext_${slugifyLender(displayName)}`;
  const short =
    displayName
      .split(/\s+/)
      .filter(Boolean)
      .map((word) => word[0])
      .join('')
      .slice(0, 4)
      .toUpperCase() || 'BANK';
  registerCustomLender({
    id,
    name: displayName,
    short,
    category: /nbfc|finance|capital|finserv|cred/i.test(displayName) ? 'NBFC' : 'Bank',
    color: '#0B3B8C',
    bg: '#E8EEFB',
    productHint: 'MSME Credit Assessment',
  });
  return id;
}

export interface ConsentScopeDefinition {
  id: ConsentScopeId;
  label: string;
  shortLabel: string;
  description: string;
  categories: DocCategory[];
  sensitive?: boolean;
}

export const CONSENT_SCOPES: ConsentScopeDefinition[] = [
  {
    id: 'gst',
    label: 'GST Returns',
    shortLabel: 'GST',
    description: 'GSTR-1 & GSTR-3B filings, declared turnover and reconciliation.',
    categories: ['GSTR-1', 'GSTR-3B'],
  },
  {
    id: 'itr',
    label: 'ITR Acknowledgement & JSON',
    shortLabel: 'ITR',
    description: 'Income-tax return acknowledgement, parsed ITR .json figures and filing history.',
    categories: ['ITR Acknowledgement', 'ITR JSON'],
  },
  {
    id: 'financials',
    label: 'Balance Sheet & P&L',
    shortLabel: 'Financials',
    description: 'Audited financial statements, book revenue and leverage ratios.',
    categories: ['Balance Sheet & P&L'],
  },
  {
    id: 'aa',
    label: 'AA Bank Summary',
    shortLabel: 'AA Summary',
    description:
      'Linked-account cashflow, MAB, bank statements, discipline score and underwriting ratios. Required for the AI Credit Exposure Memo.',
    categories: ['Bank Statement'],
    sensitive: true,
  },
  {
    id: 'udyam',
    label: 'Udyam Registration',
    shortLabel: 'Udyam',
    description: 'MSME registration certificate and enterprise identity.',
    categories: ['Udyam Registration'],
  },
  {
    id: 'collateral',
    label: 'Offline Collateral & A&L',
    shortLabel: 'Collateral',
    description:
      'Land Patta / Title Deed, Lease Agreement, Trade License, registry verification status and Asset & Liability statement.',
    categories: OFFLINE_COLLATERAL_CATEGORIES,
    sensitive: true,
  },
  {
    id: 'stock',
    label: 'Stock Statement & Drawing Power',
    shortLabel: 'Stock / DP',
    description:
      'AI-structured stock statement, drawing power, margins, eligible receivables and RBI IRACP freshness.',
    categories: [],
  },
  {
    id: 'insurance',
    label: 'Insurance & Bank Hypothecation',
    shortLabel: 'Insurance',
    description:
      'Active policy schedule, sum insured vs live stock, renewal status, add-ons and Bank Hypothecation / Loss Payee clause.',
    categories: ['Insurance Policy'],
    sensitive: true,
  },
];

export function getScope(id: ConsentScopeId): ConsentScopeDefinition {
  return CONSENT_SCOPES.find((scope) => scope.id === id) ?? CONSENT_SCOPES[0];
}

export function categoryToScope(category: DocCategory): ConsentScopeId {
  switch (category) {
    case 'GSTR-1':
    case 'GSTR-3B':
      return 'gst';
    case 'ITR Acknowledgement':
    case 'ITR JSON':
      return 'itr';
    case 'Balance Sheet & P&L':
      return 'financials';
    case 'Udyam Registration':
      return 'udyam';
    case 'Bank Statement':
      return 'aa';
    case 'Land Patta / Title Deed':
    case 'Lease / Rent Agreement':
    case 'Shop / Municipal Trade License':
    case 'Asset & Liability Statement':
      return 'collateral';
    case 'Insurance Policy':
      return 'insurance';
  }
}

export function scopeAllowsCategory(scopes: ConsentScopeId[], category: DocCategory): boolean {
  return scopes.includes(categoryToScope(category));
}

export const SOURCE_LABELS: Record<DocSource, string> = {
  upload: 'Local Upload',
  entitylocker: 'EntityLocker',
  gstn: 'GSTN',
  demo: 'Demo Vault',
};

export const ACCEPTED_UPLOAD_TYPES =
  '.pdf,.csv,.json,.txt,.png,.jpg,.jpeg,.webp,application/pdf,text/csv,application/json,text/plain,image/png,image/jpeg,image/webp';

export const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;

/**
 * Per-locker AA sandbox account directory. Real lockers derive candidate accounts
 * from the business's linked bank account (IFSC verified at onboarding) in the UI.
 */
export const AVAILABLE_AA_ACCOUNTS: Record<
  ProfileId,
  Array<{
    id: string;
    bankName: string;
    accountType: string;
    maskedNumber: string;
    ifsc: string;
    primary?: boolean;
  }>
> = {};

export interface LenderProductDefinition {
  id: string;
  lenderId: string;
  productName: string;
  productType: string;
  exposureProduct: LenderOffer['exposureProduct'];
  rateMin: number;
  rateMax: number;
  tenure: string;
  processingFee: string;
  minScore: number;
  baseProbability: number;
  scoreSlope: number;
  gstStrict: boolean;
  mismatchPenalty: number;
  overduePenalty: number;
  limitFactor: number;
  keyConditions: string[];
}

export const LENDER_PRODUCTS: LenderProductDefinition[] = [
  {
    id: 'hdfc-wc',
    lenderId: 'hdfc',
    productName: 'Business Growth — Working Capital CC/OD',
    productType: 'Working Capital CC/OD',
    exposureProduct: 'wc',
    rateMin: 10.5,
    rateMax: 14.5,
    tenure: '12 months, revolving',
    processingFee: '1.00% + GST',
    minScore: 68,
    baseProbability: 60,
    scoreSlope: 1.2,
    gstStrict: true,
    mismatchPenalty: 12,
    overduePenalty: 5,
    limitFactor: 0.95,
    keyConditions: [
      'GST-bank variance under 12%',
      'MAB ≥ 2× proposed EMI',
      'Stock & book-debt statements',
    ],
  },
  {
    id: 'sbi-term',
    lenderId: 'sbi',
    productName: 'SBI MSME Smart Term Loan',
    productType: 'MSME Term Loan',
    exposureProduct: 'term',
    rateMin: 9.8,
    rateMax: 12.5,
    tenure: 'Up to 84 months',
    processingFee: '0.75% + GST',
    minScore: 62,
    baseProbability: 62,
    scoreSlope: 1.15,
    gstStrict: false,
    mismatchPenalty: 8,
    overduePenalty: 5,
    limitFactor: 1.0,
    keyConditions: [
      'DSCR ≥ 1.50× on proposed EMI',
      'Debt-equity below 2.0×',
      'Udyam registration & audited financials',
    ],
  },
  {
    id: 'icici-od',
    lenderId: 'icici',
    productName: 'ICICI Business InstaOD',
    productType: 'Digital Overdraft',
    exposureProduct: 'wc',
    rateMin: 11.0,
    rateMax: 15.0,
    tenure: '12 months, digital renewal',
    processingFee: '1.25% + GST',
    minScore: 72,
    baseProbability: 58,
    scoreSlope: 1.2,
    gstStrict: true,
    mismatchPenalty: 12,
    overduePenalty: 5,
    limitFactor: 0.85,
    keyConditions: [
      'Clean 12-month banking conduct',
      'GSTR-1 / 3B variance under 5%',
      'Annual turnover above ₹1 Cr',
    ],
  },
  {
    id: 'bajaj-flexi',
    lenderId: 'bajaj',
    productName: 'Bajaj Finance SME Flexi Loan',
    productType: 'Flexi Business Loan',
    exposureProduct: 'flexi',
    rateMin: 14.0,
    rateMax: 18.5,
    tenure: '24–48 months',
    processingFee: 'Up to 2.00% + GST',
    minScore: 45,
    baseProbability: 58,
    scoreSlope: 1.1,
    gstStrict: false,
    mismatchPenalty: 5,
    overduePenalty: 3,
    limitFactor: 0.9,
    keyConditions: [
      'Minimum 3 years of business vintage',
      'Bank credits ≥ 1.5× proposed EMI',
      'Flexible part-prepayment after 6 EMIs',
    ],
  },
];

export const SANDBOX_DATASETS: Array<{
  id: string;
  category: DocCategory;
  source: 'entitylocker' | 'gstn';
  connector: 'EntityLocker' | 'GSTN';
  title: string;
  description: string;
  periodKey: 'gstr' | 'itr' | 'bs' | 'udyam' | 'bank';
}> = [
  {
    id: 'gstr1',
    category: 'GSTR-1',
    source: 'gstn',
    connector: 'GSTN',
    title: 'GSTR-1 — Outward Supplies',
    description: 'Invoice-wise outward supplies return filed with GSTN.',
    periodKey: 'gstr',
  },
  {
    id: 'gstr3b',
    category: 'GSTR-3B',
    source: 'gstn',
    connector: 'GSTN',
    title: 'GSTR-3B — Summary Return',
    description: 'Monthly summary return with declared turnover and ITC.',
    periodKey: 'gstr',
  },
  {
    id: 'itr',
    category: 'ITR Acknowledgement',
    source: 'entitylocker',
    connector: 'EntityLocker',
    title: 'ITR Acknowledgement',
    description: 'Income-tax e-filing acknowledgement with PAN & AY.',
    periodKey: 'itr',
  },
  {
    id: 'financials',
    category: 'Balance Sheet & P&L',
    source: 'entitylocker',
    connector: 'EntityLocker',
    title: 'Audited Balance Sheet & P&L',
    description: 'Audited annual financial statements signed by the CA.',
    periodKey: 'bs',
  },
  {
    id: 'udyam',
    category: 'Udyam Registration',
    source: 'entitylocker',
    connector: 'EntityLocker',
    title: 'Udyam Registration Certificate',
    description: 'Ministry of MSME registration certificate.',
    periodKey: 'udyam',
  },
  {
    id: 'bank',
    category: 'Bank Statement',
    source: 'entitylocker',
    connector: 'EntityLocker',
    title: 'Bank Statement — 12 Months',
    description: 'Consolidated current account statement for AA reconciliation.',
    periodKey: 'bank',
  },
];

export const CASHFLOW_COLORS = {
  bank: '#0E9F6E',
  gst: '#1E3B61',
  book: '#D97706',
  grid: '#E2E8F0',
  muted: '#64748B',
};
