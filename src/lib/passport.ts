import type { CreditPassport, PassportSnapshot, Profile, ProfileAnalytics } from '../types';
import { evaluateCashBridge } from './cashBridge';
import { computeWorkingCapital, resolveCmaState } from './cma';
import { randomHex } from './crypto';
import { round2 } from './format';

export function maskGstin(gstin: string): string {
  const clean = (gstin ?? '').toUpperCase().replace(/\s+/g, '');
  if (clean.length < 6) return '••••••••••••';
  return `${clean.slice(0, 2)}••••••••${clean.slice(-3)}`;
}

export function generatePassportCode(): string {
  return `SME-PASS-${randomHex(2).toUpperCase()}`;
}

export function turnoverBand(turnoverLakhs: number): string {
  if (!Number.isFinite(turnoverLakhs) || turnoverLakhs <= 0) return 'Not available';
  if (turnoverLakhs < 100) return 'Under ₹1 Cr';
  if (turnoverLakhs < 500) return '₹1–5 Cr';
  if (turnoverLakhs < 2500) return '₹5–25 Cr';
  if (turnoverLakhs < 10000) return '₹25–100 Cr';
  return '₹100 Cr+';
}

/** Build the sanitized, zero-PII snapshot stored in public.credit_passports.snapshot. */
export function buildPassportSnapshot(
  profile: Profile,
  analytics: ProfileAnalytics,
  latestChainHash: string,
  now: Date = new Date(),
): PassportSnapshot {
  const cashBridge = evaluateCashBridge(profile);
  const workingCapital = computeWorkingCapital(profile, resolveCmaState(profile, now), now);
  const nayakLimit = workingCapital.nayak.bankWorkingCapitalLakhs;
  const caUdinCount =
    (profile.caCertification ? 1 : 0) +
    profile.caBankCertificates.length +
    (profile.cma?.certified ? 1 : 0);
  const turnoverLakhs = round2(analytics.metrics.gstTurnover);
  return {
    readiness_score: analytics.score.total,
    turnover_band: turnoverBand(turnoverLakhs),
    nayak_eligible: nayakLimit > 0 && nayakLimit <= 500,
    gov_verified_docs_count: profile.docs.filter((doc) => doc.govVerified).length,
    ca_udin_count: caUdinCount,
    cheque_bounces: profile.financials.chequeBounces,
    cash_compliance_status: cashBridge.compliance.flags.length === 0 ? 'Clean' : `${cashBridge.compliance.flags.length} breach(es)`,
    latest_chain_hash: latestChainHash || 'GENESIS',
  };
}

export interface NormalizedVerification {
  valid: boolean;
  reason?: string;
  kind: 'passport' | 'chain_event' | 'unknown';
  passportCode?: string;
  businessDisplayName?: string;
  maskedGstin?: string;
  state?: string;
  snapshot: Record<string, unknown>;
  latestChainHash?: string;
  issuedAt?: string;
  expiresAt?: string;
  isActive?: boolean;
  eventType?: string;
  eventCreatedAt?: string;
  actorRole?: string;
  lockerId?: string;
  payloadHash?: string;
  prevHash?: string;
  raw: Record<string, unknown>;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (value && typeof value === 'object' && !Array.isArray(value)) return value as Record<string, unknown>;
  return null;
}

function toText(value: unknown): string {
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return '';
}

function parseSnapshot(value: unknown): Record<string, unknown> {
  if (typeof value === 'string') {
    try {
      const parsed: unknown = JSON.parse(value);
      return asRecord(parsed) ?? {};
    } catch {
      return {};
    }
  }
  return asRecord(value) ?? {};
}

/**
 * Normalise the JSON returned by supabase.rpc('verify_credit_passport', { p_query }) across
 * passport matches and raw Mirror Chain event-hash matches.
 */
