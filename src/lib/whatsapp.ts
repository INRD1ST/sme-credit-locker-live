/**
 * Zero-PII WhatsApp passport sharing helpers.
 * The shared message intentionally contains NO business name, GSTIN, PAN, phone, email or documents —
 * only aggregate readiness, verification badges and the public /verify?code=... link.
 */

export interface PassportWhatsAppInput {
  readinessScore: number;
  govVerifiedCount: number;
  caUdinCount: number;
  chainSealed: boolean;
  passportCode?: string;
  origin?: string;
}

export function buildPassportVerifyUrl(passportCode: string, origin?: string): string {
  const base = (origin ?? (typeof window !== 'undefined' ? window.location.origin : 'https://sme.bom.ae')).replace(/\/+$/, '');
  const code = (passportCode ?? '').trim();
  return code ? `${base}/verify?code=${encodeURIComponent(code)}` : `${base}/verify`;
}

export function buildPassportShareMessage(input: PassportWhatsAppInput): string {
  const score = Math.max(0, Math.min(100, Math.round(Number.isFinite(input.readinessScore) ? input.readinessScore : 0)));
  const govOk = input.govVerifiedCount > 0;
  const caOk = input.caUdinCount > 0;
  const chainOk = Boolean(input.chainSealed);
  const badges = [
    `Gov-Verified Patta ${govOk ? '✓' : 'pending'}`,
    `CA UDIN ${caOk ? '✓' : 'pending'}`,
    `Mirror Chain ${chainOk ? 'Sealed ✓' : 'pending'}`,
  ].join(' · ');
  const verifyUrl = buildPassportVerifyUrl(input.passportCode ?? '', input.origin);
  return [
    '✅ SME Credit Passport — Zero-Trust verified snapshot',
    `Credit Readiness: ${score}/100`,
    `Verification badges: ${badges}`,
    `Verify live (no login, zero PII): ${verifyUrl}`,
  ].join('\n');
}

export function buildPassportWhatsAppUrl(input: PassportWhatsAppInput): string {
  return `https://wa.me/?text=${encodeURIComponent(buildPassportShareMessage(input))}`;
}

export function openWhatsAppShare(url: string): void {
  window.open(url, '_blank', 'noopener,noreferrer');
}
