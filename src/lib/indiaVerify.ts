/**
 * Live, zero-API-key Indian verification helpers:
 *  - GSTIN structure + official Mod-36 checksum + embedded PAN + state decoding (client-side)
 *  - Bank IFSC lookup via https://ifsc.razorpay.com/{IFSC} with offline fallback
 *  - India Post PIN code lookup via https://api.postalpincode.in/pincode/{PIN} with offline fallback
 */

export const GST_STATE_CODES: Record<string, string> = {
  '01': 'Jammu and Kashmir',
  '02': 'Himachal Pradesh',
  '03': 'Punjab',
  '04': 'Chandigarh',
  '05': 'Uttarakhand',
  '06': 'Haryana',
  '07': 'Delhi',
  '08': 'Rajasthan',
  '09': 'Uttar Pradesh',
  '10': 'Bihar',
  '11': 'Sikkim',
  '12': 'Arunachal Pradesh',
  '13': 'Nagaland',
  '14': 'Manipur',
  '15': 'Mizoram',
  '16': 'Tripura',
  '17': 'Meghalaya',
  '18': 'Assam',
  '19': 'West Bengal',
  '20': 'Jharkhand',
  '21': 'Odisha',
  '22': 'Chhattisgarh',
  '23': 'Madhya Pradesh',
  '24': 'Gujarat',
  '25': 'Daman and Diu',
  '26': 'Dadra and Nagar Haveli and Daman and Diu',
  '27': 'Maharashtra',
  '28': 'Andhra Pradesh (old)',
  '29': 'Karnataka',
  '30': 'Goa',
  '31': 'Lakshadweep',
  '32': 'Kerala',
  '33': 'Tamil Nadu',
  '34': 'Puducherry',
  '35': 'Andaman and Nicobar Islands',
  '36': 'Telangana',
  '37': 'Andhra Pradesh',
  '38': 'Ladakh',
  '97': 'Other Territory',
  '99': 'Centre Jurisdiction',
};

// Correct spelling while keeping the map above easy to scan.
GST_STATE_CODES['38'] = 'Ladakh';

const GSTIN_CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const GSTIN_FORMAT = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const PAN_FORMAT = /^[A-Z]{5}[0-9]{4}[A-Z]$/;

/** Official GSTIN Mod-36 check digit for the first 14 characters. */
export function gstinCheckDigit(first14: string): string {
  const normalized = first14.toUpperCase();
  let sum = 0;
  for (let i = 0; i < 14; i += 1) {
    const value = GSTIN_CHARS.indexOf(normalized[i]);
    if (value < 0) return '';
    const factor = i % 2 === 0 ? 1 : 2;
    const product = value * factor;
    sum += Math.floor(product / 36) + (product % 36);
  }
  return GSTIN_CHARS[(36 - (sum % 36)) % 36];
}

export interface GstinCheckResult {
  input: string;
  normalized: string;
  valid: boolean;
  formatValid: boolean;
  checksumValid: boolean;
  panValid: boolean;
  stateCode: string;
  stateName: string;
  pan: string;
  expectedCheckDigit: string;
  actualCheckDigit: string;
  reasons: string[];
}

export function validateGstin(input: string): GstinCheckResult {
  const normalized = input.trim().toUpperCase().replace(/\s+/g, '');
  const stateCode = normalized.slice(0, 2);
  const stateName = GST_STATE_CODES[stateCode] ?? '';
  const pan = normalized.slice(2, 12);
  const formatValid = GSTIN_FORMAT.test(normalized) && Boolean(stateName);
  const panValid = PAN_FORMAT.test(pan);
  const expectedCheckDigit = normalized.length >= 14 ? gstinCheckDigit(normalized.slice(0, 14)) : '';
  const actualCheckDigit = normalized.length === 15 ? normalized[14] : '';
  const checksumValid = Boolean(expectedCheckDigit) && expectedCheckDigit === actualCheckDigit;
  const reasons: string[] = [];

  if (normalized.length !== 15) reasons.push('GSTIN must be exactly 15 characters.');
  if (!stateName && normalized.length >= 2) reasons.push(`State code "${stateCode}" is not a valid GST state code.`);
  if (!GSTIN_FORMAT.test(normalized) && normalized.length === 15) {
    reasons.push('Format mismatch: expected 2 digits + 5 letters + 4 digits + letter + entity code + Z + check digit.');
  }
  if (!panValid && normalized.length === 15) reasons.push('Embedded 10-character PAN is not in ABCDE1234F format.');
  if (normalized.length === 15 && expectedCheckDigit && !checksumValid) {
    reasons.push(`Mod-36 checksum mismatch: expected "${expectedCheckDigit}", received "${actualCheckDigit}".`);
  }

  return {
    input,
    normalized,
    valid: formatValid && panValid && checksumValid,
    formatValid,
    checksumValid,
    panValid,
    stateCode,
    stateName,
    pan,
    expectedCheckDigit,
    actualCheckDigit,
    reasons,
  };
}

/* ------------------------------------------------------------------ */
/* IFSC (Razorpay free public API) with offline fallback               */
/* ------------------------------------------------------------------ */

