import type { CersaiState, CersaiStepId, Profile, RegistryRejectionCode } from '../types';

export interface RejectionReasonOption {
  code: RegistryRejectionCode;
  label: string;
  fix: string;
}

export const REJECTION_REASON_OPTIONS: RejectionReasonOption[] = [
  {
    code: 'blurry_scan',
    label: 'Blurry / unreadable scan',
    fix: 'Re-upload a clear, full-page colour scan (at least 200 dpi) with all corners, signatures and seals visible.',
  },
  {
    code: 'owner_name_mismatch',
    label: 'Owner / entity name mismatch',
    fix: 'Ensure the owner / entity name exactly matches the GSTIN legal name. Attach a name-change affidavit or supporting deed if the record was issued in an older name.',
  },
  {
    code: 'expired_trade_license',
    label: 'Expired trade license / lease',
    fix: 'Upload the current renewed Trade License / Lease Agreement valid for the current financial year.',
  },
  {
    code: 'details_mismatch',
    label: 'Document details mismatch',
    fix: 'Correct the document number, survey / registration details or dates and upload the corrected registered copy.',
  },
  {
    code: 'other',
    label: 'Other registry objection',
    fix: 'Review the verifier note, correct the record as advised and upload a fresh copy for re-verification.',
  },
];

export function getRejectionOption(code?: RegistryRejectionCode): RejectionReasonOption {
  return REJECTION_REASON_OPTIONS.find((option) => option.code === code) ?? REJECTION_REASON_OPTIONS[REJECTION_REASON_OPTIONS.length - 1];
}

export function rejectionFixInstruction(code?: RegistryRejectionCode): string {
  return getRejectionOption(code).fix;
}

export function activeRegistryRejection(doc: {
  govRejected?: boolean;
  govRejectionResolvedByDocId?: string;
}): boolean {
  return Boolean(doc.govRejected && !doc.govRejectionResolvedByDocId);
}

export interface CersaiStepDefinition {
  id: CersaiStepId;
  label: string;
  description: string;
}

export const CERSAI_STEPS: CersaiStepDefinition[] = [
  {
    id: 'collateral_documents_collected',
    label: 'Collateral documents collected',
    description: 'Title deed, lease / trade license and A&L statement received in the vault.',
  },
  {
    id: 'registry_verification_complete',
    label: 'Registry verification complete',
    description: 'Eligible physical records carry a Government / Registry Verifier stamp.',
  },
  {
    id: 'charge_holder_consent',
    label: 'Charge-holder & borrower consent',
    description: 'Sanction letter, charge creation clause and borrower consent for CERSAI filing.',
  },
  {
    id: 'cersai_filing_acknowledged',
    label: 'CERSAI filing acknowledged',
    description: 'Security-interest registration filed and acknowledgement reference recorded.',
  },
];

export function defaultCersaiState(): CersaiState {
  return {
    steps: {
      collateral_documents_collected: false,
      registry_verification_complete: false,
      charge_holder_consent: false,
      cersai_filing_acknowledged: false,
    },
  };
}

export interface CersaiReadiness {
  completed: number;
  total: number;
  pct: number;
  status: 'not_started' | 'in_progress' | 'ready_to_file' | 'registered';
  label: string;
  tone: 'slate' | 'amber' | 'sky' | 'emerald';
}

export function computeCersaiReadiness(cersai: CersaiState | undefined): CersaiReadiness {
  const steps = cersai?.steps;
  const total = CERSAI_STEPS.length;
  const completed = steps ? CERSAI_STEPS.filter((step) => steps[step.id]).length : 0;
  const pct = Math.round((completed / total) * 100);
  if (steps?.cersai_filing_acknowledged) {
    return { completed, total, pct, status: 'registered', label: 'CERSAI filing acknowledged', tone: 'emerald' };
  }
  if (steps?.collateral_documents_collected && steps?.registry_verification_complete && steps?.charge_holder_consent) {
    return { completed, total, pct, status: 'ready_to_file', label: 'Ready to file with CERSAI', tone: 'sky' };
  }
  if (completed > 0) {
    return { completed, total, pct, status: 'in_progress', label: 'CERSAI readiness in progress', tone: 'amber' };
  }
  return { completed, total, pct, status: 'not_started', label: 'CERSAI registration not started', tone: 'slate' };
}

/** Compute suggested default CERSAI steps from the profile's current collateral position. */
export function suggestedCersaiState(profile: Profile): CersaiState {
  const registryDocs = profile.docs.filter((doc) =>
    ['Land Patta / Title Deed', 'Lease / Rent Agreement', 'Shop / Municipal Trade License'].includes(doc.category),
  );
  const verified = registryDocs.filter((doc) => doc.govVerified).length;
  return {
    steps: {
      collateral_documents_collected: registryDocs.length > 0,
      registry_verification_complete: registryDocs.length > 0 && verified === registryDocs.length,
      charge_holder_consent: false,
      cersai_filing_acknowledged: false,
    },
    note: 'Suggested from the collateral vault; update manually as the charge creation progresses.',
  };
}
