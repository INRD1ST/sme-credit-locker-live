/**
 * Zero-key public APIs and official Indian Government validators / deep links:
 *  - Browser Geolocation + OpenStreetMap Nominatim reverse geocoding
 *  - open.er-api.com INR forex rates with cached / static fallback
 *  - Udyam Registration number validation (UDYAM-XX-00-0000000)
 *  - PAN 4th-character entity decoding + GSTIN embedded-PAN cross-check
 *  - CIN (Company Identification Number) decoder
 *  - State-aware land records (Bhulekh / Dharitree / Mahabhumi / Bhoomi / Patta Chitta / AnyROR / Loucha Pathap) & CERSAI / GST / MCA / Udyam links
 */

import { GST_STATE_CODES } from './indiaVerify';

/* ------------------------------------------------------------------ */
/* Shared state abbreviation maps                                      */
/* ------------------------------------------------------------------ */

export const STATE_ABBREVIATIONS: Record<string, string> = {
  AN: 'Andaman and Nicobar Islands',
  AP: 'Andhra Pradesh',
  AR: 'Arunachal Pradesh',
  AS: 'Assam',
  BR: 'Bihar',
  CH: 'Chandigarh',
  CG: 'Chhattisgarh',
  DD: 'Daman and Diu',
  DL: 'Delhi',
  DN: 'Dadra and Nagar Haveli and Daman and Diu',
  GA: 'Goa',
  GJ: 'Gujarat',
  HR: 'Haryana',
  HP: 'Himachal Pradesh',
  JK: 'Jammu and Kashmir',
  JH: 'Jharkhand',
  KA: 'Karnataka',
  KL: 'Kerala',
  LA: 'Ladakh',
  LD: 'Lakshadweep',
  MP: 'Madhya Pradesh',
  MH: 'Maharashtra',
  MN: 'Manipur',
  ML: 'Meghalaya',
  MZ: 'Mizoram',
  NL: 'Nagaland',
  OD: 'Odisha',
  PY: 'Puducherry',
  PB: 'Punjab',
  RJ: 'Rajasthan',
  SK: 'Sikkim',
  TN: 'Tamil Nadu',
  TS: 'Telangana',
  TG: 'Telangana',
  TR: 'Tripura',
  UP: 'Uttar Pradesh',
  UK: 'Uttarakhand',
  WB: 'West Bengal',
};

function normalizeToken(value: string): string {
  return value.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]/g, '');
}

/* ------------------------------------------------------------------ */
/* Official validator deep links                                       */
/* ------------------------------------------------------------------ */

export const UDYAM_VERIFY_URL = 'https://udyamregistration.gov.in/Udyam_Verify.aspx';
export const MCA_LOOKUP_URL = 'https://www.mca.gov.in/content/mca/global/en/mca/master-data/MDS.html';
export const CERSAI_PUBLIC_SEARCH_URL = 'https://www.cersai.org.in/CERSAI/PublicSearch';
export const GST_PORTAL_SEARCH_URL = 'https://services.gst.gov.in/services/searchtp';

/* ------------------------------------------------------------------ */
/* Udyam Registration validator                                        */
/* ------------------------------------------------------------------ */

export interface UdyamValidationResult {
  input: string;
  normalized: string;
  valid: boolean;
  formatValid: boolean;
  stateCode: string;
  stateName: string;
  stateCodeValid: boolean;
  districtCode: string;
  serial: string;
  reasons: string[];
  verifyUrl: string;
}

const UDYAM_FORMAT = /^UDYAM-([A-Z]{2})-(\d{2})-(\d{7})$/;

