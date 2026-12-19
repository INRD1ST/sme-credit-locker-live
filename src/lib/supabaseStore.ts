import type { User } from '@supabase/supabase-js';
import { supabase } from './supabase';
import {
  CONSENT_SCOPES,
  DOC_CATEGORIES,
  OFFLINE_COLLATERAL_CATEGORIES,
  getScope,
  resolveLenderIdForBank,
} from '../data/catalog';
import { INSURANCE_PLANS } from '../data/insurance';
import type {
  AnonymizedAuctionMetrics,
  ChainEvent,
  ConsentExpiryOption,
  ConsentGrant,
  ConsentScopeId,
  ContactActivity,
  ContactChannel,
  CreditPassport,
  DocCategory,
  DocHealth,
  DocSource,
  InsuranceAddon,
  InsuranceCoverType,
  InsurancePlan,
  InsurerCategory,
  LenderBid,
  LoanRfq,
  PassportSnapshot,
  Profile,
  RegistryRejectionCode,
  VaultDocument,
} from '../types';
import { decodeBidNotes } from './auction';
import { buildBlankBusinessProfile } from './blankProfile';
import { sha256Hex } from './crypto';
import { computeAnalytics } from './finance';
import { getPeriodLabels, makeId } from './format';

/* ------------------------------------------------------------------ */
/* Database row types (verified against the live Supabase schema)      */
/* ------------------------------------------------------------------ */

export type DbRole = 'sme' | 'ca' | 'bank' | 'gov';

export interface DbProfile {
  id: string;
  full_name: string | null;
  email: string | null;
  role: DbRole;
  org_name: string | null;
  credential_id: string | null;
  dmail_handle: string | null;
  created_at: string | null;
}

export interface DbLockerRow {
  id: string;
  owner_id: string;
  business_name: string;
  gstin: string | null;
  pan: string | null;
  entity_type: string | null;
  pin_code: string | null;
  city: string | null;
  state: string | null;
  bank_name: string | null;
  ifsc_code: string | null;
  assigned_ca_email: string | null;
  vault_data: Record<string, unknown> | null;
  readiness_score: number | null;
  updated_at: string | null;
  created_at: string | null;
}

export type DocumentBucketCategory = 'digital_vault' | 'offline_collateral' | 'insurance' | 'cash_book';

export interface DbLockerDocument {
  id: string;
  locker_id: string;
  category: DocumentBucketCategory;
  doc_type: string | null;
  file_name: string;
  storage_path: string;
  file_size: number | null;
  sha256_hash: string | null;
  uploaded_by: string | null;
  parsed_summary: Record<string, unknown> | null;
  gov_status: 'pending' | 'verified' | 'rejected' | 'not_required' | null;
  gov_verified_by: string | null;
  gov_verified_at: string | null;
  gov_notes: string | null;
  created_at: string;
}

export interface DbLenderConsent {
  id: string;
  locker_id: string;
  lender_name: string;
  lender_email: string;
  scopes: unknown;
  expires_at: string;
  status: string;
  created_at: string;
  revoked_at: string | null;
  granted_by: string | null;
}

export interface DbLockerMessage {
  id: string;
  locker_id: string;
  sender_id: string | null;
  sender_role: string | null;
  recipient_dmail: string | null;
  recipient_role: string | null;
  subject: string;
  body: string;
  message_hash: string | null;
  read_at: string | null;
  created_at: string;
  status: string | null;
  message_type: string | null;
}

export interface DbInsurancePlan {
  id: string;
  insurer_name: string;
  plan_name: string;
  cover_type: InsuranceCoverType;
  insurer_type: string | null;
  max_cover_lakhs: number | null;
  is_published: boolean | null;
  created_at: string | null;
}

export interface DbChainRow {
  id: string;
  locker_id: string;
  actor_id: string | null;
  actor_role: string | null;
  event_type: string;
  metadata: Record<string, unknown> | null;
  payload_hash: string;
  prev_hash: string;
  chain_hash: string;
  created_at: string;
}

export interface AppDataBundle {
  profiles: Record<string, Profile>;
  activeProfileId: string;
  activeLenderId: string;
  insurancePlans: InsurancePlan[];
  publishedInsurancePlans: Record<string, boolean>;
  chainEvents: Record<string, ChainEvent[]>;
}

export const PENDING_DMAIL_KEY = 'scl_pending_dmail_v1';

/* ------------------------------------------------------------------ */
/* Auth profile helpers                                                */
/* ------------------------------------------------------------------ */

const VALID_DB_ROLES: DbRole[] = ['sme', 'ca', 'bank', 'gov'];

export function isDbRole(value: unknown): value is DbRole {
  return typeof value === 'string' && (VALID_DB_ROLES as string[]).includes(value);
}

export function rememberPendingDmail(email: string, dmail: string): void {
  try {
    localStorage.setItem(PENDING_DMAIL_KEY, JSON.stringify({ email: email.trim().toLowerCase(), dmail: dmail.trim() }));
  } catch {
    // storage unavailable
  }
}

function readPendingDmail(email: string): string | null {
  try {
    const raw = localStorage.getItem(PENDING_DMAIL_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { email?: string; dmail?: string };
    if (parsed.email && parsed.email === email.trim().toLowerCase() && parsed.dmail) return parsed.dmail;
  } catch {
    // ignore
  }
  return null;
}

export function clearPendingDmail(): void {
  try {
    localStorage.removeItem(PENDING_DMAIL_KEY);
  } catch {
    // ignore
  }
}

/** Load the signed-in user's public.profiles row, creating it from signup metadata if needed. */
export async function ensureProfileRow(user: User): Promise<DbProfile> {
  const email = (user.email ?? '').toLowerCase();
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;

  const existing = await supabase.from('profiles').select('*').eq('id', user.id).maybeSingle();
  if (existing.error) {
    throw new Error(`Could not load your profile: ${existing.error.message}`);
  }

  let row = existing.data as DbProfile | null;

  if (!row) {
    const roleCandidate = meta.role;
    const role: DbRole = isDbRole(roleCandidate) ? roleCandidate : 'sme';
    const pendingDmail = readPendingDmail(email) ?? (typeof meta.dmail_handle === 'string' ? meta.dmail_handle : null);
    const inserted = await supabase
      .from('profiles')
      .insert({
        id: user.id,
        full_name: typeof meta.full_name === 'string' && meta.full_name.trim() ? meta.full_name.trim() : email.split('@')[0],
        email,
        role,
        org_name: typeof meta.org_name === 'string' ? meta.org_name : '',
        credential_id: typeof meta.credential_id === 'string' ? meta.credential_id : '',
        dmail_handle: pendingDmail || null,
      })
      .select('*')
      .single();
    if (inserted.error) {
      throw new Error(`Could not initialise your profile: ${inserted.error.message}`);
    }
    row = inserted.data as DbProfile;
    if (pendingDmail) clearPendingDmail();
  } else {
    const pendingDmail = readPendingDmail(email);
    if (pendingDmail && row.dmail_handle !== pendingDmail) {
      const updated = await supabase
        .from('profiles')
        .update({ dmail_handle: pendingDmail })
        .eq('id', user.id)
        .select('*')
        .single();
      if (!updated.error && updated.data) {
        row = updated.data as DbProfile;
      }
      clearPendingDmail();
    } else if (pendingDmail) {
      clearPendingDmail();
    }
  }

  if (!isDbRole(row.role)) {
    throw new Error(`Unsupported role "${String(row.role)}" on your profile. Contact the workspace administrator.`);
  }
  return row;
}

export async function updateProfileDmail(userId: string, dmail: string | null): Promise<void> {
  const { error } = await supabase
    .from('profiles')
    .update({ dmail_handle: dmail && dmail.trim() ? dmail.trim() : null })
    .eq('id', userId);
  if (error) throw new Error(error.message);
}

/* ------------------------------------------------------------------ */
/* Mapping helpers                                                     */
/* ------------------------------------------------------------------ */

export function shortBusinessName(name: string): string {
  const trimmed = name.trim();
  return trimmed.length > 26 ? `${trimmed.slice(0, 24).trim()}…` : trimmed;
}

export function stripProfileForVault(profile: Profile): Profile {
  return {
    ...profile,
    docs: [],
    consents: [],
  };
}

/** Store UI metadata alongside parsed ITR summaries inside locker_documents.parsed_summary._doc. */
export function persistDocumentSummaryMeta(meta: {
  period?: string;
  issuer?: string;
  source?: DocSource;
  health?: DocHealth;
  verified?: boolean;
  note?: string;
  mimeType?: string;
  preview?: string;
  category?: string;
}): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  (Object.keys(meta) as Array<keyof typeof meta>).forEach((key) => {
    const value = meta[key];
    if (value !== undefined) out[key] = value;
  });
  return out;
}

