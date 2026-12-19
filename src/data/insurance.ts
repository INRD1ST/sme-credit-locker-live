import type { InsuranceAddon, InsuranceCoverType, InsurancePlan, InsurerCategory } from '../types';

export type { InsurancePlan };

export const INSURANCE_ADDONS: InsuranceAddon[] = ['Burglary', 'Machinery Breakdown'];

export const COVER_TYPE_LABELS: Record<InsuranceCoverType, string> = {
  BSUS: 'Bharat Sookshma Udyam Suraksha (BSUS)',
  BLUS: 'Bharat Laghu Udyam Suraksha (BLUS)',
};

export const COVER_TYPE_SHORT: Record<InsuranceCoverType, string> = {
  BSUS: 'BSUS',
  BLUS: 'BLUS',
};

export const COVER_TYPE_DESCRIPTION: Record<InsuranceCoverType, string> = {
  BSUS: 'Bharat Sookshma Udyam Suraksha — standard MSME property cover for insurable assets up to ₹5 Cr. Minor underinsurance up to 15% is waived under BSUS.',
  BLUS: 'Bharat Laghu Udyam Suraksha — standard MSME property cover for insurable assets between ₹5 Cr and ₹50 Cr. No 15% minor-underinsurance waiver.',
};

export const INSURER_CATEGORY_LABELS: Record<InsurerCategory, string> = {
  bank_recommended: 'Bank-Recommended',
  psu: 'Government (PSU) Insurers',
  private: 'Private Insurers',
};

/**
 * Sandbox insurer marketplace catalogue. Visibility for the SME is controlled by
 * AppState.publishedInsurancePlans — simulating plans published on sme.bom.ae.
 */