/** Validate Udyam Registration Number format UDYAM-XX-00-0000000 with official state code check. */
export function validateUdyam(input: string): UdyamValidationResult {
  const normalized = (input ?? '').trim().toUpperCase().replace(/\s+/g, '');
  const match = normalized.match(UDYAM_FORMAT);
  const reasons: string[] = [];
  const stateCode = match?.[1] ?? normalized.split('-')[1] ?? '';
  const stateName = STATE_ABBREVIATIONS[stateCode] ?? '';
  const stateCodeValid = Boolean(stateName);
  const formatValid = Boolean(match);
  if (!normalized) reasons.push('Enter the Udyam Registration Number (e.g. UDYAM-MH-03-0001234).');
  else {
    if (!formatValid) reasons.push('Expected format: UDYAM-XX-00-0000000 (UDYAM + 2-letter state code + 2-digit district + 7-digit number).');
    if (stateCode && !stateCodeValid) reasons.push(`"${stateCode}" is not a recognised Indian State / UT code.`);
  }
  return {
    input,
    normalized,
    valid: formatValid && stateCodeValid,
    formatValid,
    stateCode,
    stateName,
    stateCodeValid,
    districtCode: match?.[2] ?? '',
    serial: match?.[3] ?? '',
    reasons,
    verifyUrl: UDYAM_VERIFY_URL,
  };
}

/** Plain-language MSME / PSL / CGTMSE eligibility badge for a valid Udyam number. */
export function msmeEligibilityBadge(validUdyam: boolean): { label: string; detail: string } {
  if (!validUdyam) {
    return {
      label: 'Udyam not verified',
      detail: 'Add a valid Udyam number to display MSME Priority Sector Lending (PSL) and CGTMSE eligibility badges.',
    };
  }
  return {
    label: 'MSME · PSL eligible · CGTMSE',
    detail:
      'Valid Udyam registration — eligible for MSME Priority Sector Lending (PSL) classification and CGTMSE collateral-free guarantee cover, subject to the lender’s credit policy.',
  };
}

/* ------------------------------------------------------------------ */
/* PAN entity decoding & GSTIN cross-check                             */
/* ------------------------------------------------------------------ */

export interface PanDecodeResult {
  input: string;
  normalized: string;
  valid: boolean;
  entityCode: string;
  entityType: string;
  entityLabel: string;
  reasons: string[];
}

const PAN_ENTITY_MAP: Record<string, { type: string; label: string }> = {
  P: { type: 'individual', label: 'Proprietor / Individual' },
  C: { type: 'company', label: 'Company' },
  F: { type: 'firm', label: 'Partnership Firm / LLP' },
  H: { type: 'huf', label: 'Hindu Undivided Family (HUF)' },
  T: { type: 'trust', label: 'Trust' },
  A: { type: 'aop', label: 'Association of Persons (AOP)' },
  B: { type: 'boi', label: 'Body of Individuals (BOI)' },
  G: { type: 'government', label: 'Government Agency' },
  J: { type: 'artificial', label: 'Artificial Juridical Person' },
  L: { type: 'local', label: 'Local Authority' },
};

const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]$/;

/** Decode the 4th character of an Indian PAN into its entity type. */
export function decodePan(panInput: string): PanDecodeResult {
  const normalized = (panInput ?? '').trim().toUpperCase().replace(/\s+/g, '');
  const reasons: string[] = [];
  const validFormat = PAN_REGEX.test(normalized);
  if (!normalized) reasons.push('PAN is empty.');
  else if (!validFormat) reasons.push('PAN must be 10 characters in ABCDE1234F format.');
  const entityCode = normalized.length >= 4 ? normalized[3] : '';
  const entity = PAN_ENTITY_MAP[entityCode];
  if (validFormat && !entity) reasons.push(`4th character "${entityCode}" is not a standard PAN entity code.`);
  return {
    input: panInput,
    normalized,
    valid: validFormat && Boolean(entity),
    entityCode,
    entityType: entity?.type ?? 'unknown',
    entityLabel: entity?.label ?? 'Unknown entity type',
    reasons,
  };
}

const ENTITY_TYPE_TO_PAN_CODE: Record<string, string> = {
  proprietorship: 'P',
  partnership: 'F',
  llp: 'F',
  'pvt ltd': 'C',
  'private limited': 'C',
  'public ltd': 'C',
  'public limited': 'C',
  huf: 'H',
  trust: 'T',
  aop: 'A',
};

export interface PanGstinCrossCheck {
  pan: PanDecodeResult;
  gstinPan: string;
  panMatchesGstin: boolean;
  expectedEntityCode: string | null;
  expectedEntityLabel: string;
  entityMatchesPan: boolean;
  ok: boolean;
  reasons: string[];
}

