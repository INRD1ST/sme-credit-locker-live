import type { CashBridgeBuckets, PageId, StockCategory } from '../types';
import type { FireworksMessage } from './fireworks';
import { round2 } from './format';

export type VoiceRecommendedTab =
  | 'documents'
  | 'offline_collateral'
  | 'aa_reconciler'
  | 'loan_auction'
  | 'stock_dp'
  | 'credit_analyzer'
  | 'insurance'
  | 'compliance'
  | 'credit_passport'
  | 'forensic_xray'
  | 'npa_shield'
  | 'consents'
  | 'contact_desk'
  | 'audit_chain';

export const VOICE_TAB_TARGETS: Record<VoiceRecommendedTab, { page: PageId; label: string }> = {
  documents: { page: 'locker', label: 'Document Locker' },
  offline_collateral: { page: 'collateral', label: 'Offline Collateral' },
  aa_reconciler: { page: 'reconciler', label: 'AA & Cash Bridge' },
  loan_auction: { page: 'loan-auction', label: 'Reverse Loan Auction' },
  stock_dp: { page: 'stock-dp', label: 'Stock & DP Builder' },
  credit_analyzer: { page: 'credit', label: 'CMA & Analyzer' },
  insurance: { page: 'insurance', label: 'Insurance Marketplace' },
  compliance: { page: 'compliance', label: 'Compliance Copilot' },
  credit_passport: { page: 'credit-passport', label: 'Credit Passport' },
  forensic_xray: { page: 'forensic-xray', label: 'Forensic X-Ray' },
  npa_shield: { page: 'npa-shield', label: 'NPA Shield & Savings' },
  consents: { page: 'consents', label: 'Consent Manager' },
  contact_desk: { page: 'contact-desk', label: 'Contact Desk' },
  audit_chain: { page: 'audit-chain', label: 'Audit Chain' },
};

const VOICE_TAB_ALIASES: Record<string, VoiceRecommendedTab> = {
  documents: 'documents',
  document: 'documents',
  docs: 'documents',
  document_locker: 'documents',
  locker: 'documents',
  offline_collateral: 'offline_collateral',
  collateral: 'offline_collateral',
  patta: 'offline_collateral',
  land: 'offline_collateral',
  aa_reconciler: 'aa_reconciler',
  aa: 'aa_reconciler',
  reconciler: 'aa_reconciler',
  cash_bridge: 'aa_reconciler',
  loan_auction: 'loan_auction',
  auction: 'loan_auction',
  stock_dp: 'stock_dp',
  stock: 'stock_dp',
  drawing_power: 'stock_dp',
  credit_analyzer: 'credit_analyzer',
  credit: 'credit_analyzer',
  cma: 'credit_analyzer',
  analyzer: 'credit_analyzer',
  insurance: 'insurance',
  policy: 'insurance',
  compliance: 'compliance',
  tax: 'compliance',
  credit_passport: 'credit_passport',
  passport: 'credit_passport',
  verify: 'credit_passport',
  forensic_xray: 'forensic_xray',
  forensic: 'forensic_xray',
  npa_shield: 'npa_shield',
  npa: 'npa_shield',
  consents: 'consents',
  consent: 'consents',
  contact_desk: 'contact_desk',
  contact: 'contact_desk',
  messages: 'contact_desk',
  audit_chain: 'audit_chain',
  audit: 'audit_chain',
};

/** Normalize AI-provided tab keys/aliases into a supported Speak-to-Vault target tab. */
export function normalizeRecommendedTab(value: unknown): VoiceRecommendedTab | null {
  if (typeof value !== 'string') return null;
  const key = value
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_')
    .replace(/[^a-z_]/g, '');
  if (!key) return null;
  return VOICE_TAB_ALIASES[key] ?? null;
}

/** Concise live-locker context passed to Fireworks Nexus so answers name this business's actual gaps. */
export interface VoiceVaultContext {
  entityType: string;
  readinessScore: number;
  missingDocs: string[];
  verifiedDocsCount: number;
  coreDocsCount: number;
  hasItr: boolean;
  hasGst: boolean;
  hasBankCsv: boolean;
  hasCaUdin: boolean;
  govVerifiedDocs: number;
  stockStatus?: 'fresh' | 'approaching' | 'stale';
  stockAgeDays?: number;
  pendingQueries?: number;
  loanRequirementLakhs?: number;
  eligibleWcLimitLakhs?: number;
  indicativeExposureLakhs?: number;
}

export interface VoiceStockItemPreview {
  category: StockCategory;
  name: string;
  amountLakhs: number;
}

export interface VoiceAssetLiabilityPreview {
  type: 'asset' | 'liability';
  name: string;
  valueLakhs: number;
}

export interface VoiceVaultPreview {
  summary: string;
  source: 'ai' | 'local';
  stockItems: VoiceStockItemPreview[];
  cashBridge: Partial<CashBridgeBuckets>;
  eligibleReceivablesLakhs?: number;
  unpaidCreditorsLakhs?: number;
  assetLiabilityItems: VoiceAssetLiabilityPreview[];
  loanRequirementLakhs?: number;
  notes: string[];
  /** Dual-mode Q&A: friendly 2–4 sentence answer in the user's language when they ask a question. */
  answer?: string;
  /** Optional target tab so the UI can render a 1-click "Go to [Tab] →" button. */
  recommendedTab?: VoiceRecommendedTab | null;
}

