export type Role = 'sme' | 'ca' | 'lender' | 'verifier';

export type PageId =
  | 'overview'
  | 'locker'
  | 'collateral'
  | 'stock-dp'
  | 'reconciler'
  | 'credit'
  | 'consents'
  | 'compliance'
  | 'insurance'
  | 'contact-desk'
  | 'audit-chain'
  | 'loan-auction'
  | 'npa-shield'
  | 'bank-auctions'
  | 'forensic-xray'
  | 'credit-passport'
  | 'ca-workbench'
  | 'bre-pack'
  | 'lender-data-room'
  | 'lender-memo'
  | 'verifier-queue';

export type ProfileId = string;

export type DocCategory =
  | 'GSTR-1'
  | 'GSTR-3B'
  | 'ITR Acknowledgement'
  | 'ITR JSON'
  | 'Balance Sheet & P&L'
  | 'Udyam Registration'
  | 'Bank Statement'
  | 'Land Patta / Title Deed'
  | 'Lease / Rent Agreement'
  | 'Shop / Municipal Trade License'
  | 'Asset & Liability Statement'
  | 'Insurance Policy';

export type DocSource = 'upload' | 'entitylocker' | 'gstn' | 'demo';

export type DocHealth = 'healthy' | 'review';

export interface VaultDocument {
  id: string;
  name: string;
  category: DocCategory;
  period: string;
  issuer: string;
  mimeType: string;
  size: number;
  sha256: string;
  uploadedAt: string;
  source: DocSource;
  health: DocHealth;
  verified: boolean;
  hasBlob?: boolean;
  /** Supabase Storage object path inside the private credit-documents bucket. */
  storagePath?: string;
  preview?: string;
  note?: string;
  /** Registry / government verification stamp for physical or offline records. */
  govVerified?: boolean;
  govVerifiedAt?: string;
  govVerifiedBy?: string;
  govRegistryRef?: string;
  govStampHash?: string;
  /** Registry rejection / flag with reason (rejected records stay unverified). */
  govRejected?: boolean;
  govRejectedAt?: string;
  govRejectedBy?: string;
  govRejectionCode?: RegistryRejectionCode;
  govRejectionReason?: string;
  govRejectionNote?: string;
  /** Set when the SME uploads a corrected replacement record for the same category. */
  govRejectionResolvedByDocId?: string;
}

export type RegistryRejectionCode =
  | 'blurry_scan'
  | 'owner_name_mismatch'
  | 'expired_trade_license'
  | 'details_mismatch'
  | 'other';

export type ConsentScopeId =
  | 'gst'
  | 'itr'
  | 'financials'
  | 'aa'
  | 'udyam'
  | 'collateral'
  | 'stock'
  | 'insurance';

export type ConsentExpiryOption = '24h' | '7d' | '30d';

export type ConsentStatus = 'active' | 'revoked' | 'expired';

export interface ConsentGrant {
  id: string;
  lenderId: string;
  /** Banker email the consent was granted to (public.lender_consents.lender_email). */
  lenderEmail?: string;
  scopes: ConsentScopeId[];
  purpose: string;
  createdAt: string;
  expiresAt: string;
  expiryOption: ConsentExpiryOption;
  readOnly: boolean;
  status: 'active' | 'revoked';
  revokedAt?: string;
  token: string;
}

export type AuditActor = 'SME Owner' | 'Lender' | 'System' | 'CA' | 'Government Verifier';