/** Cross-check PAN entity type against the embedded PAN inside a GSTIN and the chosen business entity type. */
export function crossCheckPanGstinEntity(
  panInput: string,
  gstinInput: string,
  selectedEntityType: string,
): PanGstinCrossCheck {
  const pan = decodePan(panInput);
  const gstin = (gstinInput ?? '').trim().toUpperCase().replace(/\s+/g, '');
  const gstinPan = gstin.length >= 12 ? gstin.slice(2, 12) : '';
  const panMatchesGstin = Boolean(gstinPan && pan.normalized && gstinPan === pan.normalized);
  const entityKey = selectedEntityType.trim().toLowerCase();
  const expectedEntityCode = ENTITY_TYPE_TO_PAN_CODE[entityKey] ?? null;
  const expectedEntityLabel = expectedEntityCode
    ? PAN_ENTITY_MAP[expectedEntityCode]?.label ?? 'Unknown'
    : 'Any entity type';
  const entityMatchesPan = expectedEntityCode ? pan.entityCode === expectedEntityCode : true;
  const reasons: string[] = [];
  if (gstinPan && pan.normalized && !panMatchesGstin) {
    reasons.push(`PAN ${pan.normalized} does not match the embedded GSTIN PAN ${gstinPan}.`);
  }
  if (expectedEntityCode && pan.entityCode && !entityMatchesPan) {
    reasons.push(
      `Entity type "${selectedEntityType}" normally carries PAN 4th character "${expectedEntityCode}" (${expectedEntityLabel}), but the PAN has "${pan.entityCode}" (${pan.entityLabel}).`,
    );
  }
  return {
    pan,
    gstinPan,
    panMatchesGstin,
    expectedEntityCode,
    expectedEntityLabel,
    entityMatchesPan,
    ok: pan.valid && (!gstinPan || panMatchesGstin) && entityMatchesPan,
    reasons,
  };
}

/* ------------------------------------------------------------------ */
/* CIN decoder                                                         */
/* ------------------------------------------------------------------ */

const CIN_REGEX = /^([LU])(\d{5})([A-Z]{2})(\d{4})([A-Z]{3})(\d{6})$/;

const CIN_OWNERSHIP: Record<string, string> = {
  PLC: 'Public Limited Company',
  PTC: 'Private Limited Company',
  FLC: 'Public Financial Institution',
  FTC: 'Private Financial Institution',
  NPL: 'Not-for-Profit Company (Section 8)',
  NTC: 'Not-for-Profit Company',
  LLC: 'Limited Liability Company',
  GAP: 'General Association / Producer Company',
  GAT: 'General Association',
  ULL: 'Unlisted Public Company',
};

export interface CinDecodeResult {
  input: string;
  normalized: string;
  valid: boolean;
  formatValid: boolean;
  listingStatus: string;
  industryCode: string;
  stateCode: string;
  stateName: string;
  incorporationYear: number | null;
  ownershipCode: string;
  ownershipType: string;
  registrationNumber: string;
  reasons: string[];
  mcaUrl: string;
}

/** Decode a 21-character Indian Company Identification Number (CIN). */
export function decodeCin(input: string): CinDecodeResult {
  const normalized = (input ?? '').trim().toUpperCase().replace(/\s+/g, '');
  const match = normalized.match(CIN_REGEX);
  const reasons: string[] = [];
  if (!normalized) reasons.push('Enter the 21-character CIN from the MCA certificate.');
  else if (!match) {
    reasons.push('CIN must be 21 characters: L/U + 5-digit industry code + 2-letter state + 4-digit year + 3-letter ownership + 6-digit registration number.');
  }
  const listingCode = match?.[1] ?? '';
  const stateCode = match?.[3] ?? '';
  const stateName = STATE_ABBREVIATIONS[stateCode] ?? '';
  const year = match ? Number(match[4]) : null;
  const ownershipCode = match?.[5] ?? '';
  if (match && !stateName) reasons.push(`State code "${stateCode}" in the CIN is not a recognised Indian State / UT code.`);
  if (match && year !== null && (year < 1850 || year > new Date().getFullYear())) {
    reasons.push(`Incorporation year ${year} looks invalid.`);
  }
  return {
    input,
    normalized,
    valid: Boolean(match) && Boolean(stateName) && year !== null && year >= 1850 && year <= new Date().getFullYear(),
    formatValid: Boolean(match),
    listingStatus: listingCode === 'L' ? 'Listed on Stock Exchange(s)' : listingCode === 'U' ? 'Unlisted' : '—',
    industryCode: match?.[2] ?? '',
    stateCode,
    stateName,
    incorporationYear: year,
    ownershipCode,
    ownershipType: CIN_OWNERSHIP[ownershipCode] ?? (ownershipCode ? `${ownershipCode} (ownership code)` : '—'),
    registrationNumber: match?.[6] ?? '',
    reasons,
    mcaUrl: MCA_LOOKUP_URL,
  };
}