export function hasVoicePreviewUpdates(preview: VoiceVaultPreview): boolean {
  return (
    preview.stockItems.length > 0 ||
    Object.keys(preview.cashBridge).length > 0 ||
    preview.eligibleReceivablesLakhs !== undefined ||
    preview.unpaidCreditorsLakhs !== undefined ||
    preview.assetLiabilityItems.length > 0 ||
    preview.loanRequirementLakhs !== undefined
  );
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function toFiniteNumber(value: unknown): number {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  if (typeof value !== 'string') return 0;
  const cleaned = value.replace(/[₹,\s]/g, '');
  const parsed = Number.parseFloat(cleaned);
  return Number.isFinite(parsed) ? parsed : 0;
}

/** Parse an Indian/Hinglish amount phrase from a clause and return ₹ Lakhs (rounded to 2 decimals). */
export function extractAmountLakhs(clause: string): number | null {
  const withoutPercents = clause.replace(/\d+(?:\.\d+)?\s*%/g, ' ');
  const regex =
    /(?:₹|rs\.?|inr)?\s*(\d[\d,]*(?:\.\d+)?)\s*(crores?|cr\b|करोड़|lakhs?|lacs?|lac|lakh|लाखों|लाख|l\b|thousands?|hazaar|hazar|हज़ार|हजार|k\b)?/i;
  const match = withoutPercents.match(regex);
  if (!match) return null;
  const rawValue = Number.parseFloat(match[1].replace(/,/g, ''));
  if (!Number.isFinite(rawValue) || rawValue <= 0) return null;
  const unit = (match[2] ?? '').toLowerCase();
  let multiplier = 1;
  if (/crore|cr\b|करोड़/.test(unit)) multiplier = 10_000_000;
  else if (/lakh|lac|लाख|l\b/.test(unit)) multiplier = 100_000;
  else if (/thousand|hazaar|hazar|हज़ार|हजार|k\b/.test(unit)) multiplier = 1_000;
  return round2((rawValue * multiplier) / 100_000);
}

function splitClauses(transcript: string): string[] {
  return transcript
    .split(/[,;\n।|]+|\b(?:and|aur|plus)\b|और/gi)
    .map((part) => part.replace(/\s+/g, ' ').trim())
    .filter((part) => part.length > 0);
}

/**
 * Offline question-answering fallback: gives a helpful, locker-grounded answer in English/Hinglish
 * when the user asks about documents, loan limits, GST/bank gaps, collateral, insurance or auctions.
 */
export function buildLocalCopilotAnswer(
  transcript: string,
  context?: VoiceVaultContext,
): { answer: string; recommendedTab: VoiceRecommendedTab | null } | null {
  const text = transcript.trim();
  const lower = text.toLowerCase();
  const questionWord = /\b(kya|kaise|kaisa|kaisi|kaun|konsa|kitna|kitne|kitni|kahan|kab|kyun|kyu|batao|bata|help|how|what|which|who|where|when|why)\b|क्या|कैसे|कौन|कितना|कितने|कहाँ|कब|क्यों|बताओ/i;
  const modalQuestion = /\b(can i|should i|do i|does|is it|are there|please tell|list|show me)\b/i;
  const asksQuestion = /\?/.test(text) || questionWord.test(lower) || modalQuestion.test(lower);
  if (!asksQuestion) return null;

  const hinglish =
    /[\u0900-\u097F]/.test(text) ||
    /\b(kya|kaise|kaisa|kaisi|kaun|konsa|kitna|kitne|kitni|kahan|kab|kyun|kyu|batao|bata|chahiye|chaiye|mera|meri|mujhe|hai|hain|ke|ka|ki|liye|karu|karun|kare|sakte|sakta|sakti)\b/i.test(lower);
  const score = context?.readinessScore ?? 0;
  const entity = context?.entityType?.trim() || 'business';
  const missing = context?.missingDocs ?? [];
  const missingList = missing.join(', ');
  const stockNote = context?.stockStatus
    ? context.stockStatus === 'stale'
      ? hinglish
        ? 'stock statement stale hai — Stock & DP Builder se refresh karein'
        : 'your stock statement is stale and should be refreshed from Stock & DP Builder'
      : context.stockStatus === 'approaching'
        ? hinglish
          ? 'stock statement 90-day limit ke paas hai — jaldi refresh karein'
          : 'your stock statement is approaching the 90-day limit and should be refreshed soon'
        : hinglish
          ? 'stock statement fresh hai'
          : 'your stock statement is fresh'
    : '';
  const verificationBits = context
    ? [
        context.hasBankCsv ? 'Bank CSV ✓' : 'Bank CSV pending',
        context.hasCaUdin ? 'CA UDIN ✓' : 'CA UDIN pending',
        context.govVerifiedDocs > 0 ? `Gov-Verified ${context.govVerifiedDocs} ✓` : 'Gov Patta pending',
      ].join(' · ')
    : '';

  const intent = (pattern: RegExp): boolean => pattern.test(lower);
  const docsIntent = intent(/document|documents|docs|papers?|kagaz|dastavez|upload|missing|patta|title deed|itr|gst return|gstr|udyam|balance sheet|bank statement|certificate/i);
  const limitIntent = intent(/increase|badha|badhao|limit|eligible|exposure|loan|cc\b|od\b|cash credit|working capital|funding|sanction|nayak|how much/i);
  const cashIntent = intent(/cash|bridge|variance|mismatch|gap|reconcil|gst.*bank|bank.*gst|unlinked|upi/i);
  const stockIntent = intent(/stock|inventory|drawing power|\bdp\b|receivable|debtor|maal/i);
  const collateralIntent = intent(/collateral|patta|land|lease|property|offline|registry|bhulekh|cersai/i);
  const insuranceIntent = intent(/insurance|policy|hypothec|loss payee|underinsur|cover/i);
  const complianceIntent = intent(/compliance|filing|gstr|tax|due date|overdue|penalty/i);
  const auctionIntent = intent(/auction|bid|bank.*compete|reverse|term sheet/i);
  const passportIntent = intent(/passport|qr|verify|share/i);
  const caIntent = intent(/ca\b|udin|certif|query|message|contact desk/i);

  // 1. Documents question (most common)
  if (docsIntent && !cashIntent && !insuranceIntent && !auctionIntent) {
    const tab: VoiceRecommendedTab =
      collateralIntent && !intent(/itr|gst|balance|bank statement|udyam/i) ? 'offline_collateral' : 'documents';
    if (hinglish) {
      return {
        answer: missingList
          ? `Aapke ${entity} ke liye abhi ye core documents missing hain: ${missingList}. Inhe Document Locker mein upload karke SHA-256 verify karein aur pending checks (${verificationBits || 'verification status'}) complete karein. Aapki current readiness ${score}/100 hai.`
          : `Aapke ${entity} ke core documents complete hain — Document Locker mein sab verified rakhein. Verification status: ${verificationBits || 'all clear'}; current readiness ${score}/100 hai.`,
        recommendedTab: tab,
      };
    }
    return {
      answer: missingList
        ? `For your ${entity}, the core documents still missing are: ${missingList}. Upload and SHA-256 verify them in Document Locker, and complete the pending checks (${verificationBits || 'verification status'}). Your current readiness score is ${score}/100.`
        : `Your core document set is complete. Keep GST returns, ITR, bank statement CSV, CA UDIN and collateral records current in Document Locker. Verification status: ${verificationBits || 'all clear'}; readiness is ${score}/100.`,
      recommendedTab: tab,
    };
  }

  // 2. Limit / loan increase question
  if (limitIntent) {
    const actionBits: string[] = [];
    if (missing.length > 0) {
      actionBits.push(hinglish ? `missing documents (${missingList}) upload karein` : `upload the missing documents (${missingList})`);
    }
    if (!context?.hasBankCsv) actionBits.push(hinglish ? 'bank statement CSV upload karein' : 'upload the bank statement CSV');
    if (!context?.hasCaUdin) actionBits.push(hinglish ? 'CA UDIN / Cash Book attestation lein' : 'get CA UDIN and Cash Book attestation');
    if (stockNote) actionBits.push(stockNote);
    if (context?.hasGst && !context?.hasItr) actionBits.push(hinglish ? 'ITR JSON add karein' : 'add the ITR JSON');
    const actions =
      actionBits.length > 0
        ? actionBits.join('; ')
        : hinglish
          ? 'apne documents aur cashflow verified rakhein'
          : 'keep your documents and cashflow verified';
    const tab: VoiceRecommendedTab = missing.length > 0 ? 'documents' : !context?.hasBankCsv ? 'aa_reconciler' : 'credit_analyzer';
    if (hinglish) {
      return {
        answer: `Limit badhane ke liye pehle ye gaps clear karein: ${actions}. Aapki readiness ${score}/100 hai${typeof context?.eligibleWcLimitLakhs === 'number' ? ` aur indicative working-capital limit ₹${context.eligibleWcLimitLakhs} L dikh rahi hai` : ''}. Score aur verification improve hone par Nayak / drawing-power limit automatically lift hoti hai.`,
        recommendedTab: tab,
      };
    }
    return {
      answer: `To increase your eligible limit, close these gaps first: ${actions}. Your readiness score is ${score}/100${typeof context?.eligibleWcLimitLakhs === 'number' ? ` with an indicative working-capital limit of ₹${context.eligibleWcLimitLakhs} L` : ''}. Lifting readiness and verification raises the Nayak and drawing-power limit automatically.`,
      recommendedTab: tab,
    };
  }

  // 3. Cash bridge / GST-vs-bank question
  if (cashIntent) {
    return {
      answer: hinglish
        ? `GST aur bank statement ka gap Cash & Non-Bank Bridge mein explain hota hai — cash sales, credit sales/debtors, unlinked UPI/QR aur contra offsets add karein. ${missing.length > 0 ? `Pehle ${missingList} upload karna bhi zaroori hai.` : 'Bridge entries add karte hi residual variance kam hoga.'} Current readiness ${score}/100 hai.`
        : `Explain the GST-vs-bank gap in the Cash & Non-Bank Bridge by adding cash sales, credit sales/debtors, unlinked UPI/QR settlements and contra offsets. ${missing.length > 0 ? `Also upload the missing documents: ${missingList}.` : 'Adding those buckets reduces the residual variance immediately.'} Your readiness score is ${score}/100.`,
      recommendedTab: 'aa_reconciler',
    };
  }

  // 4. Stock / DP question
  if (stockIntent) {
    const stockSentence = stockNote ? `${stockNote.charAt(0).toUpperCase()}${stockNote.slice(1)}. ` : '';
    return {
      answer: hinglish
        ? `Stock & DP Builder mein inventory items, unpaid creditors aur 90-din se kam eligible receivables bharein — final Drawing Power wahi se banti hai. ${stockSentence}Current readiness ${score}/100 hai.`
        : `In Stock & DP Builder, add inventory items, unpaid creditors and eligible receivables under 90 days — the final Drawing Power is computed from those. ${stockSentence}Your readiness score is ${score}/100.`,
      recommendedTab: 'stock_dp',
    };
  }

  // 5. Collateral / Patta / registry question
  if (collateralIntent) {
    return {
      answer: hinglish
        ? `Offline Collateral mein Land Patta / Title Deed, Lease aur Trade License upload karein, location geo-tag karein aur Registry Verifier se Gov-Verified stamp lein. ${context && context.govVerifiedDocs > 0 ? `${context.govVerifiedDocs} record already Gov-Verified hain.` : 'Abhi koi record Gov-Verified nahi hai.'} Readiness ${score}/100 hai.`
        : `Upload the Land Patta / Title Deed, Lease and Trade License in Offline Collateral, geo-tag the location and get them stamped Gov-Verified by the Registry Verifier. ${context && context.govVerifiedDocs > 0 ? `${context.govVerifiedDocs} record(s) are already Gov-Verified.` : 'No records are Gov-Verified yet.'} Your readiness score is ${score}/100.`,
      recommendedTab: 'offline_collateral',
    };
  }

  // 6. Insurance question
  if (insuranceIntent) {
    return {
      answer: hinglish
        ? `Insurance Marketplace mein apni bank-mandated BSUS/BLUS policy activate ya upload karein aur Bank Hypothecation (Loss Payee) clause verify karein. ${missing.length > 0 ? `Pending documents: ${missingList}. ` : ''}Readiness ${score}/100 hai.`
        : `Activate or upload your bank-mandated BSUS/BLUS policy in the Insurance Marketplace and confirm the Bank Hypothecation (Loss Payee) clause. ${missing.length > 0 ? `Pending documents: ${missingList}. ` : ''}Your readiness score is ${score}/100.`,
      recommendedTab: 'insurance',
    };
  }

  // 7. Compliance / tax question
  if (complianceIntent) {
    return {
      answer: hinglish
        ? `Compliance Copilot mein pending GST / tax filings dekhein aur due date se pehle challan pay karein. ${context?.pendingQueries ? `${context.pendingQueries} open CA/Bank query bhi resolve karein. ` : ''}Readiness ${score}/100 hai.`
        : `Track pending GST/tax filings in Compliance Copilot and pay challans before the due date. ${context?.pendingQueries ? `Also resolve ${context.pendingQueries} open CA/Bank query(ies). ` : ''}Your readiness score is ${score}/100.`,
      recommendedTab: 'compliance',
    };
  }

  // 8. Auction question
  if (auctionIntent) {
    return {
      answer: hinglish
        ? `Reverse Loan Auction mein anonymized credit teaser publish karein — banks blind term sheets denge aur aap lowest all-in bid accept kar sakte hain. Accept karte hi winning bank ke liye 30-day vault consent ban jata hai. Readiness ${score}/100 hai.`
        : `Publish an anonymized credit teaser in Reverse Loan Auction — banks submit blind term sheets and you can accept the lowest all-in bid. Accepting a bid grants the winning bank a 30-day consent to your vault. Your readiness score is ${score}/100.`,
      recommendedTab: 'loan_auction',
    };
  }

  // 9. Passport / verify question
  if (passportIntent) {
    return {
      answer: hinglish
        ? `Credit Passport QR se 30-day zero-trust passport banayein aur WhatsApp par readiness score + verification badges share karein. Bank /verify?code=... par bina login verify kar sakta hai. Readiness ${score}/100 hai.`
        : `Generate a 30-day zero-trust passport in Credit Passport QR and share your readiness score + verification badges on WhatsApp. Banks can verify it at /verify?code=... without logging in. Your readiness score is ${score}/100.`,
      recommendedTab: 'credit_passport',
    };
  }

  // 10. CA / UDIN / messages
  if (caIntent) {
    return {
      answer: hinglish
        ? `CA UDIN aur queries ke liye Contact Desk se apne assigned CA ko message karein; certification hone par UDIN aur SHA-256 stamp vault mein aa jata hai. ${missingList ? `Missing documents: ${missingList}. ` : ''}Readiness ${score}/100 hai.`
        : `Use Contact Desk to message your assigned CA for UDIN certification or queries; once certified, the UDIN and SHA-256 stamp appear in your vault. ${missingList ? `Missing documents: ${missingList}. ` : ''}Your readiness score is ${score}/100.`,
      recommendedTab: 'contact_desk',
    };
  }

  // 11. Generic question fallback
  const generic =
    missing.length > 0
      ? hinglish
        ? `Aapke ${entity} ki current readiness ${score}/100 hai. Sabse pehle ye missing documents upload karein: ${missingList}. Iske baad pending verification checks (${verificationBits || 'verification status'}) complete karein aur limit / loan options unlock honge.`
        : `Your ${entity} currently has a readiness score of ${score}/100. Start by uploading the missing documents: ${missingList}. Then complete the pending verification checks (${verificationBits || 'verification status'}) to unlock a higher eligible limit.`
      : hinglish
        ? `Aapke ${entity} ki readiness ${score}/100 hai aur core documents complete hain. Verification status: ${verificationBits || 'all clear'}; ab aap Reverse Loan Auction ya Credit Passport use kar sakte hain.`
        : `Your ${entity} has a readiness score of ${score}/100 and the core document set is complete. Verification status: ${verificationBits || 'all clear'} — you can now use Reverse Loan Auction or share your Credit Passport.`;
  return { answer: generic, recommendedTab: missing.length > 0 ? 'documents' : 'credit_analyzer' };
}

/** Smart deterministic Hindi / Hinglish / English regex parser used when /api/analyze is unavailable. */
export function parseVoiceVaultLocal(transcript: string, context?: VoiceVaultContext): VoiceVaultPreview {
  const preview: VoiceVaultPreview = {
    summary: '',
    source: 'local',
    stockItems: [],
    cashBridge: {},
    assetLiabilityItems: [],
    notes: [],
  };
  const clauses = splitClauses(transcript);

  const stockPattern = /\b(stock|inventory|maal|raw\s*material|raw-material|work[\s-]*in[\s-]*progress|wip|finished\s*goods|fg|goods)\b|स्टॉक|माल|कच्चा\s*माल|कच्चे\s*माल|तैयार\s*माल|इन्वेंटरी/i;
  const wipPattern = /\b(work[\s-]*in[\s-]*progress|wip)\b|प्रगति/i;
  const finishedPattern = /\b(finished\s*goods|fg|finished)\b|तैयार\s*माल/i;
  const debtorPattern = /\b(debtor|debtors|receivable|receivables|udhaar|udhar|udhaari|udhari|outstanding|dues)\b|उधार|बकाया|पावना/i;
  const creditSalesPattern = /\b(credit\s*sales?|udhaar\s*sales?|udhar\s*sales?|credit\s*revenue)\b|उधार\s*बिक्री/i;
  const cashBookPattern = /\b(cash\s*book|cashbook|cash\s*sales?|counter\s*cash|cash\s*received|cash\s*collection)\b|कैश\s*बुक|नकद\s*बिक्री|नगद\s*बिक्री|कैश\s*सेल/i;
  const unlinkedPattern = /\b(unlinked|upi|qr|gateway|payment\s*gateway|settlement|settlements|net\s*banking\s*collection)\b|अनलिंक्ड|यूपीआई/i;
  const contraPattern = /\b(contra|offset|offsets|party\s*offset|set[\s-]*off|adjustment)\b|कोंट्रा/i;
  const creditorPattern = /\b(creditor|creditors|payable|payables|unpaid\s*sundry|supplier\s*dues|vendor\s*dues)\b|लेनदार|देय/i;
  const loanNeedPattern = /\b(loan|cc|od|cash\s*credit|working\s*capital|funding|finance|credit\s*facility)\b|लोन|कर्ज|ऋण/i;
  const needWordPattern = /\b(chahiye|chaiye|chahiya|required|require|need|needed|want|apply|applying|raise|arrange|sanction)\b|चाहिए|चाहिये/i;
  const assetPattern = /\b(asset|assets|machinery|machine|plant|property|land|building|vehicle|equipment|furniture|fixed\s*deposit|fd)\b|संपत्ति|मशीन|जमीन|मकान|वाहन|फर्निचर/i;
  const liabilityPattern = /\b(liability|liabilities|existing\s*loan|loan\s*from|borrowing|borrowings|unsecured\s*loan|debt)\b|देनदारी|ऋण/i;

  for (const clause of clauses) {
    const amountLakhs = extractAmountLakhs(clause);
    if (amountLakhs === null || amountLakhs <= 0) continue;
    let matched = false;

    if (stockPattern.test(clause) && !debtorPattern.test(clause) && !cashBookPattern.test(clause)) {
      const category: StockCategory = wipPattern.test(clause)
        ? 'Work-in-Progress'
        : finishedPattern.test(clause)
          ? 'Finished Goods'
          : 'Raw Material';
      preview.stockItems.push({
        category,
        name: `${category} — voice entry`,
        amountLakhs,
      });
      matched = true;
    }

    if (debtorPattern.test(clause)) {
      preview.eligibleReceivablesLakhs = round2((preview.eligibleReceivablesLakhs ?? 0) + amountLakhs);
      matched = true;
    }

    if (creditSalesPattern.test(clause)) {
      preview.cashBridge.creditSales = round2((preview.cashBridge.creditSales ?? 0) + amountLakhs);
      matched = true;
    }
    if (cashBookPattern.test(clause)) {
      preview.cashBridge.cashBookSales = round2((preview.cashBridge.cashBookSales ?? 0) + amountLakhs);
      matched = true;
    }
    if (unlinkedPattern.test(clause)) {
      preview.cashBridge.unlinkedBank = round2((preview.cashBridge.unlinkedBank ?? 0) + amountLakhs);
      matched = true;
    }
    if (contraPattern.test(clause)) {
      preview.cashBridge.contraOffsets = round2((preview.cashBridge.contraOffsets ?? 0) + amountLakhs);
      matched = true;
    }

    if (creditorPattern.test(clause)) {
      preview.unpaidCreditorsLakhs = round2((preview.unpaidCreditorsLakhs ?? 0) + amountLakhs);
      matched = true;
    }

    if (loanNeedPattern.test(clause) && needWordPattern.test(clause)) {
      preview.loanRequirementLakhs = round2((preview.loanRequirementLakhs ?? 0) + amountLakhs);
      matched = true;
    } else if (liabilityPattern.test(clause)) {
      preview.assetLiabilityItems.push({
        type: 'liability',
        name: 'Liability — voice entry',
        valueLakhs: amountLakhs,
      });
      matched = true;
    } else if (assetPattern.test(clause)) {
      preview.assetLiabilityItems.push({
        type: 'asset',
        name: 'Asset — voice entry',
        valueLakhs: amountLakhs,
      });
      matched = true;
    }

    if (!matched) {
      // Unclassified amount — keep an advisory note instead of guessing.
      preview.notes.push(`Could not classify "${clause.slice(0, 80)}" — edit or ignore this item in the preview.`);
    }
  }

  const parts: string[] = [];
  if (preview.stockItems.length > 0) {
    const total = round2(preview.stockItems.reduce((sum, item) => sum + item.amountLakhs, 0));
    parts.push(`${preview.stockItems.length} stock item(s) worth ₹${total} L`);
  }
  if (Object.keys(preview.cashBridge).length > 0) parts.push('cash bridge buckets');
  if (preview.eligibleReceivablesLakhs !== undefined) parts.push(`debtors ₹${preview.eligibleReceivablesLakhs} L`);
  if (preview.unpaidCreditorsLakhs !== undefined) parts.push(`creditors ₹${preview.unpaidCreditorsLakhs} L`);
  if (preview.assetLiabilityItems.length > 0) parts.push(`${preview.assetLiabilityItems.length} A&L item(s)`);
  if (preview.loanRequirementLakhs !== undefined) parts.push(`loan requirement ₹${preview.loanRequirementLakhs} L`);

  const localCopilot = buildLocalCopilotAnswer(transcript, context);
  if (localCopilot) {
    preview.answer = localCopilot.answer;
    preview.recommendedTab = localCopilot.recommendedTab;
  }

  preview.summary =
    parts.length > 0
      ? `Detected ${parts.join(' · ')} from your voice / text update.`
      : localCopilot
        ? 'Answered your question from the live locker snapshot.'
        : 'No structured vault updates could be detected. Ask a question (documents, loan limit, GST gap) or mention stock, debtors, cash sales, UPI, assets or a loan requirement with an amount.';
  if (hasVoicePreviewUpdates(preview)) {
    preview.notes.push('Parsed locally with the Hinglish regex engine — review every number before applying.');
  } else if (localCopilot) {
    preview.notes.push('Answered locally from your live locker snapshot — connect /api/analyze for full Fireworks Nexus answers.');
  } else {
    preview.notes.push('Example: "Aaj 6 lakh raw material stock aaya, 1.5 lakh udhaar debtors hai, 45 hazaar cash book sales hai, aur 25 lakh CC loan chahiye."');
  }
  return preview;
}

function describeVoiceContext(context?: VoiceVaultContext): string {
  if (!context) return '- Live locker snapshot not provided; answer generically without inventing numbers.';
  const missing = context.missingDocs.length > 0 ? context.missingDocs.join(', ') : 'none — core document set complete';
  const lines = [
    `- Entity type: ${context.entityType || 'SME'}`,
    `- Credit readiness score: ${context.readinessScore}/100`,
    `- Missing core documents: ${missing}`,
    `- Verified core documents: ${context.verifiedDocsCount}/${context.coreDocsCount}`,
    `- Verification status: ITR ${context.hasItr ? 'verified ✓' : 'missing'}; GST ${context.hasGst ? 'verified ✓' : 'missing'}; Bank statement CSV ${context.hasBankCsv ? 'uploaded ✓' : 'pending'}; CA UDIN ${context.hasCaUdin ? 'issued ✓' : 'pending'}; Gov-verified collateral documents: ${context.govVerifiedDocs}`,
  ];
  if (context.stockStatus) {
    lines.push(
      `- Stock & DP statement: ${context.stockStatus}${typeof context.stockAgeDays === 'number' ? ` (${context.stockAgeDays} days old; 90-day RBI IRACP limit)` : ''}`,
    );
  }
  if (typeof context.eligibleWcLimitLakhs === 'number') {
    lines.push(`- Indicative eligible working-capital limit: ₹${round2(context.eligibleWcLimitLakhs)} L`);
  }
  if (typeof context.indicativeExposureLakhs === 'number') {
    lines.push(`- Indicative total credit exposure: ₹${round2(context.indicativeExposureLakhs)} L`);
  }
  if (typeof context.loanRequirementLakhs === 'number' && context.loanRequirementLakhs > 0) {
    lines.push(`- Loan requirement captured from earlier voice note: ₹${round2(context.loanRequirementLakhs)} L`);
  }
  if (typeof context.pendingQueries === 'number' && context.pendingQueries > 0) {
    lines.push(`- Open CA / Bank queries awaiting reply: ${context.pendingQueries}`);
  }
  return lines.join('\n');
}

export function buildVoiceExtractionMessages(transcript: string, context?: VoiceVaultContext): FireworksMessage[] {
  const system = `You are the Speak-to-Vault dual-mode AI Loan Copilot inside SME Credit Locker for Indian MSMEs. The user may ASK A QUESTION (about documents, loan limits, GST/bank gaps, stock/DP, collateral, insurance, compliance, auctions, passport), GIVE A BUSINESS UPDATE with amounts, or BOTH in one voice note. Convert the user's Hindi / Hinglish / English input into STRICT JSON only (no markdown, no prose).

Return exactly this JSON shape:
{
  "answer": string | null,
  "recommended_tab": "documents" | "offline_collateral" | "aa_reconciler" | "loan_auction" | "stock_dp" | "credit_analyzer" | "insurance" | "compliance" | "credit_passport" | "forensic_xray" | "npa_shield" | "consents" | "contact_desk" | "audit_chain" | null,
  "updates": {
    "summary": string,
    "stockItems": [{ "category": "Raw Material" | "Work-in-Progress" | "Finished Goods", "name": string, "amountLakhs": number }],
    "cashBridge": { "cashBookSales"?: number, "creditSales"?: number, "unlinkedBank"?: number, "contraOffsets"?: number },
    "eligibleReceivablesLakhs"?: number,
    "unpaidCreditorsLakhs"?: number,
    "assetLiabilityItems": [{ "type": "asset" | "liability", "name": string, "valueLakhs": number }],
    "loanRequirementLakhs"?: number,
    "notes": string[]
  }
}

DUAL-MODE RULES:
- QUESTION mode: whenever the user asks a question (e.g. "which documents do I need to upload for a bank loan?", "how do I increase my limit?", "GST aur bank ka gap kaise explain karu?", "kitna loan mil sakta hai?"), set "answer" to a clear, friendly 2–4 sentence answer in the SAME language the user spoke (English, Hindi, or Hinglish). Use the LIVE LOCKER SNAPSHOT below and specifically name this business's missing documents and concrete next actions. Set "recommended_tab" to the best target tab key (or null) so the UI can show a "Go to [Tab] →" button. For question-only turns, leave "updates" empty (summary "", empty arrays/objects).
- UPDATE mode: whenever amounts are mentioned (stock, raw material/WIP/finished goods, debtors/udhaar, cash book sales, UPI/gateway, contra offsets, creditors, assets, liabilities, loan requirement), populate "updates" using the existing numeric extraction fields. Set "answer" to a short friendly confirmation (same language) or null. Set "recommended_tab" if an obvious next tab applies.
- BOTH modes: if the user asks a question AND mentions amounts, return BOTH "answer" and populated "updates" in the same JSON.
- Never put numeric vault updates outside "updates".

NUMERIC EXTRACTION RULES (all monetary values in "updates" are in ₹ Lakhs; 1 lakh = 100,000 rupees; 1 hazaar/thousand = 1,000 rupees; 1 crore = 100 lakhs):
- "udhaar / debtors / receivables" -> updates.eligibleReceivablesLakhs (and updates.cashBridge.creditSales if described as credit sales).
- "cash book / cash sales / counter cash" -> updates.cashBridge.cashBookSales.
- "UPI / QR / gateway / unlinked settlement" -> updates.cashBridge.unlinkedBank.
- "contra / party offset / set-off" -> updates.cashBridge.contraOffsets.
- Stock / raw material / WIP / finished goods -> updates.stockItems with the rupee amount converted to amountLakhs.
- Existing assets (machinery, land, vehicle, FD) or liabilities/borrowings -> updates.assetLiabilityItems.
- A requested / needed loan / CC / OD / working capital facility ("chahiye", "need", "required") -> updates.loanRequirementLakhs (NOT a liability).
- Only include fields explicitly mentioned; omit unmentioned optional fields and use empty arrays/objects when none.
- Never invent numbers, documents, approvals or figures not present in the transcript or snapshot.

RECOMMENDED TAB KEYS: documents (Document Locker / missing docs / ITR / GST / Udyam), offline_collateral (Patta / land / lease / registry), aa_reconciler (GST vs bank gap / cash bridge / bank statement CSV), loan_auction (reverse auction / bids), stock_dp (stock / drawing power / debtors), credit_analyzer (CMA / limit / readiness / matched offers), insurance (policy / hypothecation), compliance (GST/tax filings), credit_passport (QR / verify / share), forensic_xray, npa_shield, consents, contact_desk (CA UDIN / queries / messages), audit_chain.`;

  const snapshot = describeVoiceContext(context);
  return [
    { role: 'system', content: system },
    {
      role: 'user',
      content: `LIVE LOCKER SNAPSHOT:\n${snapshot}\n\nUSER TRANSCRIPT (${/[\u0900-\u097F]/.test(transcript) ? 'Hindi/Hinglish' : 'English or Hinglish'}):\n"""${transcript.trim()}"""\n\nReturn JSON only.`,
    },
  ];
}

/**
 * Merge the new nested `updates` object (or an `updates` array) with legacy flat fields so
 * both old and new Fireworks Nexus response shapes parse identically.
 */
function collectUpdateFields(obj: Record<string, unknown>): Record<string, unknown> {
  const sources: Record<string, unknown>[] = [];
  const rawUpdates = obj.updates;
  const nested = asRecord(rawUpdates);
  if (nested) sources.push(nested);
  if (Array.isArray(rawUpdates)) {
    rawUpdates.forEach((item) => {
      const rec = asRecord(item);
      if (rec) sources.push(rec);
    });
  }
  sources.push(obj);

  const merged: Record<string, unknown> = {};
  const arrayKeys = new Set(['stockItems', 'stock_items', 'assetLiabilityItems', 'asset_liability_items', 'notes']);
  const bridgeKeys = new Set(['cashBridge', 'cash_bridge']);
  const metaKeys = new Set(['updates', 'answer', 'recommended_tab', 'recommendedTab', 'tab']);
  for (const source of sources) {
    for (const [key, value] of Object.entries(source)) {
      if (metaKeys.has(key)) continue;
      if (arrayKeys.has(key)) {
        if (!Array.isArray(value)) continue;
        const existing = Array.isArray(merged[key]) ? (merged[key] as unknown[]) : [];
        merged[key] = [...existing, ...value];
      } else if (bridgeKeys.has(key)) {
        const rec = asRecord(value);
        if (!rec) continue;
        const existing = asRecord(merged[key]) ?? {};
        merged[key] = { ...existing, ...rec };
      } else if (merged[key] === undefined) {
        merged[key] = value;
      }
    }
  }
  return merged;
}

/** Parse the AI JSON response into a safe VoiceVaultPreview. Throws when the response is not valid JSON. */
export function parseAiVoicePreview(content: string, transcript: string, context?: VoiceVaultContext): VoiceVaultPreview {
  const cleaned = content
    .trim()
    .replace(/^```(?:json)?/i, '')
    .replace(/```$/i, '')
    .trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('AI response did not contain a JSON object.');
  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned.slice(start, end + 1));
  } catch {
    throw new Error('AI response was not valid JSON.');
  }
  const obj = asRecord(parsed);
  if (!obj) throw new Error('AI response JSON was not an object.');

  const answerRaw = typeof obj.answer === 'string' ? obj.answer.trim() : '';
  const answer = answerRaw.length > 0 ? answerRaw : undefined;
  const recommendedTab = normalizeRecommendedTab(obj.recommended_tab ?? obj.recommendedTab ?? obj.tab);
  const fields = collectUpdateFields(obj);

  const preview: VoiceVaultPreview = {
    summary:
      typeof fields.summary === 'string' && fields.summary.trim()
        ? fields.summary.trim()
        : answer
          ? 'Answered your question from the live locker snapshot.'
          : 'AI extracted vault updates from your voice note.',
    source: 'ai',
    stockItems: [],
    cashBridge: {},
    assetLiabilityItems: [],
    notes: [],
  };

  const rawStock = Array.isArray(fields.stockItems)
    ? fields.stockItems
    : Array.isArray(fields.stock_items)
      ? fields.stock_items
      : [];
  for (const item of rawStock) {
    const rec = asRecord(item);
    if (!rec) continue;
    const rawCategory = String(rec.category ?? rec.type ?? 'Raw Material').toLowerCase();
    const category: StockCategory = /work|wip/.test(rawCategory)
      ? 'Work-in-Progress'
      : /finished|\bfg\b/.test(rawCategory)
        ? 'Finished Goods'
        : 'Raw Material';
    const amountLakhs = toFiniteNumber(rec.amountLakhs ?? rec.amount_lakhs ?? rec.valueLakhs);
    if (amountLakhs > 0) {
      preview.stockItems.push({
        category,
        name: typeof rec.name === 'string' && rec.name.trim() ? rec.name.trim() : `${category} — voice entry`,
        amountLakhs: round2(amountLakhs),
      });
    }
  }

  const rawBridge = asRecord(fields.cashBridge ?? fields.cash_bridge);
  if (rawBridge) {
    const map: Array<[keyof CashBridgeBuckets, string[]]> = [
      ['cashBookSales', ['cashBookSales', 'cash_book_sales']],
      ['creditSales', ['creditSales', 'credit_sales']],
      ['unlinkedBank', ['unlinkedBank', 'unlinked_bank']],
      ['contraOffsets', ['contraOffsets', 'contra_offsets']],
    ];
    for (const [key, aliases] of map) {
      for (const alias of aliases) {
        const value = toFiniteNumber(rawBridge[alias]);
        if (value > 0) {
          preview.cashBridge[key] = round2(value);
          break;
        }
      }
    }
  }

  const receivables = toFiniteNumber(fields.eligibleReceivablesLakhs ?? fields.eligible_receivables_lakhs ?? fields.debtorsLakhs);
  if (receivables > 0) preview.eligibleReceivablesLakhs = round2(receivables);
  const creditors = toFiniteNumber(fields.unpaidCreditorsLakhs ?? fields.unpaid_creditors_lakhs ?? fields.payablesLakhs);
  if (creditors > 0) preview.unpaidCreditorsLakhs = round2(creditors);

  const rawAssets = Array.isArray(fields.assetLiabilityItems)
    ? fields.assetLiabilityItems
    : Array.isArray(fields.asset_liability_items)
      ? fields.asset_liability_items
      : [];
  for (const item of rawAssets) {
    const rec = asRecord(item);
    if (!rec) continue;
    const type = String(rec.type ?? 'asset').toLowerCase() === 'liability' ? 'liability' : 'asset';
    const valueLakhs = toFiniteNumber(rec.valueLakhs ?? rec.value_lakhs ?? rec.value ?? rec.amountLakhs);
    if (valueLakhs > 0) {
      preview.assetLiabilityItems.push({
        type,
        name: typeof rec.name === 'string' && rec.name.trim() ? rec.name.trim() : `${type === 'asset' ? 'Asset' : 'Liability'} — voice entry`,
        valueLakhs: round2(valueLakhs),
      });
    }
  }

  const loanReq = toFiniteNumber(fields.loanRequirementLakhs ?? fields.loan_requirement_lakhs ?? fields.loanLakhs);
  if (loanReq > 0) preview.loanRequirementLakhs = round2(loanReq);

  if (Array.isArray(fields.notes)) {
    preview.notes = fields.notes.filter((note): note is string => typeof note === 'string' && note.trim().length > 0);
  }

  if (answer) preview.answer = answer;
  if (recommendedTab) preview.recommendedTab = recommendedTab;

  if (!hasVoicePreviewUpdates(preview) && !preview.answer) {
    // AI returned neither an answer nor updates — fall back to the deterministic dual-mode parser.
    const local = parseVoiceVaultLocal(transcript, context);
    local.notes.unshift('AI response had no structured updates or answer — used the local Hinglish fallback instead.');
    return local;
  }
  if (!hasVoicePreviewUpdates(preview) && preview.answer) {
    preview.summary = 'Answered your question from the live locker snapshot.';
  }
  return preview;
}