export type AuditAction =
  | 'consent_granted'
  | 'consent_revoked'
  | 'lender_access'
  | 'document_viewed'
  | 'memo_viewed'
  | 'data_room_denied'
  | 'tax_paid'
  | 'aa_linked'
  | 'aa_synced'
  | 'data_imported'
  | 'ca_brief_sent'
  | 'pack_exported'
  | 'documents_fetched'
  | 'document_uploaded'
  | 'financials_updated'
  | 'ca_certified'
  | 'registry_verified'
  | 'itr_parsed'
  | 'stock_updated'
  | 'al_statement_updated'
  | 'business_profile_updated'
  | 'insurance_requirement_updated'
  | 'insurance_policy_activated'
  | 'insurance_policy_uploaded'
  | 'contact_message_sent'
  | 'business_created'
  | 'vault_restored'
  | 'ca_bank_certificate_certified'
  | 'ca_query_raised'
  | 'bank_query_raised'
  | 'clarification_resolved'
  | 'ca_checklist_updated'
  | 'sanction_decision_recorded'
  | 'cersai_readiness_updated'
  | 'registry_rejected'
  | 'cash_bridge_attested'
  | 'cash_book_uploaded'
  | 'cash_entry_logged'
  | 'cash_entry_removed'
  | 'gst_json_parsed'
  | 'bank_statement_parsed'
  | 'cma_updated'
  | 'cma_certified'
  | 'loan_rfq_published'
  | 'loan_rfq_cancelled'
  | 'loan_auction_awarded'
  | 'voice_vault_update'
  | 'passport_issued'
  | 'passport_revoked'
  | 'geo_tagged';

export interface AuditEvent {
  id: string;
  timestamp: string;
  actor: AuditActor;
  action: AuditAction;
  detail: string;
  lenderId?: string;
  token: string;
}

export interface BankAccount {
  id: string;
  bankName: string;
  accountType: string;
  maskedNumber: string;
  ifsc: string;
  status: 'linked';
  linkedAt: string;
  primary?: boolean;
}

export type FilingType = 'GSTR-1' | 'GSTR-3B' | 'Advance Tax' | 'ITR';

export type PaymentMode = 'UPI' | 'NetBanking';

export interface Filing {
  id: string;
  type: FilingType;
  periodLabel: string;
  dueDate: string;
  amount: number;
  status: 'paid' | 'unpaid';
  paidAt?: string;
  challanNo?: string;
  utr?: string;
  paymentMode?: PaymentMode | 'GSTN Portal';
  amountPaid?: number;
  installmentPct?: number;
}

export interface MissingInvoice {
  id: string;
  vendor: string;
  invoiceNo: string;
  invoiceDate: string;
  taxableValue: number;
  gstAmount: number;
  issue: string;
}

export interface Financials {
  /** Trailing 12 monthly bank credit values, in ₹ Lakhs. */
  monthlyBankCredits: number[];
  /** Trailing 12 monthly GSTR-3B declared turnover values, in ₹ Lakhs. */
  monthlyGstr3b: number[];
  /** Trailing 12 monthly GSTR-1 declared turnover values, in ₹ Lakhs. */
  monthlyGstr1: number[];
  /** Trailing 12 monthly revenue recognised in books, in ₹ Lakhs. */
  monthlyBsRevenue: number[];
  /** Monthly average bank balance, in ₹ Lakhs. */
  mab: number;
  /** Annual operating expenses excluding interest, tax and depreciation (EBITDA basis), in ₹ Lakhs. */
  operatingExpenses: number;
  /** Existing monthly EMI / debt obligations, in ₹ Lakhs. */
  existingMonthlyEmi: number;
  /** Proposed monthly EMI for the new facility, in ₹ Lakhs. */
  proposedMonthlyEmi: number;
  /** Current assets, in ₹ Lakhs. */
  currentAssets: number;
  /** Current liabilities, in ₹ Lakhs. */
  currentLiabilities: number;
  /** Total interest-bearing debt, in ₹ Lakhs. */
  totalDebt: number;
  /** Tangible net worth, in ₹ Lakhs. */
  netWorth: number;
  /** Days sales outstanding. */
  debtorDays: number;
  /** Days payable outstanding. */
  creditorDays: number;
  /** Cheque bounces in the last 12 months. */
  chequeBounces: number;
  /** Late EMI payments in the last 12 months. */
  emiDelays: number;
  /** Effective GST rate on GSTR-3B turnover, in percent. */
  gstRatePct: number;
  /** Eligible input tax credit as a percentage of output GST. */
  itcRatioPct: number;
}

export interface CAProfile {
  name: string;
  firm: string;
  email: string;
  phone: string;
}