function extractVaultProfile(vaultData: Record<string, unknown> | null | undefined): Profile | null {
  if (!vaultData || typeof vaultData !== 'object') return null;
  const candidate = (vaultData as { profile?: unknown }).profile;
  if (candidate && typeof candidate === 'object' && 'financials' in (candidate as Record<string, unknown>)) {
    return candidate as Profile;
  }
  if ('financials' in vaultData) return vaultData as unknown as Profile;
  return null;
}

interface GovNotesParsed {
  registryRef?: string;
  stampHash?: string;
  code?: RegistryRejectionCode;
  reason?: string;
  note?: string;
  verifiedBy?: string;
  rejectedBy?: string;
}

function parseGovNotes(notes: string | null | undefined): GovNotesParsed {
  if (!notes) return {};
  try {
    const parsed: unknown = JSON.parse(notes);
    if (parsed && typeof parsed === 'object') return parsed as GovNotesParsed;
  } catch {
    // plain-text note
  }
  return { note: notes, reason: 'Flagged by registry verifier' };
}

function defaultDocTypeForBucket(category: DocumentBucketCategory): DocCategory {
  switch (category) {
    case 'offline_collateral':
      return 'Land Patta / Title Deed';
    case 'insurance':
      return 'Insurance Policy';
    case 'digital_vault':
    default:
      return 'Balance Sheet & P&L';
  }
}

export function mapDocumentRow(row: DbLockerDocument): VaultDocument {
  const summary = row.parsed_summary && typeof row.parsed_summary === 'object' ? row.parsed_summary : {};
  const rawMeta = (summary as { _doc?: unknown })._doc;
  const meta = (rawMeta && typeof rawMeta === 'object' ? rawMeta : {}) as Record<string, unknown>;
  const category = (
    typeof meta.category === 'string' && meta.category
      ? meta.category
      : row.doc_type && (DOC_CATEGORIES as string[]).concat(['ITR JSON', 'Insurance Policy', ...OFFLINE_COLLATERAL_CATEGORIES]).includes(row.doc_type)
        ? row.doc_type
        : defaultDocTypeForBucket(row.category)
  ) as DocCategory;
  const gov = parseGovNotes(row.gov_notes);
  const isRejected = row.gov_status === 'rejected';
  const isVerified = row.gov_status === 'verified';
  const metaSource = meta.source as DocSource | undefined;
  const metaHealth = meta.health as DocHealth | undefined;

  return {
    id: row.id,
    name: row.file_name,
    category,
    period:
      (typeof meta.period === 'string' && meta.period) ||
      (category === 'ITR JSON' && typeof (summary as { assessmentYear?: string }).assessmentYear === 'string'
        ? `AY ${(summary as { assessmentYear?: string }).assessmentYear}`
        : '—'),
    issuer: (typeof meta.issuer === 'string' && meta.issuer) || 'Uploaded',
    mimeType: (typeof meta.mimeType === 'string' && meta.mimeType) || 'application/octet-stream',
    size: Number(row.file_size) || 0,
    sha256: row.sha256_hash ?? '',
    uploadedAt: row.created_at,
    source: metaSource ?? 'upload',
    health: metaHealth ?? 'healthy',
    verified: meta.verified === undefined ? true : Boolean(meta.verified),
    hasBlob: false,
    storagePath: row.storage_path || undefined,
    preview: typeof meta.preview === 'string' ? meta.preview : undefined,
    note: typeof meta.note === 'string' ? meta.note : undefined,
    govVerified: isVerified,
    govVerifiedAt: isVerified ? row.gov_verified_at ?? undefined : undefined,
    govVerifiedBy: isVerified ? gov.verifiedBy || row.gov_verified_by || undefined : undefined,
    govRegistryRef: gov.registryRef,
    govStampHash: gov.stampHash,
    govRejected: isRejected,
    govRejectedAt: isRejected ? row.gov_verified_at ?? undefined : undefined,
    govRejectedBy: isRejected ? gov.rejectedBy || row.gov_verified_by || undefined : undefined,
    govRejectionCode: isRejected ? gov.code : undefined,
    govRejectionReason: isRejected ? gov.reason || 'Flagged by registry verifier' : undefined,
    govRejectionNote: isRejected ? gov.note : undefined,
  };
}

function normalizeScopes(value: unknown): ConsentScopeId[] {
  let raw: unknown = value;
  if (typeof raw === 'string') {
    const text = raw;
    try {
      raw = JSON.parse(text);
    } catch {
      raw = text.split(',').map((item: string) => item.trim().replace(/^"|"$/g, ''));
    }
  }
  if (!Array.isArray(raw)) return [];
  const valid = new Set(CONSENT_SCOPES.map((scope) => scope.id));
  return raw.filter((item): item is ConsentScopeId => typeof item === 'string' && valid.has(item as ConsentScopeId));
}

export async function mapConsentRow(row: DbLenderConsent, lenderIdOverride?: string): Promise<ConsentGrant> {
  const lenderId = lenderIdOverride ?? resolveLenderIdForBank(row.lender_name, row.lender_email);
  const created = new Date(row.created_at);
  const expires = new Date(row.expires_at);
  const diffMs = Math.max(0, expires.getTime() - created.getTime());
  const expiryOption: ConsentExpiryOption =
    diffMs <= 25 * 3600 * 1000 ? '24h' : diffMs <= 8 * 24 * 3600 * 1000 ? '7d' : '30d';
  const token = await sha256Hex(`consent|${row.id}|${row.locker_id}|${row.lender_email}|${row.created_at}`);
  const scopes = normalizeScopes(row.scopes);
  return {
    id: row.id,
    lenderId,
    lenderEmail: row.lender_email,
    scopes,
    purpose: `Credit assessment access for ${row.lender_name} (${scopes.map((scope) => getScope(scope).shortLabel).join(', ') || 'no scopes'})`,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
    expiryOption,
    readOnly: false,
    status: row.status === 'revoked' ? 'revoked' : 'active',
    revokedAt: row.revoked_at ?? undefined,
    token,
  };
}

function deriveMessageChannel(row: DbLockerMessage): ContactChannel {
  const type = (row.message_type ?? '').toLowerCase();
  if (type.includes('insurer')) return 'insurer';
  if (row.sender_role === 'ca' || row.recipient_role === 'ca' || type.includes('ca')) return 'ca';
  return 'bank';
}

function roleDisplayName(role: string | null): string {
  switch (role) {
    case 'ca':
      return 'Chartered Accountant';
    case 'bank':
      return 'Bank / BRE Partner';
    case 'sme':
      return 'SME Owner';
    case 'gov':
      return 'Government / Registry Verifier';
    default:
      return 'Workspace Participant';
  }
}

export function mapMessageRow(row: DbLockerMessage, currentUserId: string): ContactActivity {
  const incoming = row.sender_id ? row.sender_id !== currentUserId : row.sender_role !== 'sme';
  const channel = deriveMessageChannel(row);
  const email = row.recipient_dmail ?? '';
  const emailDomain = email.includes('@') ? email.split('@')[1] : '';
  return {
    id: row.id,
    timestamp: row.created_at,
    channel,
    recipientName: incoming ? roleDisplayName(row.sender_role) : roleDisplayName(row.recipient_role ?? (channel === 'ca' ? 'ca' : 'bank')),
    recipientEmail: email,
    organization: incoming ? roleDisplayName(row.sender_role) : emailDomain || roleDisplayName(row.recipient_role ?? (channel === 'ca' ? 'ca' : 'bank')),
    subject: row.subject,
    body: row.body,
    status: incoming ? 'received_sandbox' : 'sent_sandbox',
    direction: incoming ? 'incoming' : 'outgoing',
    readAt: row.read_at ?? undefined,
    token: row.message_hash ?? '',
  };
}

export function mapChainRow(row: DbChainRow): ChainEvent {
  return {
    id: row.id,
    lockerId: row.locker_id,
    actorId: row.actor_id,
    actorRole: row.actor_role ?? 'system',
    eventType: row.event_type,
    metadata: row.metadata ?? null,
    payloadHash: row.payload_hash,
    prevHash: row.prev_hash,
    chainHash: row.chain_hash,
    createdAt: row.created_at,
  };
}

function initialsFor(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .map((word) => word[0])
      .join('')
      .slice(0, 5)
      .toUpperCase() || 'INS'
  );
}