export interface IfscResult {
  ifsc: string;
  bank: string;
  branch: string;
  city: string;
  state: string;
  address?: string;
  micr?: string;
  neft?: boolean;
  rtgs?: boolean;
  imps?: boolean;
  upi?: boolean;
  source: 'live' | 'offline';
  note?: string;
}

const IFSC_FORMAT = /^[A-Z]{4}0[A-Z0-9]{6}$/;

const BANK_BY_PREFIX: Record<string, string> = {
  SBIN: 'State Bank of India',
  HDFC: 'HDFC Bank',
  ICIC: 'ICICI Bank',
  UTIB: 'Axis Bank',
  KKBK: 'Kotak Mahindra Bank',
  PUNB: 'Punjab National Bank',
  BARB: 'Bank of Baroda',
  CNRB: 'Canara Bank',
  IDIB: 'Indian Bank',
  YESB: 'Yes Bank',
  INDB: 'IndusInd Bank',
  BKID: 'Bank of India',
  MAHB: 'Bank of Maharashtra',
  UCBA: 'UCO Bank',
  IOBA: 'Indian Overseas Bank',
  FDRL: 'Federal Bank',
};

const OFFLINE_IFSC: Record<string, Omit<IfscResult, 'ifsc' | 'source' | 'note'>> = {
  SBIN0000300: {
    bank: 'State Bank of India',
    branch: 'MUMBAI MAIN',
    city: 'GREATER BOMBAY',
    state: 'MAHARASHTRA',
    address: 'MUMBAI',
    micr: '400002010',
    neft: true,
    rtgs: true,
    imps: true,
    upi: true,
  },
  HDFC0000240: {
    bank: 'HDFC Bank',
    branch: 'MUMBAI - SANDOZ HOUSE',
    city: 'GREATER BOMBAY',
    state: 'MAHARASHTRA',
    address: 'SANDOZ HOUSE, DR. A.B. ROAD, WORLI, MUMBAI, MAHARASHTRA 400018',
    micr: '400240002',
    neft: true,
    rtgs: true,
    imps: true,
    upi: true,
  },
  ICIC0000456: {
    bank: 'ICICI Bank',
    branch: 'DAMAN',
    city: 'DAMAN',
    state: 'DADRA AND NAGAR HAVELI AND DAMAN AND DIU',
    micr: '396229131',
    neft: true,
    rtgs: true,
    imps: true,
    upi: true,
  },
  HDFC0000018: {
    bank: 'HDFC Bank',
    branch: 'KOLKATA - SALT LAKE - SECTOR ONE',
    city: 'KOLKATA',
    state: 'WEST BENGAL',
    micr: '700240004',
    neft: true,
    rtgs: true,
    imps: true,
    upi: true,
  },
  SBIN0000691: {
    bank: 'State Bank of India',
    branch: 'NEW DELHI MAIN BRANCH',
    city: 'NEW DELHI',
    state: 'DELHI',
    micr: '110002087',
    neft: true,
    rtgs: true,
    imps: true,
    upi: true,
  },
  ICIC0000123: {
    bank: 'ICICI Bank',
    branch: 'RPC VIJAYAWADA',
    city: 'KRISHNA',
    state: 'ANDHRA PRADESH',
    neft: true,
    rtgs: true,
    imps: true,
    upi: true,
  },
  PUNB0000100: {
    bank: 'Punjab National Bank',
    branch: 'ABOHAR MAIN',
    city: 'ABOHAR',
    state: 'PUNJAB',
    micr: '152024302',
    neft: true,
    rtgs: true,
    imps: true,
    upi: true,
  },
};

function offlineIfsc(ifsc: string): IfscResult {
  const known = OFFLINE_IFSC[ifsc];
  if (known) {
    return {
      ifsc,
      ...known,
      source: 'offline',
      note: 'Live IFSC API was unreachable — showing cached offline fallback for this IFSC.',
    };
  }
  const bank = BANK_BY_PREFIX[ifsc.slice(0, 4)];
  return {
    ifsc,
    bank: bank ?? `Bank code ${ifsc.slice(0, 4)}`,
    branch: 'Branch lookup unavailable offline',
    city: '—',
    state: '—',
    source: 'offline',
    note: bank
      ? 'Live IFSC API was unreachable — bank identified from the IFSC prefix. Branch and service flags could not be verified.'
      : 'Live IFSC API was unreachable and this IFSC is not in the offline cache.',
  };
}

async function fetchWithTimeout(url: string, timeoutMs = 8000): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { signal: controller.signal, headers: { Accept: 'application/json' } });
  } finally {
    window.clearTimeout(timer);
  }
}