/* ------------------------------------------------------------------ */
/* Free live forex converter (open.er-api.com, cached fallback)        */
/* ------------------------------------------------------------------ */

export type ForexCurrency = 'USD' | 'EUR' | 'AED' | 'GBP';

export const FOREX_CURRENCIES: ForexCurrency[] = ['USD', 'EUR', 'AED', 'GBP'];

export interface ForexRates {
  base: 'INR';
  /** INR value of 1 unit of foreign currency. */
  inrPerUnit: Record<ForexCurrency, number>;
  updatedAt: string;
  source: 'live' | 'cache' | 'fallback';
  note?: string;
}

const FOREX_CACHE_KEY = 'scl_forex_inr_rates_v1';
const FOREX_MAX_AGE_MS = 12 * 3600 * 1000;
const FALLBACK_INR_PER_UNIT: Record<ForexCurrency, number> = {
  USD: 83.5,
  EUR: 90.5,
  AED: 22.74,
  GBP: 106.2,
};

interface ForexApiResponse {
  result?: string;
  base_code?: string;
  time_last_update_utc?: string;
  rates?: Record<string, number>;
}

function readForexCache(): ForexRates | null {
  try {
    const raw = localStorage.getItem(FOREX_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ForexRates>;
    if (!parsed.inrPerUnit) return null;
    const inrPerUnit = parsed.inrPerUnit as Record<ForexCurrency, number>;
    if (!FOREX_CURRENCIES.every((currency) => Number.isFinite(inrPerUnit[currency]) && inrPerUnit[currency] > 0)) return null;
    return {
      base: 'INR',
      inrPerUnit,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
      source: parsed.source === 'live' ? 'live' : 'cache',
    };
  } catch {
    return null;
  }
}

function writeForexCache(rates: ForexRates): void {
  try {
    localStorage.setItem(FOREX_CACHE_KEY, JSON.stringify(rates));
  } catch {
    // storage unavailable
  }
}

/** Fetch live INR forex rates from open.er-api.com with 12h cache and static fallback. */
export async function fetchInrForexRates(force = false): Promise<ForexRates> {
  const cached = readForexCache();
  if (!force && cached) {
    const age = Date.now() - new Date(cached.updatedAt).getTime();
    if (Number.isFinite(age) && age >= 0 && age < FOREX_MAX_AGE_MS) {
      return { ...cached, source: 'cache', note: 'Cached daily rates (refreshes every 12 hours).' };
    }
  }
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 8000);
    try {
      const response = await fetch('https://open.er-api.com/v6/latest/INR', { headers: { Accept: 'application/json' }, signal: controller.signal });
      if (!response.ok) throw new Error(`Forex API returned ${response.status}`);
      const data = (await response.json()) as ForexApiResponse;
      if (data.result !== 'success' || !data.rates) throw new Error('Forex API returned an unexpected response.');
      const inrPerUnit = {} as Record<ForexCurrency, number>;
      for (const currency of FOREX_CURRENCIES) {
        const perInr = Number(data.rates[currency]);
        if (!Number.isFinite(perInr) || perInr <= 0) throw new Error(`Missing ${currency} rate.`);
        inrPerUnit[currency] = Math.round((1 / perInr) * 10000) / 10000;
      }
      const updatedAt = data.time_last_update_utc ? new Date(data.time_last_update_utc).toISOString() : new Date().toISOString();
      const live: ForexRates = { base: 'INR', inrPerUnit, updatedAt, source: 'live' };
      writeForexCache(live);
      return live;
    } finally {
      window.clearTimeout(timer);
    }
  } catch {
    if (cached) {
      return { ...cached, source: 'cache', note: 'Live forex API unreachable — using the last cached rates.' };
    }
    return {
      base: 'INR',
      inrPerUnit: { ...FALLBACK_INR_PER_UNIT },
      updatedAt: new Date().toISOString(),
      source: 'fallback',
      note: 'Live forex API unreachable — using indicative static fallback rates.',
    };
  }
}