export function mapPlanRow(row: DbInsurancePlan): InsurancePlan {
  const coverType: InsuranceCoverType = String(row.cover_type ?? '').toUpperCase() === 'BLUS' ? 'BLUS' : 'BSUS';
  const insurerName = row.insurer_name || 'Insurer';
  const catalogueMatch = INSURANCE_PLANS.find(
    (plan) => plan.insurerName.toLowerCase() === insurerName.toLowerCase() && plan.coverType === coverType,
  );
  const type = (row.insurer_type ?? '').toLowerCase();
  let insurerCategory: InsurerCategory = catalogueMatch?.insurerCategory ?? 'private';
  if (type.includes('psu') || type.includes('gov') || type.includes('public')) insurerCategory = 'psu';
  else if (type.includes('bank') || type.includes('recommend')) insurerCategory = 'bank_recommended';

  const maxSum = Number(row.max_cover_lakhs) > 0 ? Number(row.max_cover_lakhs) : coverType === 'BLUS' ? 5000 : 500;
  const minSum = coverType === 'BLUS' ? Math.min(500, maxSum) : Math.min(10, maxSum);
  const standardSum = catalogueMatch?.standardSumInsuredLakhs ?? (coverType === 'BLUS' ? Math.min(1000, maxSum) : Math.min(100, maxSum));
  const annualPremium =
    catalogueMatch?.annualPremiumRupees ?? (coverType === 'BLUS' ? Math.round(39990 * Math.max(1, maxSum / 1000)) : 13990);
  const addons: InsuranceAddon[] = catalogueMatch?.addons ?? ['Burglary'];

  return {
    id: String(row.id),
    insurerName,
    insurerShort: catalogueMatch?.insurerShort ?? initialsFor(insurerName),
    insurerCategory,
    planName: row.plan_name || `${insurerName} ${coverType} Plan`,
    coverType,
    minSumInsuredLakhs: minSum,
    maxSumInsuredLakhs: maxSum,
    standardSumInsuredLakhs: standardSum,
    annualPremiumRupees: annualPremium,
    addons,
    highlights:
      catalogueMatch?.highlights ?? [
        'Fire & Allied Perils',
        'Earthquake cover',
        'Bank Loss Payee clause included',
        'Digital policy issuance',
      ],
    bankPartner: catalogueMatch?.bankPartner,
    publishedByDefault: row.is_published !== false,
  };
}

/* ------------------------------------------------------------------ */
/* Loading app data (role-scoped through RLS)                          */
/* ------------------------------------------------------------------ */

function safeArray<T>(value: T[] | null | undefined): T[] {
  return Array.isArray(value) ? value : [];
}

interface LockerSideData {
  docsByLocker: Map<string, DbLockerDocument[]>;
  consentsByLocker: Map<string, DbLenderConsent[]>;
  messagesByLocker: Map<string, DbLockerMessage[]>;
  chainByLocker: Map<string, ChainEvent[]>;
}

function groupBy<T extends { locker_id: string }>(rows: T[]): Map<string, T[]> {
  const map = new Map<string, T[]>();
  rows.forEach((row) => {
    const list = map.get(row.locker_id) ?? [];
    list.push(row);
    map.set(row.locker_id, list);
  });
  return map;
}

async function loadSideData(lockerIds: string[], currentUserId: string): Promise<LockerSideData> {
  const docsByLocker = new Map<string, DbLockerDocument[]>();
  const consentsByLocker = new Map<string, DbLenderConsent[]>();
  const messagesByLocker = new Map<string, DbLockerMessage[]>();
  const chainByLocker = new Map<string, ChainEvent[]>();
  if (lockerIds.length === 0) return { docsByLocker, consentsByLocker, messagesByLocker, chainByLocker };

  const [docsRes, consentsRes, messagesRes, chainRes] = await Promise.all([
    supabase.from('locker_documents').select('*').in('locker_id', lockerIds).order('created_at', { ascending: true }),
    supabase.from('lender_consents').select('*').in('locker_id', lockerIds).order('created_at', { ascending: false }),
    supabase.from('locker_messages').select('*').in('locker_id', lockerIds).order('created_at', { ascending: true }),
    supabase.from('mirror_chain_events').select('*').in('locker_id', lockerIds).order('created_at', { ascending: true }),
  ]);

  if (!docsRes.error && docsRes.data) groupBy(docsRes.data as DbLockerDocument[]).forEach((rows, id) => docsByLocker.set(id, rows));
  if (!consentsRes.error && consentsRes.data) {
    groupBy(consentsRes.data as DbLenderConsent[]).forEach((rows, id) => consentsByLocker.set(id, rows));
  }
  const messageRows = !messagesRes.error && messagesRes.data ? (messagesRes.data as DbLockerMessage[]) : [];
  if (!chainRes.error && chainRes.data) {
    groupBy(chainRes.data as DbChainRow[]).forEach((rows, id) => chainByLocker.set(id, rows.map(mapChainRow)));
  }

  // Mark incoming messages as read for the current user.
  const unreadIncoming = messageRows.filter((row) => row.sender_id !== currentUserId && !row.read_at);
  if (unreadIncoming.length > 0) {
    const readAt = new Date().toISOString();
    const ids = unreadIncoming.map((row) => row.id);
    const update = await supabase.from('locker_messages').update({ read_at: readAt }).in('id', ids);
    if (!update.error) {
      unreadIncoming.forEach((row) => {
        row.read_at = readAt;
      });
    }
  }
  groupBy(messageRows).forEach((rows, id) => messagesByLocker.set(id, rows));
  return { docsByLocker, consentsByLocker, messagesByLocker, chainByLocker };
}

async function mapLockerRowToProfile(
  row: DbLockerRow,
  side: LockerSideData,
  appUser: DbProfile,
  role: DbRole,
  bankLenderId: string | null,
): Promise<Profile> {
  const now = new Date();
  const created = new Date(row.created_at ?? now.toISOString());
  const businessName = row.business_name || 'Unnamed Business';
  const fallback = buildBlankBusinessProfile({
    id: row.id,
    name: businessName,
    gstin: row.gstin ?? '',
    pan: row.pan ?? '',
    entityType: row.entity_type ?? 'Proprietorship',
    pincode: row.pin_code ?? '',
    city: row.city ?? '—',
    state: row.state ?? '—',
    addressLine: '',
    ifsc: row.ifsc_code ?? '',
    bankName: row.bank_name ?? 'Bank',
    branch: 'Primary branch',
    now: Number.isNaN(created.getTime()) ? now : created,
  });

  const vaultProfile = extractVaultProfile(row.vault_data);
  const mergedBase: Profile = vaultProfile
    ? { ...fallback, ...vaultProfile, financials: { ...fallback.financials, ...(vaultProfile.financials ?? {}) } }
    : fallback;

  const docRows = safeArray(side.docsByLocker.get(row.id));
  const cashBookRows = docRows
    .filter((doc) => doc.category === 'cash_book')
    .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
  const vaultDocs = docRows
    .filter((doc) => doc.category !== 'cash_book')
    .map(mapDocumentRow)
    .sort((a, b) => new Date(b.uploadedAt).getTime() - new Date(a.uploadedAt).getTime());
  // Reconstruct "resolved by corrected upload" for earlier rejected registry records.
  const resolvedDocs = vaultDocs.map((doc) => {
    if (!doc.govRejected || doc.govRejectionResolvedByDocId || doc.category === 'Asset & Liability Statement') return doc;
    const rejectedAt = new Date(doc.govRejectedAt ?? doc.uploadedAt).getTime();
    const replacement = vaultDocs.find(
      (other) =>
        other.id !== doc.id &&
        other.category === doc.category &&
        !other.govRejected &&
        new Date(other.uploadedAt).getTime() > rejectedAt,
    );
    return replacement ? { ...doc, govRejectionResolvedByDocId: replacement.id } : doc;
  });

  const consentRows = safeArray(side.consentsByLocker.get(row.id));
  const consents: ConsentGrant[] = [];
  for (const consentRow of consentRows) {
    const override =
      bankLenderId && consentRow.lender_email?.toLowerCase() === (appUser.email ?? '').toLowerCase()
        ? bankLenderId
        : undefined;
    consents.push(await mapConsentRow(consentRow, override));
  }

  const messageRows = safeArray(side.messagesByLocker.get(row.id));
  const contactActivity = messageRows
    .map((message) => mapMessageRow(message, appUser.id))
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

  const caEmail = (row.assigned_ca_email ?? '').trim().toLowerCase();
  let ca = { ...mergedBase.ca };
  if (caEmail) {
    ca = {
      ...ca,
      email: caEmail,
      name: !ca.name || /rohan deshmukh/i.test(ca.name) ? 'Assigned CA' : ca.name,
      firm: !ca.firm || /deshmukh & associates/i.test(ca.firm) ? 'Chartered Accountant' : ca.firm,
      phone: /98220 41182/.test(ca.phone) ? '' : ca.phone,
    };
  } else if (role === 'sme' && (!ca.email || /rohan@deshmukhca\.in/i.test(ca.email))) {
    ca = { name: 'CA not assigned', firm: 'Assign your CA email from the header', email: '', phone: '' };
  }
  if (role === 'ca') {
    ca = {
      name: appUser.full_name || 'Chartered Accountant',
      firm: appUser.org_name || 'Chartered Accountant',
      email: appUser.email || '',
      phone: ca.phone || '',
    };
  }

  const bankAccounts = mergedBase.bankAccounts.length
    ? mergedBase.bankAccounts.map((account, index) =>
        index === 0
          ? {
              ...account,
              bankName: row.bank_name || account.bankName,
              ifsc: row.ifsc_code || account.ifsc,
            }
          : account,
      )
    : fallback.bankAccounts;

  const cashBridge = { ...mergedBase.cashBridge };
  if (cashBookRows.length > 0) {
    const latest = cashBookRows[cashBookRows.length - 1];
    const mapped = mapDocumentRow(latest);
    cashBridge.cashBookFile = {
      name: mapped.name,
      size: mapped.size,
      mimeType: mapped.mimeType,
      sha256: mapped.sha256,
      uploadedAt: mapped.uploadedAt,
      storagePath: mapped.storagePath,
      docId: mapped.id,
    };
  }

  return {
    ...mergedBase,
    id: row.id,
    name: shortBusinessName(businessName),
    shortName: shortBusinessName(businessName),
    legalName: businessName,
    entityType: row.entity_type ?? mergedBase.entityType,
    gstin: row.gstin ?? mergedBase.gstin,
    pan: row.pan ?? mergedBase.pan,
    city: row.city ?? mergedBase.city,
    state: row.state ?? mergedBase.state,
    pincode: row.pin_code ?? mergedBase.pincode,
    bankAccounts,
    ca,
    docs: resolvedDocs,
    consents,
    contactActivity,
    cashBridge,
    ownerEmail: mergedBase.ownerEmail || (role === 'sme' ? appUser.email ?? undefined : undefined),
    isDemo: false,
    createdAt: row.created_at ?? mergedBase.createdAt,
  };
}