export const INSURANCE_PLANS: InsurancePlan[] = [
  // ---------------- BSUS (insurable assets up to ₹5 Cr) ----------------
  {
    id: 'hdfc-ergo-bank-bsus',
    insurerName: 'HDFC ERGO',
    insurerShort: 'HERGO',
    insurerCategory: 'bank_recommended',
    planName: 'HDFC Bank Recommended — MSME Suraksha',
    coverType: 'BSUS',
    minSumInsuredLakhs: 10,
    maxSumInsuredLakhs: 500,
    standardSumInsuredLakhs: 100,
    annualPremiumRupees: 14990,
    addons: ['Burglary', 'Machinery Breakdown'],
    highlights: ['Fire & Allied Perils', 'Earthquake & STFI', 'Free bank clause endorsement', 'Claim support within 48 hours'],
    bankPartner: 'HDFC Bank',
    publishedByDefault: true,
  },
  {
    id: 'sbi-general-bank-bsus',
    insurerName: 'SBI General',
    insurerShort: 'SBIG',
    insurerCategory: 'bank_recommended',
    planName: 'SBI MSME Suraksha Plus',
    coverType: 'BSUS',
    minSumInsuredLakhs: 10,
    maxSumInsuredLakhs: 500,
    standardSumInsuredLakhs: 100,
    annualPremiumRupees: 13990,
    addons: ['Burglary'],
    highlights: ['Fire & Allied Perils', 'Earthquake cover', 'Bank Loss Payee clause included', 'Digital policy issuance'],
    bankPartner: 'SBI',
    publishedByDefault: true,
  },
  {
    id: 'icici-lombard-bank-bsus',
    insurerName: 'ICICI Lombard',
    insurerShort: 'ICICIL',
    insurerCategory: 'bank_recommended',
    planName: 'ICICI Bank Udyam Raksha',
    coverType: 'BSUS',
    minSumInsuredLakhs: 10,
    maxSumInsuredLakhs: 500,
    standardSumInsuredLakhs: 100,
    annualPremiumRupees: 15490,
    addons: ['Burglary', 'Machinery Breakdown'],
    highlights: ['Fire & Allied Perils', 'Burglary + Machinery Breakdown add-ons', 'Instant hypothecation endorsement', '24×7 claim helpline'],
    bankPartner: 'ICICI Bank',
    publishedByDefault: true,
  },
  {
    id: 'new-india-bsus',
    insurerName: 'New India Assurance',
    insurerShort: 'NIA',
    insurerCategory: 'psu',
    planName: 'New India Udyam Suraksha',
    coverType: 'BSUS',
    minSumInsuredLakhs: 10,
    maxSumInsuredLakhs: 500,
    standardSumInsuredLakhs: 100,
    annualPremiumRupees: 12490,
    addons: ['Burglary', 'Machinery Breakdown'],
    highlights: ['PSU insurer', 'Fire & Allied Perils', 'Earthquake & STFI', 'Wide branch network'],
    publishedByDefault: true,
  },
  {
    id: 'national-bsus',
    insurerName: 'National Insurance',
    insurerShort: 'NIC',
    insurerCategory: 'psu',
    planName: 'National Udyam Raksha',
    coverType: 'BSUS',
    minSumInsuredLakhs: 10,
    maxSumInsuredLakhs: 500,
    standardSumInsuredLakhs: 100,
    annualPremiumRupees: 11990,
    addons: ['Burglary'],
    highlights: ['PSU insurer', 'Fire & Allied Perils', 'Bank clause endorsement', 'Competitive premium'],
    publishedByDefault: true,
  },
  {
    id: 'oriental-bsus',
    insurerName: 'Oriental Insurance',
    insurerShort: 'OIC',
    insurerCategory: 'psu',
    planName: 'Oriental MSME Suraksha',
    coverType: 'BSUS',
    minSumInsuredLakhs: 10,
    maxSumInsuredLakhs: 500,
    standardSumInsuredLakhs: 100,
    annualPremiumRupees: 11750,
    addons: ['Burglary', 'Machinery Breakdown'],
    highlights: ['PSU insurer', 'Fire & Allied Perils', 'Machinery Breakdown add-on', 'MSME-dedicated desk'],
    publishedByDefault: true,
  },
  {
    id: 'sbi-general-bsus',
    insurerName: 'SBI General',
    insurerShort: 'SBIG',
    insurerCategory: 'private',
    planName: 'SBI General Udyam Suraksha',
    coverType: 'BSUS',
    minSumInsuredLakhs: 10,
    maxSumInsuredLakhs: 500,
    standardSumInsuredLakhs: 100,
    annualPremiumRupees: 13490,
    addons: ['Burglary'],
    highlights: ['Private insurer', 'Fire & Allied Perils', 'Earthquake cover', 'Quick digital endorsement'],
    publishedByDefault: true,
  },
  {
    id: 'hdfc-ergo-bsus',
    insurerName: 'HDFC ERGO',
    insurerShort: 'HERGO',
    insurerCategory: 'private',
    planName: 'HDFC ERGO Udyam Suraksha',
    coverType: 'BSUS',
    minSumInsuredLakhs: 10,
    maxSumInsuredLakhs: 500,
    standardSumInsuredLakhs: 100,
    annualPremiumRupees: 14290,
    addons: ['Burglary', 'Machinery Breakdown'],
    highlights: ['Private insurer', 'Fire & Allied Perils', 'Self-inspection options', 'Cashless claim support'],
    publishedByDefault: true,
  },
  {
    id: 'icici-lombard-bsus',
    insurerName: 'ICICI Lombard',
    insurerShort: 'ICICIL',
    insurerCategory: 'private',
    planName: 'ICICI Lombard Udyam Suraksha',
    coverType: 'BSUS',
    minSumInsuredLakhs: 10,
    maxSumInsuredLakhs: 500,
    standardSumInsuredLakhs: 100,
    annualPremiumRupees: 13990,
    addons: ['Burglary'],
    highlights: ['Private insurer', 'Fire & Allied Perils', 'Earthquake cover', 'Digital claims'],
    publishedByDefault: false,
  },
  // ---------------- BLUS (insurable assets ₹5 Cr – ₹50 Cr) ----------------
  {
    id: 'hdfc-ergo-bank-blus',
    insurerName: 'HDFC ERGO',
    insurerShort: 'HERGO',
    insurerCategory: 'bank_recommended',
    planName: 'HDFC Bank Recommended — Laghu Udyam Suraksha',
    coverType: 'BLUS',
    minSumInsuredLakhs: 500,
    maxSumInsuredLakhs: 5000,
    standardSumInsuredLakhs: 1000,
    annualPremiumRupees: 44990,
    addons: ['Burglary', 'Machinery Breakdown'],
    highlights: ['Fire & Allied Perils', 'Earthquake & STFI', 'Free bank clause endorsement', 'Dedicated risk engineer'],
    bankPartner: 'HDFC Bank',
    publishedByDefault: true,
  },
  {
    id: 'new-india-blus',
    insurerName: 'New India Assurance',
    insurerShort: 'NIA',
    insurerCategory: 'psu',
    planName: 'New India Laghu Udyam Suraksha',
    coverType: 'BLUS',
    minSumInsuredLakhs: 500,
    maxSumInsuredLakhs: 5000,
    standardSumInsuredLakhs: 1000,
    annualPremiumRupees: 39990,
    addons: ['Burglary', 'Machinery Breakdown'],
    highlights: ['PSU insurer', 'Fire & Allied Perils', 'Large MSME risk capacity', 'Pan-India claims network'],
    publishedByDefault: true,
  },
  {
    id: 'national-blus',
    insurerName: 'National Insurance',
    insurerShort: 'NIC',
    insurerCategory: 'psu',
    planName: 'National Laghu Udyam Suraksha',
    coverType: 'BLUS',
    minSumInsuredLakhs: 500,
    maxSumInsuredLakhs: 5000,
    standardSumInsuredLakhs: 1000,
    annualPremiumRupees: 37990,
    addons: ['Burglary'],
    highlights: ['PSU insurer', 'Fire & Allied Perils', 'Bank clause endorsement', 'Competitive pricing'],
    publishedByDefault: true,
  },
  {
    id: 'oriental-blus',
    insurerName: 'Oriental Insurance',
    insurerShort: 'OIC',
    insurerCategory: 'psu',
    planName: 'Oriental Laghu Udyam Suraksha',
    coverType: 'BLUS',
    minSumInsuredLakhs: 500,
    maxSumInsuredLakhs: 5000,
    standardSumInsuredLakhs: 1000,
    annualPremiumRupees: 36990,
    addons: ['Burglary', 'Machinery Breakdown'],
    highlights: ['PSU insurer', 'Fire & Allied Perils', 'Engineering add-ons', 'MSME-dedicated servicing'],
    publishedByDefault: true,
  },
  {
    id: 'sbi-general-blus',
    insurerName: 'SBI General',
    insurerShort: 'SBIG',
    insurerCategory: 'private',
    planName: 'SBI General Laghu Udyam Suraksha',
    coverType: 'BLUS',
    minSumInsuredLakhs: 500,
    maxSumInsuredLakhs: 5000,
    standardSumInsuredLakhs: 1000,
    annualPremiumRupees: 41990,
    addons: ['Burglary'],
    highlights: ['Private insurer', 'Fire & Allied Perils', 'Earthquake cover', 'Fast endorsement workflow'],
    publishedByDefault: true,
  },
  {
    id: 'hdfc-ergo-blus',
    insurerName: 'HDFC ERGO',
    insurerShort: 'HERGO',
    insurerCategory: 'private',
    planName: 'HDFC ERGO Laghu Udyam Suraksha',
    coverType: 'BLUS',
    minSumInsuredLakhs: 500,
    maxSumInsuredLakhs: 5000,
    standardSumInsuredLakhs: 1000,
    annualPremiumRupees: 43990,
    addons: ['Burglary', 'Machinery Breakdown'],
    highlights: ['Private insurer', 'Fire & Allied Perils', 'Risk inspection support', 'Cashless claim support'],
    publishedByDefault: false,
  },
  {
    id: 'icici-lombard-blus',
    insurerName: 'ICICI Lombard',
    insurerShort: 'ICICIL',
    insurerCategory: 'private',
    planName: 'ICICI Lombard Laghu Udyam Suraksha',
    coverType: 'BLUS',
    minSumInsuredLakhs: 500,
    maxSumInsuredLakhs: 5000,
    standardSumInsuredLakhs: 1000,
    annualPremiumRupees: 42990,
    addons: ['Burglary', 'Machinery Breakdown'],
    highlights: ['Private insurer', 'Fire & Allied Perils', 'Earthquake & STFI', 'Digital claims'],
    publishedByDefault: true,
  },
];

