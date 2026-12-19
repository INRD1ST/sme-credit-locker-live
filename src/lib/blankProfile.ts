import { CA_EMAIL, CA_PHONE } from '../data/catalog';
import type { Financials, Profile, ProfileId } from '../types';
import { buildDefaultStatutoryChecklist } from './ca';
import { createDefaultCashBridgeState } from './cashBridge';
import { defaultCersaiState } from './registry';

export interface BlankBusinessInput {
  id: ProfileId;
  name: string;
  gstin: string;
  pan: string;
  entityType: string;
  pincode: string;
  city: string;
  state: string;
  addressLine: string;
  ifsc: string;
  bankName: string;
  branch: string;
  now: Date;
  /** Optional Udyam Registration Number captured during business setup. */
  udyam?: string;
  /** Optional Company Identification Number (CIN) captured during business setup. */
  cin?: string;
}

export function blankFinancials(): Financials {
  return {
    monthlyBankCredits: Array.from({ length: 12 }, () => 0),
    monthlyGstr3b: Array.from({ length: 12 }, () => 0),
    monthlyGstr1: Array.from({ length: 12 }, () => 0),
    monthlyBsRevenue: Array.from({ length: 12 }, () => 0),
    mab: 0,
    operatingExpenses: 0,
    existingMonthlyEmi: 0,
    proposedMonthlyEmi: 0,
    currentAssets: 0,
    currentLiabilities: 0,
    totalDebt: 0,
    netWorth: 0,
    debtorDays: 0,
    creditorDays: 0,
    chequeBounces: 0,
    emiDelays: 0,
    gstRatePct: 18,
    itcRatioPct: 0,
  };
}

export function buildBlankBusinessProfile(input: BlankBusinessInput): Profile {
  const nowIso = input.now.toISOString();
  const trimmedName = input.name.trim();
  const shortName = trimmedName.length > 26 ? `${trimmedName.slice(0, 24).trim()}…` : trimmedName;
  const branchLabel = input.branch && input.branch !== '—' ? input.branch : 'Primary branch';
  const addressLine =
    input.addressLine.trim() ||
    `${branchLabel}, ${input.city || 'India'}${input.state ? `, ${input.state}` : ''}`;

  return {
    id: input.id,
    name: shortName,
    shortName,
    legalName: trimmedName,
    entityType: input.entityType,
    gstin: input.gstin,
    pan: input.pan,
    udyam: input.udyam?.trim() || 'Not linked yet',
    cin: input.cin?.trim() || undefined,
    city: input.city || '—',
    state: input.state || '—',
    addressLine,
    pincode: input.pincode,
    segment: `${input.entityType} · New business — complete your vault`,
    tagline: `${input.entityType} — New Credit Locker`,
    badgeLabel: 'New Credit Locker',
    financials: blankFinancials(),
    docs: [],
    bankAccounts: [
      {
        id: `acct_${input.id}_primary`,
        bankName: input.bankName || 'Bank',
        accountType: 'Current Account',
        maskedNumber: '•••• New',
        ifsc: input.ifsc,
        status: 'linked',
        linkedAt: nowIso,
        primary: true,
      },
    ],
    consents: [],
    auditLog: [],
    filings: [],
    missingInvoices: [],
    ca: {
      name: 'CA Rohan Deshmukh',
      firm: 'Deshmukh & Associates',
      email: CA_EMAIL,
      phone: CA_PHONE,
    },
    assetLiability: [],
    stockStatement: {
      items: [],
      unpaidCreditors: 0,
      bankMarginPct: 25,
      eligibleReceivables: 0,
      receivableMarginPct: 40,
      statementDate: nowIso,
      lastStructuredBy: 'manual',
      lastStructuredAt: nowIso,
    },
    insurance: {
      requirement: {
        coverType: 'BSUS',
        hypothecationBankName: input.bankName || 'Bank',
        addons: [],
        loanFacility: `Banking partner: ${input.bankName || 'Bank'} (${branchLabel})`,
        updatedAt: nowIso,
        updatedBy: 'SME Owner · pending bank mandate',
      },
    },
    contactActivity: [],
    cashBridge: createDefaultCashBridgeState(),
    caBankCertificates: [],
    clarifications: [],
    statutoryChecklist: buildDefaultStatutoryChecklist(input.entityType),
    breDecisions: [],
    cersai: defaultCersaiState(),
    isDemo: false,
    createdAt: nowIso,
  };
}