export async function loadAppData(appUser: DbProfile): Promise<AppDataBundle> {
  const role = appUser.role;
  const bankLenderId =
    role === 'bank' ? resolveLenderIdForBank(appUser.org_name || appUser.full_name || 'Bank Partner', appUser.email ?? '') : null;

  const plansRes = await supabase.from('insurance_plans').select('*').order('created_at', { ascending: true });
  const insurancePlans = !plansRes.error && plansRes.data ? (plansRes.data as DbInsurancePlan[]).map(mapPlanRow) : [];
  const publishedInsurancePlans: Record<string, boolean> = {};
  insurancePlans.forEach((plan) => {
    publishedInsurancePlans[plan.id] = plan.publishedByDefault !== false;
  });

  const profiles: Record<string, Profile> = {};
  const chainEvents: Record<string, ChainEvent[]> = {};
  let activeProfileId = '';

  if (role === 'gov') {
    // Government / Registry Verifier: all offline collateral documents joined with business info.
    const docsRes = await supabase
      .from('locker_documents')
      .select('*')
      .eq('category', 'offline_collateral')
      .order('created_at', { ascending: false });
    if (docsRes.error) throw new Error(`Could not load registry documents: ${docsRes.error.message}`);
    const docRows = (docsRes.data ?? []) as DbLockerDocument[];
    const lockerIds = Array.from(new Set(docRows.map((doc) => doc.locker_id)));
    const lockerInfo = new Map<string, Partial<DbLockerRow>>();
    if (lockerIds.length > 0) {
      const lockersRes = await supabase.from('sme_lockers').select('*').in('id', lockerIds);
      if (!lockersRes.error && lockersRes.data) {
        (lockersRes.data as DbLockerRow[]).forEach((row) => lockerInfo.set(row.id, row));
      }
    }
    const grouped = groupBy(docRows);
    for (const [lockerId, rows] of grouped.entries()) {
      const info = lockerInfo.get(lockerId);
      const businessName = info?.business_name || `Business ${lockerId.slice(0, 8)}`;
      const created = new Date(info?.created_at ?? rows[rows.length - 1]?.created_at ?? Date.now());
      const base = buildBlankBusinessProfile({
        id: lockerId,
        name: businessName,
        gstin: info?.gstin ?? '',
        pan: info?.pan ?? '',
        entityType: info?.entity_type ?? 'SME',
        pincode: info?.pin_code ?? '',
        city: info?.city ?? '—',
        state: info?.state ?? '—',
        addressLine: '',
        ifsc: info?.ifsc_code ?? '',
        bankName: info?.bank_name ?? 'Bank',
        branch: 'Primary branch',
        now: Number.isNaN(created.getTime()) ? new Date() : created,
      });
      const caEmail = (info?.assigned_ca_email ?? '').trim().toLowerCase();
      profiles[lockerId] = {
        ...base,
        ca: caEmail ? { ...base.ca, email: caEmail, name: 'Assigned CA', firm: 'Chartered Accountant', phone: '' } : { name: 'CA not assigned', firm: '—', email: '', phone: '' },
        docs: rows.map(mapDocumentRow),
        consents: [],
        contactActivity: [],
        isDemo: false,
      };
      chainEvents[lockerId] = [];
    }
    activeProfileId = Object.keys(profiles)[0] ?? '';
  } else {
    let lockerQuery = supabase.from('sme_lockers').select('*').order('created_at', { ascending: true });
    if (role === 'sme') lockerQuery = lockerQuery.eq('owner_id', appUser.id);
    const lockersRes = await lockerQuery;
    if (lockersRes.error) throw new Error(`Could not load lockers: ${lockersRes.error.message}`);
    const lockerRows = (lockersRes.data ?? []) as DbLockerRow[];
    const lockerIds = lockerRows.map((row) => row.id);
    const side = await loadSideData(lockerIds, appUser.id);
    for (const row of lockerRows) {
      profiles[row.id] = await mapLockerRowToProfile(row, side, appUser, role, bankLenderId);
      chainEvents[row.id] = safeArray(side.chainByLocker.get(row.id));
    }
    activeProfileId = lockerIds[0] ?? '';
  }

  return {
    profiles,
    activeProfileId,
    activeLenderId: bankLenderId ?? 'hdfc',
    insurancePlans,
    publishedInsurancePlans,
    chainEvents,
  };
}

/* ------------------------------------------------------------------ */
/* Lockers                                                             */
/* ------------------------------------------------------------------ */

export interface InsertLockerInput {
  id: string;
  ownerId: string;
  businessName: string;
  gstin: string;
  pan: string;
  entityType: string;
  pinCode: string;
  city: string;
  state: string;
  bankName: string;
  ifscCode: string;
  assignedCaEmail: string | null;
  vaultData: Record<string, unknown>;
  readinessScore: number;
}

export async function insertLockerRow(input: InsertLockerInput): Promise<DbLockerRow> {
  const nowIso = new Date().toISOString();
  const base = {
    owner_id: input.ownerId,
    business_name: input.businessName,
    gstin: input.gstin,
    pan: input.pan,
    entity_type: input.entityType,
    pin_code: input.pinCode,
    city: input.city,
    state: input.state,
    bank_name: input.bankName,
    ifsc_code: input.ifscCode,
    assigned_ca_email: input.assignedCaEmail,
    vault_data: input.vaultData,
    readiness_score: input.readinessScore,
    updated_at: nowIso,
  };
  let res = await supabase
    .from('sme_lockers')
    .insert({ id: input.id, ...base })
    .select('*')
    .single();
  if (res.error && /'id'|id column|null value in column "id"/i.test(res.error.message)) {
    res = await supabase.from('sme_lockers').insert(base).select('*').single();
  }
  if (res.error) throw new Error(res.error.message);
  return res.data as DbLockerRow;
}

export async function saveLockerVault(lockerId: string, profile: Profile): Promise<{ readinessScore: number }> {
  const readinessScore = computeAnalytics(profile, new Date()).score.total;
  const { error } = await supabase
    .from('sme_lockers')
    .update({
      vault_data: {
        schema: 'sme-credit-locker.vault.v1',
        profile: stripProfileForVault(profile),
        savedAt: new Date().toISOString(),
      },
      readiness_score: readinessScore,
      updated_at: new Date().toISOString(),
    })
    .eq('id', lockerId);
  if (error) throw new Error(`Could not save locker: ${error.message}`);
  return { readinessScore };
}