export const DEFAULT_PUBLISHED_INSURANCE_PLANS: Record<string, boolean> = Object.fromEntries(
  INSURANCE_PLANS.map((plan) => [plan.id, plan.publishedByDefault]),
);

export function getInsurancePlan(planId: string | undefined): InsurancePlan | undefined {
  return INSURANCE_PLANS.find((plan) => plan.id === planId);
}

export function computePlanPremium(plan: InsurancePlan, sumInsuredLakhs: number): number {
  const safeSum = Math.max(plan.minSumInsuredLakhs, sumInsuredLakhs);
  const raw = Math.round((plan.annualPremiumRupees * safeSum) / plan.standardSumInsuredLakhs);
  return Math.max(Math.round(plan.annualPremiumRupees * 0.4), raw);
}

/* ------------------------------------------------------------------ */
/* Contact Desk directory (sandbox)                                    */
/* ------------------------------------------------------------------ */

export interface BankRmContact {
  lenderId: string;
  name: string;
  title: string;
  email: string;
  phone: string;
  desk: string;
  empId: string;
}

export const BANK_RM_CONTACTS: Record<string, BankRmContact> = {
  hdfc: {
    lenderId: 'hdfc',
    name: 'Priya Nair',
    title: 'Senior RM & BRE Credit Officer',
    email: 'priya.nair@hdfcbank.example',
    phone: '+91 22 4000 2041',
    desk: 'MSME BRE — Working Capital',
    empId: 'HDFC-BRE-2041',
  },
  sbi: {
    lenderId: 'sbi',
    name: 'Arjun Mehta',
    title: 'Relationship Manager & BRE Credit Officer',
    email: 'arjun.mehta@sbi.example',
    phone: '+91 22 4000 1187',
    desk: 'MSME Credit — Term Loan',
    empId: 'SBI-BRE-1187',
  },
  icici: {
    lenderId: 'icici',
    name: 'Kavya Rao',
    title: 'RM — Digital Underwriting & BRE',
    email: 'kavya.rao@icicibank.example',
    phone: '+91 22 4000 3320',
    desk: 'InstaOD Digital Underwriting',
    empId: 'ICICI-BRE-3320',
  },
  bajaj: {
    lenderId: 'bajaj',
    name: 'Rahul Sethi',
    title: 'RM & SME Credit Risk Officer',
    email: 'rahul.sethi@bajajfinance.example',
    phone: '+91 22 4000 0916',
    desk: 'SME Flexi — Credit Risk',
    empId: 'BAJAJ-BRE-0916',
  },
};