/* ---------- Offline collateral, ITR JSON, stock & DP, certifications ---------- */

export interface ItrJsonSummary {
  fileName: string;
  assessmentYear: string;
  pan: string;
  taxpayerName: string;
  form: string;
  filedDate?: string;
  /** Gross turnover in ₹ Lakhs (converted from the ITR JSON unit). */
  grossTurnover: number;
  /** Net profit in ₹ Lakhs. */
  netProfit: number;
  /** Tax paid in ₹ Lakhs. */
  taxPaid: number;
  /** Original unit declared in the ITR JSON file. */
  unit: string;
  uploadedAt: string;
  sha256: string;
  docId?: string;
}

export interface AssetLiabilityItem {
  id: string;
  type: 'asset' | 'liability';
  name: string;
  /** Value in ₹ Lakhs. */
  value: number;
}

export type StockCategory = 'Raw Material' | 'Work-in-Progress' | 'Finished Goods';

export interface StockItem {
  id: string;
  category: StockCategory;
  name: string;
  quantity: number;
  /** Unit cost in ₹ (per unit). */
  unitCost: number;
  /** Market value in ₹ (per unit). */
  marketValue: number;
}

export interface StockStatement {
  items: StockItem[];
  /** Unpaid sundry creditors in ₹ Lakhs. */
  unpaidCreditors: number;
  /** Bank margin on paid stock, in percent (default 25%). */
  bankMarginPct: number;
  /** Eligible receivables outstanding for less than 90 days, in ₹ Lakhs. */
  eligibleReceivables: number;
  /** Margin retained on eligible receivables, in percent (default 40%). */
  receivableMarginPct: number;
  /** Statement date (ISO). Age drives the RBI IRACP 90-day freshness indicator. */
  statementDate: string;
  lastStructuredBy?: 'fireworks' | 'local' | 'manual';
  lastStructuredAt?: string;
}

export interface StockDPResult {
  totalStockValue: number;
  unpaidCreditors: number;
  paidStockValue: number;
  bankMarginPct: number;
  bankMarginAmount: number;
  stockDrawingPower: number;
  eligibleReceivables: number;
  receivableMarginPct: number;
  eligibleReceivablesAfterMargin: number;
  finalDrawingPower: number;
  statementAgeDays: number;
  staleness: 'fresh' | 'approaching' | 'stale';
  stalenessLabel: string;
  daysToStale: number;
  itemValues: Record<string, number>;
}

export interface CaCertification {
  udin: string;
  stampHash: string;
  statementHash: string;
  certifiedAt: string;
  certifiedBy: string;
  caName: string;
  caFirm: string;
  membershipNo: string;
  financialYear: string;
}

/* ---------- GST portal JSON, bank statement CSV & CMA working capital ---------- */

export type GstReturnType = 'GSTR-3B' | 'GSTR-1';

export interface GstJsonSummary {
  fileName: string;
  returnType: GstReturnType;
  gstin: string;
  /** Filing period in MMYYYY format (e.g. 032026). */
  period: string;
  /** Human-readable period label (e.g. Mar 2026). */
  periodLabel: string;
  filingDate?: string;
  /** Taxable outward supplies (GSTR-3B) or total taxable value (GSTR-1), in ₹ Lakhs. */
  taxableTurnoverLakhs: number;
  /** Output tax liability (iamt + camt + samt) in ₹ Lakhs for GSTR-3B. */
  taxLiabilityLakhs: number;
  /** Eligible ITC (itc_avl net of reversals) in ₹ Lakhs for GSTR-3B. */
  eligibleItcLakhs: number;
  /** GSTR-1 section totals in ₹ Lakhs. */
  b2bLakhs?: number;
  b2clLakhs?: number;
  b2csLakhs?: number;
  expLakhs?: number;
  cdnLakhs?: number;
  invoiceCount?: number;
  sha256: string;
  uploadedAt: string;
  docId?: string;
  warnings: string[];
}