export async function updateAssignedCaEmailRow(lockerId: string, email: string | null): Promise<void> {
  const { error } = await supabase
    .from('sme_lockers')
    .update({ assigned_ca_email: email && email.trim() ? email.trim().toLowerCase() : null, updated_at: new Date().toISOString() })
    .eq('id', lockerId);
  if (error) throw new Error(`Could not update assigned CA email: ${error.message}`);
}

export async function updateLockerColumns(
  lockerId: string,
  patch: Partial<
    Pick<
      DbLockerRow,
      'business_name' | 'gstin' | 'pan' | 'entity_type' | 'pin_code' | 'city' | 'state' | 'bank_name' | 'ifsc_code'
    >
  >,
): Promise<void> {
  if (Object.keys(patch).length === 0) return;
  const { error } = await supabase
    .from('sme_lockers')
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq('id', lockerId);
  if (error) throw new Error(`Could not update locker details: ${error.message}`);
}

export async function fetchOwnerEmailForLocker(lockerId: string): Promise<string | null> {
  try {
    const lockerRes = await supabase.from('sme_lockers').select('owner_id').eq('id', lockerId).maybeSingle();
    const ownerId = (lockerRes.data as { owner_id?: string } | null)?.owner_id;
    if (!ownerId) return null;
    const profileRes = await supabase.from('profiles').select('email, dmail_handle').eq('id', ownerId).maybeSingle();
    const profileRow = profileRes.data as { email?: string; dmail_handle?: string | null } | null;
    return profileRow?.dmail_handle || profileRow?.email || null;
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ */
/* Documents & Storage                                                 */
/* ------------------------------------------------------------------ */

export function safeStorageFileName(fileName: string): string {
  const cleaned = fileName.replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^_+/, '');
  return (cleaned || 'document.bin').slice(-120);
}

export function buildStoragePath(lockerId: string, category: DocumentBucketCategory, fileName: string): string {
  return `${lockerId}/${category}/${Date.now()}_${safeStorageFileName(fileName)}`;
}

export async function uploadDocumentToStorage(
  lockerId: string,
  category: DocumentBucketCategory,
  file: Blob,
  fileName: string,
  mimeType: string,
): Promise<string> {
  const storagePath = buildStoragePath(lockerId, category, fileName);
  const { error } = await supabase.storage.from('credit-documents').upload(storagePath, file, {
    contentType: mimeType || 'application/octet-stream',
    upsert: false,
  });
  if (error) throw new Error(`File upload failed: ${error.message}`);
  return storagePath;
}

export interface InsertDocumentInput {
  lockerId: string;
  category: DocumentBucketCategory;
  docType: string;
  fileName: string;
  storagePath: string;
  fileSize: number;
  sha256: string;
  uploadedBy: string;
  parsedSummary: Record<string, unknown>;
}

function safeDocTypeForBucket(category: DocumentBucketCategory): string {
  switch (category) {
    case 'offline_collateral':
      return 'Land Patta / Title Deed';
    case 'insurance':
      return 'Insurance Policy';
    case 'cash_book':
      return 'Bank Statement';
    case 'digital_vault':
    default:
      return 'Balance Sheet & P&L';
  }
}

export async function insertDocumentRow(input: InsertDocumentInput): Promise<DbLockerDocument> {
  const base = {
    locker_id: input.lockerId,
    category: input.category,
    file_name: input.fileName,
    storage_path: input.storagePath,
    file_size: input.fileSize,
    sha256_hash: input.sha256,
    uploaded_by: input.uploadedBy,
    parsed_summary: input.parsedSummary,
    gov_status: input.category === 'offline_collateral' ? 'pending' : 'not_required',
  };
  const candidates: Array<Record<string, unknown>> = [
    { ...base, doc_type: input.docType },
    base,
    { ...base, doc_type: safeDocTypeForBucket(input.category) },
  ];
  let lastError = 'Could not save document metadata.';
  for (const payload of candidates) {
    const { data, error } = await supabase.from('locker_documents').insert(payload).select('*').single();
    if (!error && data) return data as DbLockerDocument;
    lastError = error?.message ?? lastError;
    const code = (error as { code?: string } | null)?.code ?? '';
    const retryable =
      code === '23502' || code === '23514' || code === 'PGRST204' || /doc_type|column|constraint|null value/i.test(lastError);
    if (!retryable) break;
  }
  throw new Error(`Could not save document metadata: ${lastError}`);
}

export async function deleteDocumentsByType(
  lockerId: string,
  docType: string,
  options: { category?: DocumentBucketCategory } = {},
): Promise<void> {
  let query = supabase.from('locker_documents').select('id, storage_path').eq('locker_id', lockerId).eq('doc_type', docType);
  if (options.category) query = query.eq('category', options.category);
  const existing = await query;
  if (existing.error || !existing.data || existing.data.length === 0) return;
  const rows = existing.data as Array<{ id: string; storage_path: string | null }>;
  const ids = rows.map((row) => row.id);
  const paths = rows.map((row) => row.storage_path).filter((path): path is string => Boolean(path));
  const del = await supabase.from('locker_documents').delete().in('id', ids);
  if (del.error) {
    console.warn('[documents] Could not delete previous document rows', del.error.message);
  }
  if (paths.length > 0) {
    const removed = await supabase.storage.from('credit-documents').remove(paths);
    if (removed.error) console.warn('[storage] Could not remove previous objects', removed.error.message);
  }
}

export async function deleteDocumentRowsByIds(ids: string[], storagePaths: string[]): Promise<void> {
  if (ids.length > 0) {
    const del = await supabase.from('locker_documents').delete().in('id', ids);
    if (del.error) console.warn('[documents] Could not delete document rows', del.error.message);
  }
  const paths = storagePaths.filter(Boolean);
  if (paths.length > 0) {
    const removed = await supabase.storage.from('credit-documents').remove(paths);
    if (removed.error) console.warn('[storage] Could not remove objects', removed.error.message);
  }
}

export async function updateDocumentGovStatus(
  docId: string,
  patch: {
    gov_status: 'pending' | 'verified' | 'rejected' | 'not_required';
    gov_verified_by: string | null;
    gov_verified_at: string | null;
    gov_notes: string | null;
  },
): Promise<DbLockerDocument> {
  const { data, error } = await supabase
    .from('locker_documents')
    .update(patch)
    .eq('id', docId)
    .select('*')
    .single();
  if (error) throw new Error(`Could not update registry verification: ${error.message}`);
  return data as DbLockerDocument;
}

export async function createSignedDocumentUrl(storagePath: string, expiresIn = 300): Promise<string> {
  const { data, error } = await supabase.storage.from('credit-documents').createSignedUrl(storagePath, expiresIn);
  if (error || !data?.signedUrl) {
    throw new Error(error?.message || 'Could not create a signed download link.');
  }
  return data.signedUrl;
}

export async function openSignedDocument(storagePath: string): Promise<void> {
  if (!storagePath) throw new Error('No stored file is attached to this record.');
  const url = await createSignedDocumentUrl(storagePath, 300);
  // Use an anchor click rather than window.open so async signed-URL creation is not popup-blocked.
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.target = '_blank';
  anchor.rel = 'noopener noreferrer';
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  window.setTimeout(() => anchor.remove(), 1000);
}

export async function fetchDocumentBytes(storagePath: string): Promise<ArrayBuffer> {
  const url = await createSignedDocumentUrl(storagePath, 300);
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Could not download the stored file (HTTP ${response.status}).`);
  return response.arrayBuffer();
}

/* ------------------------------------------------------------------ */
/* Consents                                                            */
/* ------------------------------------------------------------------ */

export interface InsertConsentInput {
  lockerId: string;
  lenderName: string;
  lenderEmail: string;
  scopes: ConsentScopeId[];
  validityDays: number;
  grantedBy: string;
}

export async function insertConsentRow(input: InsertConsentInput): Promise<DbLenderConsent> {
  const createdAt = new Date();
  const expiresAt = new Date(createdAt.getTime() + Math.max(1, input.validityDays) * 24 * 3600 * 1000).toISOString();
  const base = {
    locker_id: input.lockerId,
    lender_name: input.lenderName.trim(),
    lender_email: input.lenderEmail.trim().toLowerCase(),
    scopes: input.scopes,
    expires_at: expiresAt,
    status: 'active',
  };
  let res = await supabase
    .from('lender_consents')
    .insert({ ...base, granted_by: input.grantedBy })
    .select('*')
    .single();
  if (res.error && /granted_by/i.test(res.error.message)) {
    res = await supabase.from('lender_consents').insert(base).select('*').single();
  }
  if (res.error) throw new Error(res.error.message);
  return res.data as DbLenderConsent;
}

export async function revokeConsentRow(consentId: string): Promise<DbLenderConsent> {
  const { data, error } = await supabase
    .from('lender_consents')
    .update({ status: 'revoked', revoked_at: new Date().toISOString() })
    .eq('id', consentId)
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return data as DbLenderConsent;
}

/* ------------------------------------------------------------------ */
/* Messages                                                            */
/* ------------------------------------------------------------------ */

export interface InsertMessageInput {
  lockerId: string;
  senderId: string;
  senderRole: DbRole;
  recipientRole: 'sme' | 'ca' | 'bank';
  recipientDmail: string | null;
  subject: string;
  body: string;
  messageHash: string;
  messageType: string;
}

export async function insertMessageRow(input: InsertMessageInput): Promise<DbLockerMessage> {
  const base: Record<string, unknown> = {
    locker_id: input.lockerId,
    sender_id: input.senderId,
    sender_role: input.senderRole,
    recipient_dmail: input.recipientDmail,
    subject: input.subject,
    body: input.body,
    message_hash: input.messageHash,
  };
  const messageTypes: Array<string | null> = [input.messageType, 'message', 'query', null];
  const recipientRoles: Array<string | null> = [input.recipientRole, null];
  const statuses: Array<string | null> = [null, 'sent', 'unread', 'delivered'];
  const candidates: Array<Record<string, unknown>> = [];
  for (const messageType of messageTypes) {
    for (const recipientRole of recipientRoles) {
      for (const status of statuses) {
        const payload: Record<string, unknown> = { ...base };
        if (messageType) payload.message_type = messageType;
        if (recipientRole) payload.recipient_role = recipientRole;
        if (status) payload.status = status;
        candidates.push(payload);
      }
    }
  }
  let lastError = 'Could not send message.';
  for (const payload of candidates) {
    const { data, error } = await supabase.from('locker_messages').insert(payload).select('*').single();
    if (!error && data) return data as DbLockerMessage;
    lastError = error?.message ?? lastError;
    const code = (error as { code?: string } | null)?.code ?? '';
    const retryable =
      code === '23502' ||
      code === '23514' ||
      code === 'PGRST204' ||
      /column|constraint|message_type|recipient_role|status|null value/i.test(lastError);
    if (!retryable) break;
  }
  throw new Error(lastError);
}

/* ------------------------------------------------------------------ */
/* Insurance plans                                                     */
/* ------------------------------------------------------------------ */

export async function updateInsurancePlanPublished(planId: string, published: boolean): Promise<DbInsurancePlan> {
  const { data, error } = await supabase
    .from('insurance_plans')
    .update({ is_published: published })
    .eq('id', planId)
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return data as DbInsurancePlan;
}

export interface NewInsurancePlanInput {
  insurerName: string;
  planName: string;
  coverType: InsuranceCoverType;
  insurerType: 'psu' | 'private' | 'bank_recommended';
  maxCoverLakhs: number;
}

export async function insertInsurancePlanRow(input: NewInsurancePlanInput): Promise<DbInsurancePlan> {
  const base = {
    insurer_name: input.insurerName.trim(),
    plan_name: input.planName.trim(),
    cover_type: input.coverType,
    max_cover_lakhs: input.maxCoverLakhs,
    is_published: true,
  };
  const typeCandidates: Array<string | null> =
    input.insurerType === 'psu'
      ? ['psu', 'PSU', 'Public', 'Government', 'public_sector', null]
      : input.insurerType === 'private'
        ? ['private', 'Private', 'PRIVATE', 'general', null]
        : ['bank_recommended', 'Bank-Recommended', 'bank', 'Bank', 'recommended', 'private', null];
  const generatedId =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : makeId('plan');
  let lastError = 'Could not publish the insurer plan.';
  for (const insurerType of typeCandidates) {
    for (const includeId of [false, true]) {
      const payload: Record<string, unknown> = { ...base };
      if (insurerType) payload.insurer_type = insurerType;
      if (includeId) payload.id = generatedId;
      const res = await supabase.from('insurance_plans').insert(payload).select('*').single();
      if (!res.error && res.data) return res.data as DbInsurancePlan;
      lastError = res.error?.message ?? lastError;
      const code = (res.error as { code?: string } | null)?.code ?? '';
      const retryable =
        code === '23502' ||
        code === '23514' ||
        code === '23505' ||
        code === 'PGRST204' ||
        /insurer_type|'id'|id column|null value|constraint|column/i.test(lastError);
      if (!retryable) throw new Error(lastError);
      if (!/id/i.test(lastError) && includeId) break;
    }
  }
  throw new Error(lastError);
}

/* ------------------------------------------------------------------ */
/* Tamper-proof audit hash chain                                       */
/* ------------------------------------------------------------------ */

const chainQueues = new Map<string, Promise<unknown>>();

export async function logChainEvent(
  lockerId: string,
  actorId: string | null,
  actorRole: string,
  eventType: string,
  payload: Record<string, unknown>,
  metadata: Record<string, unknown> = {},
): Promise<ChainEvent | null> {
  const previous = chainQueues.get(lockerId) ?? Promise.resolve();
  const run = previous
    .catch(() => undefined)
    .then(async () => {
      try {
        const latest = await supabase
          .from('mirror_chain_events')
          .select('chain_hash')
          .eq('locker_id', lockerId)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();
        const prevHash = (latest.data?.chain_hash as string | undefined) ?? 'GENESIS';
        const isoTimestamp = new Date().toISOString();
        const payloadJson = JSON.stringify(payload ?? {});
        const payloadHash = await sha256Hex(payloadJson);
        const chainHash = await sha256Hex(`${prevHash}|${eventType}|${payloadHash}|${isoTimestamp}`);
        // Store the exact timestamp string used in the hash: PostgreSQL returns timestamptz
        // in a slightly different textual format, so verification reads this field.
        const enrichedMetadata: Record<string, unknown> = { ...metadata, payload, payloadJson, timestamp: isoTimestamp };
        const { data, error } = await supabase
          .from('mirror_chain_events')
          .insert({
            locker_id: lockerId,
            actor_id: actorId,
            actor_role: actorRole,
            event_type: eventType,
            metadata: enrichedMetadata,
            payload_hash: payloadHash,
            prev_hash: prevHash,
            chain_hash: chainHash,
            created_at: isoTimestamp,
          })
          .select('*')
          .single();
        if (error) throw error;
        return mapChainRow(data as DbChainRow);
      } catch (error) {
        console.warn('[audit-chain] Could not append event', eventType, error);
        return null;
      }
    });
  chainQueues.set(lockerId, run);
  return run as Promise<ChainEvent | null>;
}

export interface ChainVerificationResult {
  valid: boolean;
  checked: number;
  brokenAtId?: string;
  brokenAtIndex?: number;
  reason?: string;
}

export async function verifyChainIntegrity(events: ChainEvent[]): Promise<ChainVerificationResult> {
  const ordered = [...events].sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
  let prev = 'GENESIS';
  for (let index = 0; index < ordered.length; index += 1) {
    const event = ordered[index];
    if (event.prevHash !== prev) {
      return {
        valid: false,
        checked: index,
        brokenAtId: event.id,
        brokenAtIndex: index,
        reason: 'Previous-hash link mismatch',
      };
    }
    const hashTimestamp =
      event.metadata && typeof event.metadata.timestamp === 'string' ? event.metadata.timestamp : event.createdAt;
    const expectedChain = await sha256Hex(`${event.prevHash}|${event.eventType}|${event.payloadHash}|${hashTimestamp}`);
    if (expectedChain !== event.chainHash) {
      return {
        valid: false,
        checked: index,
        brokenAtId: event.id,
        brokenAtIndex: index,
        reason: 'Chain hash mismatch',
      };
    }
    const payloadJson = event.metadata && typeof event.metadata.payloadJson === 'string' ? event.metadata.payloadJson : null;
    if (payloadJson) {
      const expectedPayload = await sha256Hex(payloadJson);
      if (expectedPayload !== event.payloadHash) {
        return {
          valid: false,
          checked: index,
          brokenAtId: event.id,
          brokenAtIndex: index,
          reason: 'Payload hash mismatch',
        };
      }
    }
    prev = event.chainHash;
  }
  return { valid: true, checked: ordered.length };
}

/* ------------------------------------------------------------------ */
/* Reverse Loan Auction (public.loan_rfqs, public.lender_bids)         */
/* ------------------------------------------------------------------ */

export interface DbLoanRfq {
  id: string;
  locker_id: string;
  owner_id: string;
  anonymous_code: string;
  facility_type: string;
  requested_amount_lakhs: number;
  tenure_months: number;
  sector: string;
  state: string;
  anonymized_metrics: Record<string, unknown> | null;
  status: string;
  winning_bid_id: string | null;
  created_at: string;
  expires_at: string | null;
}

export interface DbLenderBid {
  id: string;
  rfq_id: string;
  banker_id: string | null;
  lender_name: string;
  lender_email: string;
  offered_amount_lakhs: number;
  roi_pct: number;
  processing_fee_pct: number;
  margin_pct: number;
  sanction_days: number;
  collateral_required: boolean;
  notes: string | null;
  status: string;
  created_at: string;
}

export function mapLoanRfqRow(row: DbLoanRfq): LoanRfq {
  const raw = row.anonymized_metrics;
  const metrics = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const num = (key: string): number => {
    const value = Number(metrics[key]);
    return Number.isFinite(value) ? value : 0;
  };
  const nayakLimit = num('nayak_limit_lakhs');
  return {
    id: row.id,
    lockerId: row.locker_id,
    ownerId: row.owner_id,
    anonymousCode: row.anonymous_code,
    facilityType: row.facility_type,
    requestedAmountLakhs: Number(row.requested_amount_lakhs) || 0,
    tenureMonths: Number(row.tenure_months) || 0,
    sector: row.sector || '—',
    state: row.state || '—',
    anonymizedMetrics: {
      readiness_score: num('readiness_score'),
      annual_gst_turnover_lakhs: num('annual_gst_turnover_lakhs'),
      nayak_limit_lakhs: nayakLimit,
      collateral_value_lakhs: num('collateral_value_lakhs'),
      gov_verified_docs_count: num('gov_verified_docs_count'),
      ca_udin_count: num('ca_udin_count'),
      cheque_bounces: num('cheque_bounces'),
      cash_compliance_clean: Boolean(metrics.cash_compliance_clean),
      latest_chain_hash: typeof metrics.latest_chain_hash === 'string' ? metrics.latest_chain_hash : 'GENESIS',
      nayak_eligible:
        metrics.nayak_eligible === undefined ? nayakLimit > 0 && nayakLimit <= 500 : Boolean(metrics.nayak_eligible),
    },
    status: row.status || 'open',
    winningBidId: row.winning_bid_id ?? undefined,
    createdAt: row.created_at,
    expiresAt: row.expires_at ?? undefined,
  };
}

export function mapLenderBidRow(row: DbLenderBid): LenderBid {
  const decoded = decodeBidNotes(row.notes);
  return {
    id: row.id,
    rfqId: row.rfq_id,
    bankerId: row.banker_id ?? undefined,
    lenderName: row.lender_name || 'Bank Partner',
    lenderEmail: row.lender_email || '',
    offeredAmountLakhs: Number(row.offered_amount_lakhs) || 0,
    roiPct: Number(row.roi_pct) || 0,
    processingFeePct: Number(row.processing_fee_pct) || 0,
    marginPct: Number(row.margin_pct) || 0,
    sanctionDays: Number(row.sanction_days) || 0,
    collateralRequired: Boolean(row.collateral_required),
    insuranceCover: decoded.insuranceCover,
    remarks: decoded.remarks,
    status: row.status || 'pending',
    createdAt: row.created_at,
  };
}

export async function fetchOwnerLoanRfqs(ownerId: string): Promise<LoanRfq[]> {
  const { data, error } = await supabase
    .from('loan_rfqs')
    .select('*')
    .eq('owner_id', ownerId)
    .order('created_at', { ascending: false });
  if (error) throw new Error(`Could not load loan auctions: ${error.message}`);
  return ((data ?? []) as DbLoanRfq[]).map(mapLoanRfqRow);
}

export async function fetchOpenLoanRfqs(): Promise<LoanRfq[]> {
  const { data, error } = await supabase
    .from('loan_rfqs')
    .select('*')
    .eq('status', 'open')
    .order('created_at', { ascending: false });
  if (error) throw new Error(`Could not load open auctions: ${error.message}`);
  const nowMs = Date.now();
  return ((data ?? []) as DbLoanRfq[])
    .map(mapLoanRfqRow)
    .filter((rfq) => !rfq.expiresAt || new Date(rfq.expiresAt).getTime() > nowMs);
}

export async function fetchLoanRfqsByLocker(lockerId: string): Promise<LoanRfq[]> {
  const { data, error } = await supabase
    .from('loan_rfqs')
    .select('*')
    .eq('locker_id', lockerId)
    .order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  return ((data ?? []) as DbLoanRfq[]).map(mapLoanRfqRow);
}

export async function fetchLoanRfqsByIds(ids: string[]): Promise<LoanRfq[]> {
  if (ids.length === 0) return [];
  const { data, error } = await supabase.from('loan_rfqs').select('*').in('id', ids);
  if (error) return [];
  return ((data ?? []) as DbLoanRfq[]).map(mapLoanRfqRow);
}

export async function fetchLenderBidsForRfqs(rfqIds: string[]): Promise<LenderBid[]> {
  if (rfqIds.length === 0) return [];
  const { data, error } = await supabase
    .from('lender_bids')
    .select('*')
    .in('rfq_id', rfqIds)
    .order('created_at', { ascending: false });
  if (error) throw new Error(`Could not load bids: ${error.message}`);
  return ((data ?? []) as DbLenderBid[]).map(mapLenderBidRow);
}

export async function fetchMyLenderBids(bankerId: string): Promise<LenderBid[]> {
  const { data, error } = await supabase
    .from('lender_bids')
    .select('*')
    .eq('banker_id', bankerId)
    .order('created_at', { ascending: false });
  if (error) throw new Error(`Could not load your bids: ${error.message}`);
  return ((data ?? []) as DbLenderBid[]).map(mapLenderBidRow);
}

export interface InsertLoanRfqInput {
  lockerId: string;
  ownerId: string;
  anonymousCode: string;
  facilityType: string;
  requestedAmountLakhs: number;
  tenureMonths: number;
  sector: string;
  state: string;
  anonymizedMetrics: AnonymizedAuctionMetrics;
  expiresAt: string;
}

export async function insertLoanRfqRow(input: InsertLoanRfqInput): Promise<LoanRfq> {
  const base = {
    locker_id: input.lockerId,
    owner_id: input.ownerId,
    anonymous_code: input.anonymousCode,
    facility_type: input.facilityType,
    requested_amount_lakhs: input.requestedAmountLakhs,
    tenure_months: input.tenureMonths,
    sector: input.sector,
    state: input.state,
    anonymized_metrics: input.anonymizedMetrics,
    status: 'open',
    expires_at: input.expiresAt,
  };
  let res = await supabase.from('loan_rfqs').insert(base).select('*').single();
  if (res.error && /'id'|id column|null value in column "id"/i.test(res.error.message)) {
    const id =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : makeId('rfq');
    res = await supabase.from('loan_rfqs').insert({ id, ...base }).select('*').single();
  }
  if (res.error) throw new Error(res.error.message);
  return mapLoanRfqRow(res.data as DbLoanRfq);
}

export async function cancelLoanRfqRow(rfqId: string): Promise<LoanRfq> {
  let res = await supabase
    .from('loan_rfqs')
    .update({ status: 'cancelled' })
    .eq('id', rfqId)
    .select('*')
    .single();
  if (res.error && ((res.error as { code?: string }).code === '23514' || /status/i.test(res.error.message))) {
    res = await supabase.from('loan_rfqs').update({ status: 'closed' }).eq('id', rfqId).select('*').single();
  }
  if (res.error) throw new Error(res.error.message);
  return mapLoanRfqRow(res.data as DbLoanRfq);
}

export async function awardLoanRfqRows(
  rfqId: string,
  winningBidId: string,
  otherBidIds: string[],
): Promise<LoanRfq> {
  const winRes = await supabase
    .from('lender_bids')
    .update({ status: 'accepted' })
    .eq('id', winningBidId)
    .select('*')
    .single();
  if (winRes.error) throw new Error(`Could not accept the winning bid: ${winRes.error.message}`);
  if (otherBidIds.length > 0) {
    const rejRes = await supabase.from('lender_bids').update({ status: 'rejected' }).in('id', otherBidIds);
    if (rejRes.error) throw new Error(`Could not reject the other bids: ${rejRes.error.message}`);
  }
  const rfqRes = await supabase
    .from('loan_rfqs')
    .update({ status: 'awarded', winning_bid_id: winningBidId })
    .eq('id', rfqId)
    .select('*')
    .single();
  if (rfqRes.error) throw new Error(`Could not mark the RFQ as awarded: ${rfqRes.error.message}`);
  return mapLoanRfqRow(rfqRes.data as DbLoanRfq);
}

export interface InsertLenderBidInput {
  rfqId: string;
  bankerId: string;
  lenderName: string;
  lenderEmail: string;
  offeredAmountLakhs: number;
  roiPct: number;
  processingFeePct: number;
  marginPct: number;
  sanctionDays: number;
  collateralRequired: boolean;
  notes: string;
}

export async function insertLenderBidRow(input: InsertLenderBidInput): Promise<LenderBid> {
  const base = {
    rfq_id: input.rfqId,
    banker_id: input.bankerId,
    lender_name: input.lenderName,
    lender_email: input.lenderEmail,
    offered_amount_lakhs: input.offeredAmountLakhs,
    roi_pct: input.roiPct,
    processing_fee_pct: input.processingFeePct,
    margin_pct: input.marginPct,
    sanction_days: input.sanctionDays,
    collateral_required: input.collateralRequired,
    notes: input.notes,
  };
  const statuses: Array<string | null> = ['pending', null, 'submitted'];
  const generatedId =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : makeId('bid');
  let lastError = 'Could not submit the bid.';
  for (const status of statuses) {
    for (const includeId of [false, true]) {
      const payload: Record<string, unknown> = { ...base };
      if (status) payload.status = status;
      if (includeId) payload.id = generatedId;
      const res = await supabase.from('lender_bids').insert(payload).select('*').single();
      if (!res.error && res.data) return mapLenderBidRow(res.data as DbLenderBid);
      lastError = res.error?.message ?? lastError;
      const code = (res.error as { code?: string } | null)?.code ?? '';
      const retryable =
        code === '23502' ||
        code === '23514' ||
        code === '23505' ||
        code === 'PGRST204' ||
        /status|column|constraint|null value|id/i.test(lastError);
      if (!retryable) throw new Error(lastError);
      if (!/id/i.test(lastError) && includeId) break;
    }
  }
  throw new Error(lastError);
}

/* ------------------------------------------------------------------ */
/* Zero-Trust QR Credit Passport (public.credit_passports)             */
/* ------------------------------------------------------------------ */

export interface DbCreditPassport {
  id: string;
  locker_id: string;
  owner_id: string;
  passport_code: string;
  business_display_name: string;
  masked_gstin: string;
  state: string;
  snapshot: Record<string, unknown> | null;
  is_active: boolean;
  expires_at: string;
  created_at: string;
  latest_chain_hash: string | null;
}

export function mapCreditPassportRow(row: DbCreditPassport): CreditPassport {
  let raw: Record<string, unknown> = {};
  if (row.snapshot && typeof row.snapshot === 'object') raw = row.snapshot;
  else if (typeof row.snapshot === 'string') {
    try {
      const parsed: unknown = JSON.parse(row.snapshot);
      if (parsed && typeof parsed === 'object') raw = parsed as Record<string, unknown>;
    } catch {
      raw = {};
    }
  }
  const latestHash =
    typeof raw.latest_chain_hash === 'string' && raw.latest_chain_hash
      ? raw.latest_chain_hash
      : row.latest_chain_hash || 'GENESIS';
  const snapshot: PassportSnapshot = {
    ...raw,
    readiness_score: Number(raw.readiness_score) || 0,
    turnover_band: typeof raw.turnover_band === 'string' ? raw.turnover_band : 'Not available',
    nayak_eligible: Boolean(raw.nayak_eligible),
    gov_verified_docs_count: Number(raw.gov_verified_docs_count) || 0,
    ca_udin_count: Number(raw.ca_udin_count) || 0,
    cheque_bounces: Number(raw.cheque_bounces) || 0,
    cash_compliance_status: typeof raw.cash_compliance_status === 'string' ? raw.cash_compliance_status : '—',
    latest_chain_hash: latestHash,
  };
  return {
    id: row.id,
    lockerId: row.locker_id,
    ownerId: row.owner_id,
    passportCode: row.passport_code,
    businessDisplayName: row.business_display_name,
    maskedGstin: row.masked_gstin,
    state: row.state,
    snapshot,
    isActive: Boolean(row.is_active),
    expiresAt: row.expires_at,
    createdAt: row.created_at,
    latestChainHash: row.latest_chain_hash || latestHash,
  };
}

export async function fetchActiveCreditPassportRow(lockerId: string): Promise<CreditPassport | null> {
  const { data, error } = await supabase
    .from('credit_passports')
    .select('*')
    .eq('locker_id', lockerId)
    .eq('is_active', true)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(`Could not load Credit Passport: ${error.message}`);
  return data ? mapCreditPassportRow(data as DbCreditPassport) : null;
}

export interface UpsertCreditPassportInput {
  lockerId: string;
  ownerId: string;
  passportCode: string;
  businessDisplayName: string;
  maskedGstin: string;
  state: string;
  snapshot: PassportSnapshot;
  latestChainHash: string;
  expiresAt: string;
}

export async function upsertCreditPassportRow(input: UpsertCreditPassportInput): Promise<CreditPassport> {
  const existingRes = await supabase
    .from('credit_passports')
    .select('*')
    .eq('locker_id', input.lockerId)
    .eq('is_active', true)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (existingRes.error) throw new Error(`Could not check existing Credit Passport: ${existingRes.error.message}`);
  const existing = existingRes.data as DbCreditPassport | null;
  const refreshFields = {
    business_display_name: input.businessDisplayName,
    masked_gstin: input.maskedGstin,
    state: input.state,
    snapshot: input.snapshot,
    is_active: true,
    expires_at: input.expiresAt,
    latest_chain_hash: input.latestChainHash,
  };
  if (existing) {
    const updated = await supabase
      .from('credit_passports')
      .update(refreshFields)
      .eq('id', existing.id)
      .select('*')
      .single();
    if (updated.error) throw new Error(`Could not refresh Credit Passport: ${updated.error.message}`);
    return mapCreditPassportRow(updated.data as DbCreditPassport);
  }
  const insertBase = {
    locker_id: input.lockerId,
    owner_id: input.ownerId,
    passport_code: input.passportCode,
    ...refreshFields,
  };
  let inserted = await supabase.from('credit_passports').insert(insertBase).select('*').single();
  if (inserted.error && /'id'|id column|null value in column "id"/i.test(inserted.error.message)) {
    const id =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : makeId('pass');
    inserted = await supabase.from('credit_passports').insert({ id, ...insertBase }).select('*').single();
  }
  if (inserted.error) throw new Error(`Could not issue Credit Passport: ${inserted.error.message}`);
  return mapCreditPassportRow(inserted.data as DbCreditPassport);
}

export async function revokeCreditPassportRow(passportId: string): Promise<CreditPassport> {
  const { data, error } = await supabase
    .from('credit_passports')
    .update({ is_active: false })
    .eq('id', passportId)
    .select('*')
    .single();
  if (error) throw new Error(`Could not revoke Credit Passport: ${error.message}`);
  return mapCreditPassportRow(data as DbCreditPassport);
}

export async function verifyCreditPassportRpc(query: string): Promise<unknown> {
  const { data, error } = await supabase.rpc('verify_credit_passport', { p_query: query });
  if (error) throw new Error(error.message || 'Could not verify the Credit Passport.');
  return data as unknown;
}

/* ------------------------------------------------------------------ */
/* Misc helpers                                                        */
/* ------------------------------------------------------------------ */

export function periodForCategory(category: DocCategory, now = new Date()): string {
  const periods = getPeriodLabels(now);
  switch (category) {
    case 'GSTR-1':
    case 'GSTR-3B':
      return periods.gstr;
    case 'ITR Acknowledgement':
    case 'ITR JSON':
      return periods.itr;
    case 'Balance Sheet & P&L':
    case 'Asset & Liability Statement':
      return periods.bs;
    case 'Udyam Registration':
      return periods.udyam;
    case 'Bank Statement':
      return periods.bank;
    case 'Land Patta / Title Deed':
    case 'Lease / Rent Agreement':
      return 'Registered';
    case 'Shop / Municipal Trade License':
    case 'Insurance Policy':
      return periods.fy;
  }
}