export function convertForeignToInr(amount: number, currency: ForexCurrency, rates: ForexRates): number {
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  return Math.round(amount * rates.inrPerUnit[currency] * 100) / 100;
}

/* ------------------------------------------------------------------ */
/* Browser geolocation + OpenStreetMap Nominatim reverse geocoding     */
/* ------------------------------------------------------------------ */

export interface GeoTagResult {
  latitude: number;
  longitude: number;
  displayName: string;
  district: string;
  city: string;
  state: string;
  postcode: string;
  country: string;
  source: 'live' | 'offline';
  note?: string;
}

export async function captureBrowserLocation(): Promise<{ latitude: number; longitude: number }> {
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    throw new Error('Browser geolocation is not supported on this device. Enter coordinates manually or use a modern browser.');
  }
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      (position) => resolve({ latitude: position.coords.latitude, longitude: position.coords.longitude }),
      (error) => {
        const message =
          error.code === 1
            ? 'Location permission denied. Allow location access in the browser, or enter the address manually.'
            : error.code === 2
              ? 'Location unavailable. Check GPS / network and try again.'
              : error.code === 3
                ? 'Location request timed out. Try again near a window or with GPS enabled.'
                : 'Could not capture your location.';
        reject(new Error(message));
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 },
    );
  });
}

interface NominatimResponse {
  display_name?: string;
  address?: Record<string, string | undefined>;
}

/** Reverse geocode latitude/longitude using OpenStreetMap Nominatim (free, no key). */
export async function reverseGeocodeNominatim(latitude: number, longitude: number): Promise<GeoTagResult> {
  const fallback: GeoTagResult = {
    latitude,
    longitude,
    displayName: `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`,
    district: '',
    city: '',
    state: '',
    postcode: '',
    country: '',
    source: 'offline',
    note: 'OpenStreetMap Nominatim was unreachable — coordinates captured; add district / state manually.',
  };
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 9000);
    try {
      const url = `https://nominatim.openstreetmap.org/reverse?format=json&lat=${encodeURIComponent(String(latitude))}&lon=${encodeURIComponent(String(longitude))}&zoom=18&addressdetails=1`;
      const response = await fetch(url, { headers: { Accept: 'application/json' }, signal: controller.signal });
      if (!response.ok) throw new Error(`Nominatim returned ${response.status}`);
      const data = (await response.json()) as NominatimResponse;
      const address = data.address ?? {};
      const district =
        address.state_district ?? address.county ?? address.city_district ?? address.city ?? address.town ?? address.village ?? '';
      const city = address.city ?? address.town ?? address.village ?? address.suburb ?? district;
      return {
        latitude,
        longitude,
        displayName: data.display_name ?? fallback.displayName,
        district,
        city,
        state: address.state ?? '',
        postcode: address.postcode ?? '',
        country: address.country ?? '',
        source: 'live',
      };
    } finally {
      window.clearTimeout(timer);
    }
  } catch {
    return fallback;
  }
}

/** Capture browser GPS coordinates and resolve district/state via OpenStreetMap Nominatim. */
export async function geotagCurrentLocation(): Promise<GeoTagResult> {
  const { latitude, longitude } = await captureBrowserLocation();
  return reverseGeocodeNominatim(latitude, longitude);
}

/* ------------------------------------------------------------------ */
/* State-aware official land records (Bhulekh) deep links              */
/* ------------------------------------------------------------------ */

export interface LandRegistryPortal {
  stateName: string;
  portalName: string;
  url: string;
  matched: boolean;
}