export interface BankStatementSummary {
  fileName: string;
  bankName?: string;
  accountNumberMasked?: string;
  statementFrom?: string;
  statementTo?: string;
  totalCreditsLakhs: number;
  totalDebitsLakhs: number;
  /** Monthly credit series in ₹ Lakhs, aligned to the trailing 12 months ending the current month. */
  monthlyCreditsLakhs: number[];
  monthlyCreditLabels: string[];
  averageMonthlyBalanceLakhs: number;
  closingBalanceLakhs?: number;
  emiOutflowCount: number;
  emiOutflowLakhs: number;
  chequeBounceCount: number;
  chequeBounceSamples: string[];
  transactionCount: number;
  monthsCovered: number;
  sha256: string;
  uploadedAt: string;
  docId?: string;
  warnings: string[];
}

export type CmaStage = 'last_audited' | 'current_provisional' | 'next_projected';

export interface CmaYearSnapshot {
  stage: CmaStage;
  yearLabel: string;
  salesLakhs: number;
  ebitdaLakhs: number;
  netProfitLakhs: number;
  netWorthLakhs: number;
  currentRatio: number;
  tolTnw: number;
}

export interface CmaCertification {
  certifiedAt: string;
  certifiedBy: string;
  caName: string;
  caFirm: string;
  membershipNo: string;
  udin: string;
  stampHash: string;
  snapshotHash: string;
}

export interface CmaState {
  snapshots: [CmaYearSnapshot, CmaYearSnapshot, CmaYearSnapshot];
  certified?: CmaCertification;
  updatedAt?: string;
  updatedBy?: string;
}

/* ---------- CA Bank Certificates, CMA Desk, queries & checklists ---------- */

export type CaBankCertificateType =
  | 'audited_bs_pl'
  | 'net_worth'
  | 'turnover'
  | 'cma_projection';

export interface CaBankCertificate {
  type: CaBankCertificateType;
  label: string;
  udin: string;
  stampHash: string;
  statementHash: string;
  certifiedAt: string;
  certifiedBy: string;
  caName: string;
  caFirm: string;
  membershipNo: string;
  financialYear: string;
  summary: string;
  figures: Array<{ label: string; value: string }>;
}

export type ClarificationSource = 'ca' | 'bank';

export type ClarificationCategory = 'missing_bills' | 'gst_bank_gap' | 'document' | 'insurance' | 'other';

export interface ClarificationRequest {
  id: string;
  source: ClarificationSource;
  category: ClarificationCategory;
  subject: string;
  detail: string;
  requestedBy: string;
  organization: string;
  requestedAt: string;
  status: 'open' | 'resolved';
  resolvedAt?: string;
  resolvedBy?: string;
  resolutionNote?: string;
  token: string;
  contactActivityId?: string;
}

export type StatutoryChecklistId = 'tax_audit_3cd' | 'gstr_9' | 'roc_mca';

export interface StatutoryChecklistItem {
  id: StatutoryChecklistId;
  label: string;
  description: string;
  applicable: boolean;
  done: boolean;
  completedAt?: string;
  updatedBy?: string;
}

/* ---------- BRE sanction decision & CERSAI ---------- */

export type BreDecisionType = 'in_principle_sanction' | 'hold' | 'query_raised';

export interface BreSanctionDecision {
  id: string;
  decision: BreDecisionType;
  lenderId: string;
  lenderName: string;
  officer: string;
  decidedAt: string;
  amountLakhs?: number;
  notes: string;
  reference: string;
  token: string;
  clarificationId?: string;
}

export type CersaiStepId =
  | 'collateral_documents_collected'
  | 'registry_verification_complete'
  | 'charge_holder_consent'
  | 'cersai_filing_acknowledged';

export interface CersaiState {
  steps: Record<CersaiStepId, boolean>;
  updatedAt?: string;
  updatedBy?: string;
  note?: string;
}

/* ---------- Insurance & Contact Desk ---------- */

export type InsuranceCoverType = 'BSUS' | 'BLUS';

export type InsuranceAddon = 'Burglary' | 'Machinery Breakdown';

export type InsurerCategory = 'bank_recommended' | 'psu' | 'private';

