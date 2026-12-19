import type { LenderDefinition } from './catalog';
import {
  BRE_OFFICER_CREDENTIALS,
  CA_MEMBERSHIP_NO,
  VERIFIER_CREDENTIALS,
} from './catalog';
import type { PageId, Profile, Role } from '../types';

export const ROLE_LABELS: Record<Role, string> = {
  sme: 'SME Owner',
  ca: 'Chartered Accountant',
  lender: 'Bank / NBFC / BRE Partner',
  verifier: 'Government / Registry Verifier',
};

export const ROLE_HOME_PAGE: Record<Role, PageId> = {
  sme: 'overview',
  ca: 'ca-workbench',
  lender: 'bre-pack',
  verifier: 'verifier-queue',
};

export const ROLE_ALLOWED_PAGES: Record<Role, PageId[]> = {
  sme: ['overview', 'locker', 'collateral', 'stock-dp', 'reconciler', 'credit', 'consents', 'compliance', 'insurance', 'contact-desk', 'audit-chain', 'loan-auction', 'npa-shield', 'forensic-xray', 'credit-passport'],
  ca: ['ca-workbench'],
  lender: ['bre-pack', 'lender-data-room', 'lender-memo', 'audit-chain', 'bank-auctions'],
  verifier: ['verifier-queue'],
};

export const LENDER_PAGES: PageId[] = ROLE_ALLOWED_PAGES.lender;

export function isPageAllowed(role: Role, page: PageId): boolean {
  return ROLE_ALLOWED_PAGES[role].includes(page);
}

export interface ActorCredentials {
  name: string;
  primary: string;
  secondary: string;
  badge: string;
  permissions: string;
}

export function getActorCredentials(
  role: Role,
  profile: Profile,
  lender: LenderDefinition,
): ActorCredentials {
  if (role === 'sme') {
    return {
      name: profile.legalName,
      primary: `Business Owner · ${profile.entityType}`,
      secondary: `GSTIN ${profile.gstin}`,
      badge: 'Full vault control',
      permissions: 'Locker · Collateral · Stock & DP · AA · Credit · Consents · Compliance',
    };
  }
  if (role === 'ca') {
    return {
      name: profile.ca.name,
      primary: `${profile.ca.firm} · M.No. ${CA_MEMBERSHIP_NO}`,
      secondary: profile.ca.email,
      badge: 'UDIN certifier',
      permissions: 'Assigned clients · Discrepancies · ITC register · Certify & attach UDIN',
    };
  }
  if (role === 'lender') {
    const officer = BRE_OFFICER_CREDENTIALS[lender.id] ?? BRE_OFFICER_CREDENTIALS.hdfc;
    return {
      name: `${lender.name} · ${officer.officer}`,
      primary: `BRE Credit Officer · ${officer.desk}`,
      secondary: `Emp ID ${officer.empId}`,
      badge: 'Consent-gated BRE',
      permissions: 'Single-screen ₹10L+ BRE pack · Data room · Credit memo',
    };
  }
  const verifier = VERIFIER_CREDENTIALS[profile.state] ?? {
    node: `${profile.state} e-Registry Node`,
    officer: 'Registry Verifier',
    id: 'GOV-IN-0412',
  };
  return {
    name: `${verifier.officer} · ${verifier.node}`,
    primary: `Government / Registry Verifier · ID ${verifier.id}`,
    secondary: 'Physical records: Land Patta · Lease · Trade License',
    badge: 'Registry attestation',
    permissions: 'Verification queue · Inspect hashes · Stamp registry verification',
  };
}