interface LandPortalEntry {
  stateName: string;
  aliases: string[];
  codes: string[];
  portalName: string;
  url: string;
}

const LAND_PORTALS: LandPortalEntry[] = [
  {
    stateName: 'Manipur',
    aliases: ['manipur', 'loucha pathap', 'louchapathap'],
    codes: ['MN', '14'],
    portalName: 'Manipur Loucha Pathap (Land Records)',
    url: 'https://manipurland.gov.in/',
  },
  {
    stateName: 'Nagaland',
    aliases: ['nagaland'],
    codes: ['NL', '13'],
    portalName: 'Nagaland Land Records & Survey',
    url: 'https://landrecords.nagaland.gov.in/',
  },
  {
    stateName: 'Assam',
    aliases: ['assam', 'dharitree'],
    codes: ['AS', '18'],
    portalName: 'Assam Dharitree (Land Records)',
    url: 'https://landrecords.assam.gov.in/',
  },
  {
    stateName: 'Maharashtra',
    aliases: ['maharashtra', 'mahabhumi', 'mahabhoomi'],
    codes: ['MH', '27'],
    portalName: 'Maharashtra Mahabhumi (Bhulekh)',
    url: 'https://bhulekh.mahabhumi.gov.in/',
  },
  {
    stateName: 'Karnataka',
    aliases: ['karnataka', 'bhoomi'],
    codes: ['KA', '29'],
    portalName: 'Karnataka Bhoomi (Land Records)',
    url: 'https://landrecords.karnataka.gov.in/',
  },
  {
    stateName: 'Uttar Pradesh',
    aliases: ['uttar pradesh', 'up', 'bhulekh up'],
    codes: ['UP', '09'],
    portalName: 'UP Bhulekh (Land Records)',
    url: 'https://upbhulekh.gov.in/',
  },
  {
    stateName: 'Tamil Nadu',
    aliases: ['tamil nadu', 'tamilnadu', 'patta chitta', 'pattachitta'],
    codes: ['TN', '33'],
    portalName: 'Tamil Nadu Patta Chitta (e-Services)',
    url: 'https://eservices.tn.gov.in/eservicesnew/index.html',
  },
  {
    stateName: 'Gujarat',
    aliases: ['gujarat', 'anyror'],
    codes: ['GJ', '24'],
    portalName: 'Gujarat AnyROR (Land Records)',
    url: 'https://anyror.gujarat.gov.in/',
  },
  {
    stateName: 'Delhi',
    aliases: ['delhi', 'dlrc'],
    codes: ['DL', '07'],
    portalName: 'Delhi Land Records (DLRC / Bhulekh)',
    url: 'https://dlrc.delhi.gov.in/',
  },
  {
    stateName: 'West Bengal',
    aliases: ['west bengal', 'banglarbhumi'],
    codes: ['WB', '19'],
    portalName: 'West Bengal Banglarbhumi',
    url: 'https://banglarbhumi.gov.in/',
  },
  {
    stateName: 'Rajasthan',
    aliases: ['rajasthan', 'apna khata'],
    codes: ['RJ', '08'],
    portalName: 'Rajasthan Apna Khata (Land Records)',
    url: 'https://apnakhata.rajasthan.gov.in/',
  },
  {
    stateName: 'Madhya Pradesh',
    aliases: ['madhya pradesh', 'mp bhulekh'],
    codes: ['MP', '23'],
    portalName: 'MP Bhulekh (Land Records)',
    url: 'https://mpbhulekh.gov.in/',
  },
  {
    stateName: 'Kerala',
    aliases: ['kerala', 'relis'],
    codes: ['KL', '32'],
    portalName: 'Kerala ReLIS (Revenue Land Information)',
    url: 'https://revenue.kerala.gov.in/',
  },
  {
    stateName: 'Telangana',
    aliases: ['telangana', 'dharani'],
    codes: ['TS', 'TG', '36'],
    portalName: 'Telangana Dharani (Land Records)',
    url: 'https://dharani.telangana.gov.in/',
  },
  {
    stateName: 'Andhra Pradesh',
    aliases: ['andhra pradesh', 'andhra'],
    codes: ['AP', '37'],
    portalName: 'Andhra Pradesh Bhulekh (Land Records)',
    url: 'https://bhulekh.ap.gov.in/',
  },
  {
    stateName: 'Bihar',
    aliases: ['bihar', 'biharbhumi'],
    codes: ['BR', '10'],
    portalName: 'Bihar Bhumi (Land Records)',
    url: 'https://bhulekh.bihar.gov.in/',
  },
  {
    stateName: 'Haryana',
    aliases: ['haryana', 'jamabandi'],
    codes: ['HR', '06'],
    portalName: 'Haryana Jamabandi (Land Records)',
    url: 'https://jamabandi.nic.in/',
  },
  {
    stateName: 'Punjab',
    aliases: ['punjab', 'plrs'],
    codes: ['PB', '03'],
    portalName: 'Punjab Land Records Society (PLRS)',
    url: 'https://plrs.org.in/',
  },
  {
    stateName: 'Odisha',
    aliases: ['odisha', 'orissa', 'bhulekh odisha'],
    codes: ['OD', '21'],
    portalName: 'Odisha Bhulekh (Land Records)',
    url: 'https://bhulekh.ori.nic.in/',
  },
  {
    stateName: 'Jharkhand',
    aliases: ['jharkhand', 'jharbhoomi'],
    codes: ['JH', '20'],
    portalName: 'Jharkhand Jharbhoomi (Land Records)',
    url: 'https://jharbhoomi.nic.in/',
  },
  {
    stateName: 'Chhattisgarh',
    aliases: ['chhattisgarh', 'bhuiyan'],
    codes: ['CG', '22'],
    portalName: 'Chhattisgarh Bhuiyan (Land Records)',
    url: 'https://bhuiyan.cg.nic.in/',
  },
  {
    stateName: 'Uttarakhand',
    aliases: ['uttarakhand', 'bhulekh uk'],
    codes: ['UK', '05'],
    portalName: 'Uttarakhand Bhulekh (Land Records)',
    url: 'https://bhulekh.uk.gov.in/',
  },
  {
    stateName: 'Himachal Pradesh',
    aliases: ['himachal pradesh', 'himachal'],
    codes: ['HP', '02'],
    portalName: 'Himachal Pradesh Land Records',
    url: 'https://landrecords.hp.gov.in/',
  },
  {
    stateName: 'Goa',
    aliases: ['goa'],
    codes: ['GA', '30'],
    portalName: 'Goa Online — Land Records',
    url: 'https://goaonline.gov.in/',
  },
  {
    stateName: 'Jammu and Kashmir',
    aliases: ['jammu and kashmir', 'jammu', 'kashmir'],
    codes: ['JK', '01'],
    portalName: 'J&K Land Records (Bhulekh)',
    url: 'https://landrecords.jk.gov.in/',
  },
];

/** Map an Indian state name or GST/state code to the official state land records portal. */
export function getLandRegistryPortal(stateOrCode?: string): LandRegistryPortal {
  const raw = (stateOrCode ?? '').trim();
  const token = normalizeToken(raw);
  const upper = raw.toUpperCase();
  let stateName = raw;
  if (GST_STATE_CODES[upper]) stateName = GST_STATE_CODES[upper];
  else if (STATE_ABBREVIATIONS[upper]) stateName = STATE_ABBREVIATIONS[upper];
  const stateToken = normalizeToken(stateName);

  const entry = LAND_PORTALS.find(
    (portal) =>
      normalizeToken(portal.stateName) === stateToken ||
      portal.aliases.some((alias) => normalizeToken(alias) === stateToken) ||
      portal.aliases.some((alias) => token.length >= 3 && normalizeToken(alias) === token) ||
      portal.codes.some((code) => code.toUpperCase() === upper),
  );
  if (entry) {
    return { stateName: entry.stateName, portalName: entry.portalName, url: entry.url, matched: true };
  }
  return {
    stateName: stateName || 'India',
    portalName: 'India Land Records — State Bhulekh Portals',
    url: 'https://www.india.gov.in/topics/rural/land-records',
    matched: false,
  };
}