export interface InsuranceRequirement {
  coverType: InsuranceCoverType;
  hypothecationBankName: string;
  addons: InsuranceAddon[];
  loanFacility: string;
  updatedAt: string;
  updatedBy: string;
}

export interface InsuranceHypothecationClause {
  included: boolean;
  bankName: string;
  lossPayee: string;
  text: string;
}

export interface InsurancePolicyFile {
  name: string;
  size: number;
  mimeType: string;
  sha256: string;
  hasBlob: boolean;
}

export interface InsurancePolicy {
  id: string;
  source: 'marketplace' | 'upload';
  planId?: string;
  planName: string;
  insurerName: string;
  insurerShort: string;
  insurerCategory: InsurerCategory;
  coverType: InsuranceCoverType;
  policyNumber: string;
  /** Sum insured in ₹ Lakhs. */
  sumInsuredLakhs: number;
  /** Annual premium in ₹. */
  annualPremiumRupees: number;
  addons: InsuranceAddon[];
  startDate: string;
  renewalDate: string;
  activatedAt: string;
  verificationHash: string;
  file?: InsurancePolicyFile;
  hypothecation: InsuranceHypothecationClause;
  docId?: string;
}

export interface InsuranceState {
  requirement: InsuranceRequirement;
  policy?: InsurancePolicy;
}

export interface InsuranceEvaluation {
  stockValueLakhs: number;
  fixedAssetsLakhs: number;
  insurableAssetsLakhs: number;
  recommendedCoverType: InsuranceCoverType;
  recommendedCoverReason: string;
  requirement: InsuranceRequirement;
  requiredClauseText: string;
  policy?: InsurancePolicy;
  policyStatus: 'none' | 'active' | 'renewal_due' | 'expired';
  daysToRenewal: number;
  renewalFlag: boolean;
  clauseStatus: 'missing' | 'needs_update' | 'active';
  clauseMessage: string;
  coverageStatus: 'no_policy' | 'adequate' | 'minor_underinsurance' | 'underinsured';
  shortfallPct: number;
  shortfallLakhs: number;
  bsusWaiverApplied: boolean;
  underinsuranceMessage: string;
  coverTypeMismatch: boolean;
  missingAddons: InsuranceAddon[];
  requirementAligned: boolean;
}

export type ContactChannel = 'ca' | 'bank' | 'insurer';

export interface ContactActivity {
  id: string;
  timestamp: string;
  channel: ContactChannel;
  recipientName: string;
  recipientEmail: string;
  organization: string;
  subject: string;
  body: string;
  status: 'sent_sandbox' | 'received_sandbox';
  direction?: 'outgoing' | 'incoming';
  relatedClarificationId?: string;
  readAt?: string;
  token: string;
}

/* ---------- Cash & Non-Bank Reconciliation Bridge ---------- */

export interface CashBridgeBuckets {
  /** Cash Book Sales (counter cash & direct cash expenses) in ₹ Lakhs. */
  cashBookSales: number;
  /** Credit Sales / Pending Debtors (receivables) in ₹ Lakhs. */
  creditSales: number;
  /** Unlinked Bank / UPI QR / Net Gateway settlements in ₹ Lakhs. */
  unlinkedBank: number;
  /** Contra / Direct Party Offsets in ₹ Lakhs. */
  contraOffsets: number;
}

export interface CashBridgeFile {
  name: string;
  size: number;
  mimeType: string;
  sha256: string;
  uploadedAt: string;
  storagePath?: string;
  docId?: string;
}

export type CashEntryType =
  | 'cash_receipt'
  | 'cash_expense'
  | 'cash_expense_transport'
  | 'cash_loan_deposit_accepted'
  | 'cash_loan_deposit_repaid';

export interface CashComplianceEntry {
  id: string;
  type: CashEntryType;
  /** Date in YYYY-MM-DD format (used for per-day aggregation). */
  date: string;
  party: string;
  /** Amount in ₹ (not Lakhs). */
  amountRupees: number;
  note?: string;
  createdAt: string;
}