export async function verifyIfsc(input: string): Promise<IfscResult> {
  const ifsc = input.trim().toUpperCase();
  if (!IFSC_FORMAT.test(ifsc)) {
    throw new Error('Enter a valid 11-character IFSC (e.g. SBIN0000300 or HDFC0000240).');
  }
  let response: Response;
  try {
    response = await fetchWithTimeout(`https://ifsc.razorpay.com/${encodeURIComponent(ifsc)}`);
  } catch {
    return offlineIfsc(ifsc);
  }
  if (!response.ok) {
    if (response.status === 404) {
      // A real 404 means the format is valid but the IFSC does not exist; still avoid a dead end.
      return {
        ...offlineIfsc(ifsc),
        source: 'offline',
        note: 'The live IFSC directory returned no record for this code. Check the IFSC or try a known code such as SBIN0000300.',
      };
    }
    return offlineIfsc(ifsc);
  }
  try {
    const data = (await response.json()) as Record<string, unknown>;
    if (!data.BANK) return offlineIfsc(ifsc);
    return {
      ifsc,
      bank: String(data.BANK ?? ''),
      branch: String(data.BRANCH ?? ''),
      city: String(data.CITY ?? data.CENTRE ?? '—'),
      state: String(data.STATE ?? '—'),
      address: data.ADDRESS ? String(data.ADDRESS) : undefined,
      micr: data.MICR ? String(data.MICR) : undefined,
      neft: Boolean(data.NEFT),
      rtgs: Boolean(data.RTGS),
      imps: Boolean(data.IMPS),
      upi: Boolean(data.UPI),
      source: 'live',
    };
  } catch {
    return offlineIfsc(ifsc);
  }
}

/* ------------------------------------------------------------------ */
/* India Post PIN code (free public API) with offline fallback         */
/* ------------------------------------------------------------------ */

export interface PinResult {
  pin: string;
  postOffice: string;
  district: string;
  state: string;
  division?: string;
  branchType?: string;
  deliveryStatus?: string;
  circle?: string;
  postOffices?: string[];
  source: 'live' | 'offline';
  note?: string;
}

const OFFLINE_PIN: Record<string, Omit<PinResult, 'pin' | 'source' | 'note'>> = {
  '411001': { postOffice: 'Pune', district: 'Pune', state: 'Maharashtra', division: 'Pune City East', branchType: 'Head Post Office', deliveryStatus: 'Delivery' },
  '795149': { postOffice: 'Andro', district: 'Thoubal', state: 'Manipur', division: 'Manipur', branchType: 'Branch Post Office', deliveryStatus: 'Delivery' },
  '110001': { postOffice: 'New Delhi', district: 'New Delhi', state: 'Delhi', division: 'New Delhi GPO', branchType: 'Head Post Office', deliveryStatus: 'Delivery' },
  '400001': { postOffice: 'Elephanta Caves Po', district: 'Raigarh(MH)', state: 'Maharashtra', division: 'Mumbai South', branchType: 'Branch Office', deliveryStatus: 'Delivery' },
  '560001': { postOffice: 'Bangalore', district: 'Bangalore', state: 'Karnataka', division: 'Bangalore GPO', branchType: 'Head Post Office', deliveryStatus: 'Delivery' },
};

function offlinePin(pin: string): PinResult {
  const known = OFFLINE_PIN[pin];
  if (known) {
    return {
      pin,
      ...known,
      source: 'offline',
      note: 'Live India Post API was unreachable — showing cached offline fallback for this PIN code.',
    };
  }
  return {
    pin,
    postOffice: 'Not available offline',
    district: '—',
    state: '—',
    source: 'offline',
    note: 'Live India Post API was unreachable and this PIN code is not in the offline cache. Try 411001, 110001, 400001, 560001 or 795149.',
  };
}

export async function verifyPin(input: string): Promise<PinResult> {
  const pin = input.trim();
  if (!/^[1-9][0-9]{5}$/.test(pin)) {
    throw new Error('Enter a valid 6-digit Indian PIN code (e.g. 411001 or 795149).');
  }
  let response: Response;
  try {
    response = await fetchWithTimeout(`https://api.postalpincode.in/pincode/${encodeURIComponent(pin)}`);
  } catch {
    return offlinePin(pin);
  }
  if (!response.ok) return offlinePin(pin);
  try {
    const data = (await response.json()) as Array<{
      Status?: string;
      Message?: string;
      PostOffice?: Array<Record<string, unknown>> | null;
    }>;
    const first = Array.isArray(data) ? data[0] : undefined;
    const offices = first?.PostOffice ?? [];
    if (first?.Status !== 'Success' || offices.length === 0) {
      return {
        ...offlinePin(pin),
        source: 'offline',
        note: 'India Post returned no records for this PIN code. Check the 6-digit PIN and try again.',
      };
    }
    const preferred = offices.find((office) => office.DeliveryStatus === 'Delivery') ?? offices[0];
    return {
      pin,
      postOffice: String(preferred.Name ?? '—').trim(),
      district: String(preferred.District ?? '—').trim(),
      state: String(preferred.State ?? '—').trim(),
      division: preferred.Division ? String(preferred.Division) : undefined,
      branchType: preferred.BranchType ? String(preferred.BranchType) : undefined,
      deliveryStatus: preferred.DeliveryStatus ? String(preferred.DeliveryStatus) : undefined,
      circle: preferred.Circle ? String(preferred.Circle) : undefined,
      postOffices: offices.map((office) => String(office.Name ?? '')).filter(Boolean),
      source: 'live',
    };
  } catch {
    return offlinePin(pin);
  }
}