export function normalizeVerificationResult(raw: unknown): NormalizedVerification {
  let candidate: unknown = raw;
  if (Array.isArray(candidate)) candidate = candidate[0];
  if (typeof candidate === 'string') {
    try {
      candidate = JSON.parse(candidate);
    } catch {
      candidate = null;
    }
  }
  const root = asRecord(candidate);
  if (!root) {
    return {
      valid: false,
      reason: 'No active Credit Passport or Audit Chain hash matched this entry.',
      kind: 'unknown',
      snapshot: {},
      raw: {},
    };
  }

  const layers: Record<string, unknown>[] = [root];
  const queue: Record<string, unknown>[] = [root];
  const seen = new Set<Record<string, unknown>>([root]);
  while (queue.length > 0) {
    const current = queue.shift();
    if (!current) continue;
    for (const key of ['passport', 'credit_passport', 'data', 'result', 'event', 'chain_event', 'chainEvent', 'record']) {
      const nested = current[key];
      const nestedRecord = asRecord(nested);
      if (nestedRecord && !seen.has(nestedRecord)) {
        seen.add(nestedRecord);
        layers.push(nestedRecord);
        queue.push(nestedRecord);
      }
      if (Array.isArray(nested)) {
        const first = asRecord(nested[0]);
        if (first && !seen.has(first)) {
          seen.add(first);
          layers.push(first);
          queue.push(first);
        }
      }
    }
  }
  const pick = (keys: string[]): unknown => {
    for (const layer of layers) {
      for (const key of keys) {
        const value = layer[key];
        if (value !== undefined && value !== null) return value;
      }
    }
    return undefined;
  };

  const rawValid = pick(['valid', 'is_valid', 'verified', 'ok', 'success']);
  const isActiveRaw = pick(['is_active', 'active']);
  const isActive = typeof isActiveRaw === 'boolean' ? isActiveRaw : undefined;
  let reason = toText(pick(['reason', 'message', 'error'])) || undefined;
  const expiresAt = toText(pick(['expires_at', 'expiry_date', 'valid_until'])) || undefined;
  const passportCode = toText(pick(['passport_code', 'code'])) || undefined;
  const eventType = toText(pick(['event_type', 'eventType'])) || undefined;
  let snapshot = parseSnapshot(pick(['snapshot', 'metrics', 'passport_snapshot', 'data_snapshot']));
  if (Object.keys(snapshot).length === 0) {
    const direct: Record<string, unknown> = {};
    for (const key of [
      'readiness_score',
      'turnover_band',
      'nayak_eligible',
      'gov_verified_docs_count',
      'ca_udin_count',
      'cheque_bounces',
      'cash_compliance_status',
      'latest_chain_hash',
    ]) {
      const value = pick([key]);
      if (value !== undefined) direct[key] = value;
    }
    if (Object.keys(direct).length > 0) snapshot = direct;
  }

  let valid: boolean;
  if (typeof rawValid === 'boolean') valid = rawValid;
  else if (typeof rawValid === 'string') valid = rawValid.toLowerCase() === 'true';
  else valid = Boolean(passportCode || eventType || Object.keys(snapshot).length > 0) && !reason;

  if (valid && isActive === false) {
    valid = false;
    reason = reason || 'This Credit Passport has been revoked by the SME.';
  }
  if (valid && expiresAt && new Date(expiresAt).getTime() <= Date.now()) {
    valid = false;
    reason = reason || 'This Credit Passport has expired. Ask the SME to generate a fresh passport.';
  }
  if (!valid && !reason) {
    reason = 'No active Credit Passport or Audit Chain hash matched this entry.';
  }

  const typeText = toText(pick(['type', 'kind', 'result_type', 'verification_type', 'match_type'])).toLowerCase();
  const hasChainOnlyFields = Boolean(eventType || pick(['payload_hash', 'prev_hash', 'event_type']));
  const kind: NormalizedVerification['kind'] =
    typeText.includes('chain') || typeText.includes('event') || typeText.includes('hash') || hasChainOnlyFields
      ? 'chain_event'
      : passportCode || Object.keys(snapshot).length > 0
        ? 'passport'
        : 'unknown';

  const latestChainHash =
    toText(pick(['latest_chain_hash', 'chain_hash', 'hash'])) ||
    (typeof snapshot.latest_chain_hash === 'string' ? snapshot.latest_chain_hash : undefined);

  return {
    valid,
    reason,
    kind,
    passportCode,
    businessDisplayName: toText(pick(['business_display_name', 'business_name', 'display_name', 'borrower_display_name'])) || undefined,
    maskedGstin: toText(pick(['masked_gstin', 'gstin_masked', 'gstin'])) || undefined,
    state: toText(pick(['state'])) || undefined,
    snapshot,
    latestChainHash,
    issuedAt: toText(pick(['issued_at', 'created_at', 'passport_created_at'])) || undefined,
    expiresAt,
    isActive,
    eventType,
    eventCreatedAt: toText(pick(['event_created_at', 'created_at', 'timestamp'])) || undefined,
    actorRole: toText(pick(['actor_role', 'role'])) || undefined,
    lockerId: toText(pick(['locker_id'])) || undefined,
    payloadHash: toText(pick(['payload_hash'])) || undefined,
    prevHash: toText(pick(['prev_hash'])) || undefined,
    raw: root,
  };
}

export function passportIsActive(passport: CreditPassport | null | undefined, now: Date = new Date()): boolean {
  if (!passport || !passport.isActive) return false;
  return new Date(passport.expiresAt).getTime() > now.getTime();
}