export interface CashBridgeState {
  buckets: CashBridgeBuckets;
  /** Lender haircut / weight applied to CA-attested Cash Book turnover (0–50%). Default 25%. */
  lenderHaircutPct: number;
  caAttested: boolean;
  caAttestedAt?: string;
  caAttestedBy?: string;
  cashBookFile?: CashBridgeFile;
  entries: CashComplianceEntry[];
  updatedAt?: string;
  updatedBy?: string;
}

export type CashComplianceRule = 'sec_186' | 'sec_36_4' | 'sec_185' | 'sec_188';

export interface CashComplianceFlag {
  entryId: string;
  rule: CashComplianceRule;
  section: string;
  legacySection: string;
  consequence: string;
  title: string;
  entryType: CashEntryType;
  date: string;
  party: string;
  amountRupees: number;
  thresholdRupees: number;
  groupTotalRupees?: number;
  detail: string;
}

export interface CashComplianceEvaluation {
  flags: CashComplianceFlag[];
  totalFlaggedRupees: number;
  penaltyExposureRupees: number;
  status: 'clear' | 'breach';
  countsByRule: Record<CashComplianceRule, number>;
}

export interface Profile {
  id: ProfileId;
  name: string;
  shortName: string;
  legalName: string;
  entityType: string;
  gstin: string;
  pan: string;
  udyam: string;
  city: string;
  state: string;
  addressLine: string;
  pincode: string;
  segment: string;
  tagline: string;
  badgeLabel: string;
  financials: Financials;
  docs: VaultDocument[];
  bankAccounts: BankAccount[];
  aaLastSyncedAt?: string;
  consents: ConsentGrant[];
  auditLog: AuditEvent[];
  filings: Filing[];
  missingInvoices: MissingInvoice[];
  ca: CAProfile;
  caLastSentAt?: string;
  caLastSentSignature?: string;
  caCertification?: CaCertification;
  itrJson?: ItrJsonSummary;
  gstJson?: GstJsonSummary;
  bankStatement?: BankStatementSummary;
  cma?: CmaState;
  assetLiability: AssetLiabilityItem[];
  stockStatement: StockStatement;
  insurance: InsuranceState;
  contactActivity: ContactActivity[];
  cashBridge: CashBridgeState;
  caBankCertificates: CaBankCertificate[];
  clarifications: ClarificationRequest[];
  statutoryChecklist: StatutoryChecklistItem[];
  breDecisions: BreSanctionDecision[];
  cersai: CersaiState;
  /** Owner account email (used for locker message routing / DMail fallback). */
  ownerEmail?: string;
  /** Latest loan requirement captured via Speak-to-Vault (advisory, in ₹ Lakhs). */
  voiceLoanRequirementLakhs?: number;
  /** Verified business / collateral geo-tag captured via browser geolocation + OpenStreetMap Nominatim. */
  geoTag?: GeoTag;
  /** Optional Company Identification Number (CIN) for companies. */
  cin?: string;
  /** True for seeded demo profiles (Apex / Metro); real businesses are false. */
  isDemo?: boolean;
  createdAt: string;
}

export interface InsurancePlan {
  id: string;
  insurerName: string;
  insurerShort: string;
  insurerCategory: InsurerCategory;
  planName: string;
  coverType: InsuranceCoverType;
  minSumInsuredLakhs: number;
  maxSumInsuredLakhs: number;
  standardSumInsuredLakhs: number;
  /** Indicative annual premium in ₹ at the standard sum insured. */
  annualPremiumRupees: number;
  addons: InsuranceAddon[];
  highlights: string[];
  bankPartner?: string;
  publishedByDefault: boolean;
}

/** Immutable, hash-chained audit event stored in public.mirror_chain_events. */
export interface ChainEvent {
  id: string;
  lockerId: string;
  actorId: string | null;
  actorRole: string;
  eventType: string;
  metadata: Record<string, unknown> | null;
  payloadHash: string;
  prevHash: string;
  chainHash: string;
  createdAt: string;
}

/* ---------- Reverse Loan Auction (blind term-sheet bidding) ---------- */

export type LoanFacilityType = 'Cash Credit / OD' | 'Term Loan' | 'Working Capital + Term Loan';