export interface InsurerContact {
  insurerName: string;
  name: string;
  title: string;
  email: string;
  phone: string;
  portal: string;
  ref: string;
}

export const INSURER_CONTACTS: Record<string, InsurerContact> = {
  'New India Assurance': {
    insurerName: 'New India Assurance',
    name: 'Ananya Iyer',
    title: 'MSME Fire & Engineering Desk',
    email: 'msme.desks@newindia.example',
    phone: '+91 22 4000 6101',
    portal: 'newindia.co.in (sandbox)',
    ref: 'NIA-MSME-0412',
  },
  'National Insurance': {
    insurerName: 'National Insurance',
    name: 'Rajesh Kulkarni',
    title: 'Udyam Suraksha Underwriting Desk',
    email: 'udyam@nationalinsurance.example',
    phone: '+91 22 4000 6202',
    portal: 'nationalinsurance.nic.co.in (sandbox)',
    ref: 'NIC-US-1187',
  },
  'Oriental Insurance': {
    insurerName: 'Oriental Insurance',
    name: 'Farah Khan',
    title: 'MSME Property & Engineering Desk',
    email: 'msme@orientalinsurance.example',
    phone: '+91 22 4000 6303',
    portal: 'orientalinsurance.org.in (sandbox)',
    ref: 'OIC-MSE-3320',
  },
  'SBI General': {
    insurerName: 'SBI General',
    name: 'Vivek Sharma',
    title: 'SME Suraksha Relationship Manager',
    email: 'sme@sbigeneral.example',
    phone: '+91 22 4000 6404',
    portal: 'sbigeneral.in (sandbox)',
    ref: 'SBIG-SME-2041',
  },
  'HDFC ERGO': {
    insurerName: 'HDFC ERGO',
    name: 'Neha Deshpande',
    title: 'MSME Suraksha Portfolio Manager',
    email: 'msme@hdfcergo.example',
    phone: '+91 22 4000 6505',
    portal: 'hdfcergo.com (sandbox)',
    ref: 'HERGO-MSME-7781',
  },
  'ICICI Lombard': {
    insurerName: 'ICICI Lombard',
    name: 'Karan Malhotra',
    title: 'Udyam Suraksha Service Manager',
    email: 'udyam@icicilombard.example',
    phone: '+91 22 4000 6606',
    portal: 'icicilombard.com (sandbox)',
    ref: 'ICICIL-US-4521',
  },
};

export function getInsurerContact(insurerName: string): InsurerContact {
  return (
    INSURER_CONTACTS[insurerName] ?? {
      insurerName,
      name: 'Insurer MSME Helpdesk',
      title: 'Policy Servicing & Endorsements',
      email: 'msme.helpdesk@insurer.example',
      phone: '+91 22 4000 6000',
      portal: 'insurer portal (sandbox)',
      ref: 'INS-MSME-0001',
    }
  );
}

export const LENDER_BANK_NAMES = ['HDFC Bank', 'SBI', 'ICICI Bank', 'Bajaj Finance'];