export interface AnonymizedAuctionMetrics {
  readiness_score: number;
  annual_gst_turnover_lakhs: number;
  nayak_limit_lakhs: number;
  collateral_value_lakhs: number;
  gov_verified_docs_count: number;
  ca_udin_count: number;
  cheque_bounces: number;
  cash_compliance_clean: boolean;
  latest_chain_hash: string;
  nayak_eligible?: boolean;
}

export interface LoanRfq {
  id: string;
  lockerId: string;
  ownerId: string;
  anonymousCode: string;
  facilityType: LoanFacilityType | string;
  requestedAmountLakhs: number;
  tenureMonths: number;
  sector: string;
  state: string;
  anonymizedMetrics: AnonymizedAuctionMetrics;
  status: string;
  winningBidId?: string;
  createdAt: string;
  expiresAt?: string;
}

export interface LenderBid {
  id: string;
  rfqId: string;
  bankerId?: string;
  lenderName: string;
  lenderEmail: string;
  offeredAmountLakhs: number;
  roiPct: number;
  processingFeePct: number;
  marginPct: number;
  sanctionDays: number;
  collateralRequired: boolean;
  insuranceCover: string;
  remarks: string;
  status: string;
  createdAt: string;
}

export interface GeoTag {
  latitude: number;
  longitude: number;
  displayName?: string;
  district?: string;
  city?: string;
  state?: string;
  postcode?: string;
  country?: string;
  capturedAt: string;
  source: 'live' | 'offline';
  target?: 'business' | 'collateral';
}

/* ---------- Zero-Trust QR Credit Passport ---------- */

export interface PassportSnapshot {
  readiness_score: number;
  turnover_band: string;
  nayak_eligible: boolean;
  gov_verified_docs_count: number;
  ca_udin_count: number;
  cheque_bounces: number;
  cash_compliance_status: string;
  latest_chain_hash: string;
  [key: string]: unknown;
}

export interface CreditPassport {
  id: string;
  lockerId: string;
  ownerId: string;
  passportCode: string;
  businessDisplayName: string;
  maskedGstin: string;
  state: string;
  snapshot: PassportSnapshot;
  isActive: boolean;
  expiresAt: string;
  createdAt: string;
  latestChainHash: string;
}

export interface AppState {
  version: number;
  activeProfileId: ProfileId;
  profiles: Record<ProfileId, Profile>;
  activeLenderId: string;
  /** Insurer plan publication switches loaded from public.insurance_plans (planId -> published). */
  publishedInsurancePlans: Record<string, boolean>;
  /** Live insurer plans loaded from public.insurance_plans. */
  insurancePlans?: InsurancePlan[];
  /** Tamper-proof audit chain events keyed by locker id. */
  chainEvents?: Record<string, ChainEvent[]>;
}

export interface AppSettings {
  fireworksApiKey: string;
  rememberKey: boolean;
}

/* ---------- Derived analytics types ---------- */

export interface FinancialMetrics {
  annualBankCredits: number;
  gstTurnover: number;
  gstr1Turnover: number;
  balanceSheetRevenue: number;
  avgMonthlyBankCredits: number;
  avgMonthlyGst3b: number;
  /** Residual unexplained GST-vs-bank variance % (after non-bank bridge). Drives true-mismatch flags. */
  gstBankVariancePct: number;
  /** Raw |AA bank credits − GSTR-3B turnover| ÷ GSTR-3B turnover (before bridge). */
  rawGstBankVariancePct: number;
  /** Raw absolute GST-vs-bank gap in ₹ Lakhs (before bridge). */
  rawGstBankGapLakhs: number;
  explainedBridgeLakhs: number;
  residualUnexplainedLakhs: number;
  residualUnexplainedPct: number;
  bridgeCoveragePct: number;
  cashBookSalesLakhs: number;
  creditSalesLakhs: number;
  unlinkedBankLakhs: number;
  contraOffsetsLakhs: number;
  caAttestedCashBook: boolean;
  lenderHaircutPct: number;
  acceptedCashTurnoverLakhs: number;
  unacceptedCashTurnoverLakhs: number;
  underwritingGstTurnoverLakhs: number;
  underwritingBookRevenueLakhs: number;
  effectiveBankCreditsLakhs: number;
  underwritingVariancePct: number;
  conservativeTurnoverLakhs: number;
  cashComplianceFlagCount: number;
  cashCompliancePenaltyExposureRupees: number;
  gstr1Vs3bPct: number;
  gstBankGap: number;
  gstBankVarianceFlag: boolean;
  gstr1MismatchFlag: boolean;
  ebitda: number;
  ebitdaMarginPct: number;
  annualDebtService: number;
  monthlyDebtService: number;
  dscr: number;
  currentRatio: number;
  debtToEquity: number;
  disciplineScore: number;
  mabCoverage: number;
  cashflowBufferPct: number;
  annualInterestEstimate: number;
  estimatedAnnualTax: number;
  workingCapitalGap: number;
}

export interface ScoreComponent {
  id: string;
  label: string;
  weight: number;
  score: number;
  summary: string;
}

export interface ScoreResult {
  total: number;
  grade: 'A+' | 'A' | 'B' | 'C' | 'D';
  band: 'Prime' | 'Strong' | 'Watch' | 'High Risk';
  summary: string;
  components: ScoreComponent[];
}

export interface ExposureProduct {
  id: 'wc' | 'term' | 'invoice';
  name: string;
  shortName: string;
  eligible: number;
  min: number;
  max: number;
  sharePct: number;
  formula: string;
  drivers: string[];
}

export interface ExposureResult {
  total: number;
  products: ExposureProduct[];
  summary: string;
}

export type FlagSeverity = 'critical' | 'high' | 'medium' | 'low';

export interface RedFlag {
  id: string;
  severity: FlagSeverity;
  title: string;
  detail: string;
  fix: string;
  impact: string;
  area: 'gst' | 'banking' | 'leverage' | 'discipline' | 'compliance' | 'documents' | 'cash';
}

export interface LenderOffer {
  id: string;
  lenderId: string;
  lenderName: string;
  lenderShort: string;
  lenderCategory: 'Bank' | 'NBFC';
  productName: string;
  productType: string;
  rateMin: number;
  rateMax: number;
  maxLimit: number;
  limitBasis: string;
  tenure: string;
  processingFee: string;
  approvalProbability: number;
  matchLabel: 'Best Match' | 'Strong Match' | 'Moderate Match' | 'Low Match';
  keyConditions: string[];
  exposureProduct: 'wc' | 'term' | 'invoice' | 'flexi';
}

export interface TaxSummary {
  periodLabel: string;
  taxableTurnover: number;
  gstRatePct: number;
  outputGst: number;
  itcRatioPct: number;
  eligibleItc: number;
  netPayable: number;
  cgst: number;
  sgst: number;
  missingItcGst: number;
  filingId?: string;
  filingStatus: 'paid' | 'unpaid' | 'none';
}

export interface FilingCompliance {
  overdueCount: number;
  dueSoonCount: number;
  upcomingCount: number;
  paidCount: number;
  nextFiling?: Filing;
  complianceScore: number;
  label: string;
}

export interface ProfileAnalytics {
  metrics: FinancialMetrics;
  score: ScoreResult;
  exposure: ExposureResult;
  redFlags: RedFlag[];
  offers: LenderOffer[];
  taxSummary: TaxSummary;
  compliance: FilingCompliance;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
  engine?: 'fireworks' | 'local';
  engineLabel?: string;
  engineVia?: 'direct' | 'proxy';
  fallbackNote?: string;
}

export interface ToastItem {
  id: string;
  message: string;
  tone: 'success' | 'info' | 'warning' | 'error';
}

/** Live Supabase Realtime notification shown in the top-bar bell feed. */
export interface AppNotification {
  id: string;
  title: string;
  detail: string;
  tone: 'success' | 'info' | 'warning' | 'error';
  createdAt: string;
  read: boolean;
  page?: PageId;
  source: 'realtime' | 'system';
}
