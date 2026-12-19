import { useEffect, useMemo, useState } from 'react';
import {
  BadgeCheck,
  Building2,
  CheckCircle2,
  Loader2,
  MapPin,
  Save,
  Wifi,
  WifiOff,
  XCircle,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { validateGstin, verifyPin, type PinResult } from '../lib/indiaVerify';
import { BusinessIdentityCard } from './BusinessIdentityCard';
import { GeoTagCard } from './GeoTagCard';
import { Badge, Button, cn } from './ui';

function FieldRow({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="border-b border-slate-100 py-2 last:border-0">
      <p className="text-[9.5px] font-extrabold uppercase tracking-[0.1em] text-slate-400">{label}</p>
      <p className={cn('mt-0.5 break-words text-[12px] font-bold text-navy-950', mono && 'font-mono')}>{value}</p>
    </div>
  );
}

export function BusinessVerificationPanel() {
  const { profile, updateBusinessProfile } = useApp();
  const [gstinInput, setGstinInput] = useState(profile.gstin);
  const [pinInput, setPinInput] = useState(profile.pincode);
  const [pinResult, setPinResult] = useState<PinResult | null>(null);
  const [pinLoading, setPinLoading] = useState(false);
  const [pinError, setPinError] = useState<string | null>(null);
  const [addressLine, setAddressLine] = useState(profile.addressLine);
  const [city, setCity] = useState(profile.city);
  const [stateName, setStateName] = useState(profile.state);
  const [pincode, setPincode] = useState(profile.pincode);

  useEffect(() => {
    setGstinInput(profile.gstin);
    setPinInput(profile.pincode);
    setAddressLine(profile.addressLine);
    setCity(profile.city);
    setStateName(profile.state);
    setPincode(profile.pincode);
    setPinResult(null);
    setPinError(null);
  }, [profile.id, profile.gstin, profile.pincode, profile.addressLine, profile.city, profile.state]);

  const gstinCheck = useMemo(() => validateGstin(gstinInput), [gstinInput]);
  const gstinChanged =
    gstinCheck.valid &&
    (gstinCheck.normalized !== profile.gstin || gstinCheck.pan !== profile.pan || gstinCheck.stateName !== profile.state);

  const handlePinVerify = async () => {
    setPinLoading(true);
    setPinError(null);
    try {
      const result = await verifyPin(pinInput);
      setPinResult(result);
      setPinInput(result.pin);
      if (result.district && result.district !== '—') setCity(result.district);
      if (result.state && result.state !== '—') setStateName(result.state);
      setPincode(result.pin);
    } catch (error) {
      setPinResult(null);
      setPinError(error instanceof Error ? error.message : 'Could not verify this PIN code.');
    } finally {
      setPinLoading(false);
    }
  };

  const addressChanged =
    addressLine.trim() !== profile.addressLine ||
    city.trim() !== profile.city ||
    stateName.trim() !== profile.state ||
    pincode.trim() !== profile.pincode;

  return (
    <div className="grid gap-4 xl:grid-cols-2">
      {/* GSTIN */}
      <section className="card flex flex-col p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-navy-50 text-navy-800">
              <BadgeCheck className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h3 className="text-[15px] font-extrabold tracking-tight text-navy-950">GSTIN checksum &amp; embedded PAN decoder</h3>
              <p className="mt-0.5 text-[12px] font-medium text-slate-500">
                Client-side Mod-36 checksum, state code and PAN extraction — works fully offline.
              </p>
            </div>
          </div>
          <Badge tone="emerald">No API key</Badge>
        </div>

        <div className="mt-4">
          <label htmlFor="gstin-verify-input" className="mb-1.5 block text-[11.5px] font-bold text-slate-700">
            Enter any 15-character GSTIN
          </label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              id="gstin-verify-input"
              type="text"
              value={gstinInput}
              onChange={(event) => setGstinInput(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 15))}
              spellCheck={false}
              placeholder="e.g. 27AAPFU0939F1ZV"
              className="field h-10 flex-1 py-2 font-mono text-[13px] font-bold uppercase tracking-[0.08em]"
            />
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => setGstinInput(profile.gstin)}
                className="rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-[11px] font-bold text-slate-600 transition hover:border-slate-300 hover:text-navy-900"
              >
                My GSTIN
              </button>
              <button
                type="button"
                onClick={() => setGstinInput('27AAPFU0939F1ZV')}
                className="rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-[11px] font-bold text-slate-600 transition hover:border-slate-300 hover:text-navy-900"
              >
                Valid sample
              </button>
            </div>
          </div>

          <div
            className={cn(
              'mt-3 rounded-xl border px-3.5 py-3',
              gstinInput.length < 15
                ? 'border-slate-200 bg-slate-50/70'
                : gstinCheck.valid
                  ? 'border-emerald-200 bg-emerald-50/60'
                  : 'border-red-200 bg-red-50/60',
            )}
          >
            <div className="flex flex-wrap items-center gap-2">
              {gstinInput.length < 15 ? (
                <Badge tone="slate">{15 - gstinInput.length} character(s) to go</Badge>
              ) : gstinCheck.valid ? (
                <Badge tone="emerald">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Valid GSTIN · Mod-36 checksum passed
                </Badge>
              ) : (
                <Badge tone="red">
                  <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                  Invalid GSTIN
                </Badge>
              )}
              <span className="text-[10.5px] font-semibold text-slate-500">PAN {gstinCheck.pan || '—'}</span>
            </div>
            <div className="mt-2 grid grid-cols-2 gap-x-4 sm:grid-cols-4">
              <FieldRow label="State code" value={gstinCheck.stateCode || '—'} mono />
              <FieldRow label="Decoded state" value={gstinCheck.stateName || 'Unknown'} />
              <FieldRow label="Embedded PAN" value={gstinCheck.pan || '—'} mono />
              <FieldRow
                label="Check digit"
                value={
                  gstinCheck.expectedCheckDigit
                    ? `${gstinCheck.actualCheckDigit || '—'} / expected ${gstinCheck.expectedCheckDigit}`
                    : '—'
                }
                mono
              />
            </div>
            {gstinInput.length === 15 && !gstinCheck.valid && (
              <ul className="mt-2 list-disc space-y-1 pl-4 text-[11px] leading-relaxed text-red-800">
                {gstinCheck.reasons.map((reason) => (
                  <li key={reason}>{reason}</li>
                ))}
              </ul>
            )}
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-[11px] leading-relaxed text-slate-500">
              Current profile: <span className="font-mono font-semibold text-navy-950">{profile.gstin}</span> · PAN{' '}
              <span className="font-mono font-semibold text-navy-950">{profile.pan}</span>
            </p>
            <Button
              variant="secondary"
              size="sm"
              disabled={!gstinChanged}
              onClick={() =>
                updateBusinessProfile({
                  gstin: gstinCheck.normalized,
                  pan: gstinCheck.pan,
                  state: gstinCheck.stateName,
                })
              }
            >
              <Save className="h-3.5 w-3.5" aria-hidden="true" />
              {gstinChanged ? 'Save GSTIN to profile' : 'Profile GSTIN saved'}
            </Button>
          </div>
        </div>
      </section>

      {/* PIN + address */}
      <section className="card flex flex-col p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-700">
              <MapPin className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h3 className="text-[15px] font-extrabold tracking-tight text-navy-950">Collateral address &amp; India Post PIN verifier</h3>
              <p className="mt-0.5 text-[12px] font-medium text-slate-500">
                Live Post Office / District / State lookup with offline fallback. Used on registry and BRE records.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <Badge tone="emerald">Live · no API key</Badge>
          </div>
        </div>

        <div className="mt-4">
          <label htmlFor="pin-verify-input" className="mb-1.5 block text-[11.5px] font-bold text-slate-700">
            Enter any 6-digit Indian PIN code
          </label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              id="pin-verify-input"
              type="text"
              inputMode="numeric"
              value={pinInput}
              onChange={(event) => setPinInput(event.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="e.g. 411001 or 795149"
              className="field h-10 flex-1 py-2 font-mono text-[13px] font-bold tracking-[0.12em]"
            />
            <Button
              variant="primary"
              className="h-10 shrink-0"
              disabled={pinLoading || pinInput.length !== 6}
              onClick={() => void handlePinVerify()}
            >
              {pinLoading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Wifi className="h-4 w-4" aria-hidden="true" />}
              {pinLoading ? 'Verifying…' : 'Verify PIN'}
            </Button>
          </div>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {['411001', '110001', '795149'].map((example) => (
              <button
                key={example}
                type="button"
                onClick={() => {
                  setPinInput(example);
                  setPinResult(null);
                  setPinError(null);
                }}
                className="rounded-md bg-slate-100 px-2 py-1 font-mono text-[10.5px] font-bold text-slate-600 transition hover:bg-navy-50 hover:text-navy-900"
              >
                Try {example}
              </button>
            ))}
          </div>

          {pinError && (
            <p className="mt-2.5 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-[11.5px] font-semibold text-red-800" role="alert">
              {pinError}
            </p>
          )}

          {pinResult && (
            <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="flex items-center gap-1.5 text-[12.5px] font-extrabold text-navy-950">
                  <Building2 className="h-4 w-4 text-slate-400" aria-hidden="true" />
                  {pinResult.postOffice}
                </p>
                <Badge tone={pinResult.source === 'live' ? 'emerald' : 'amber'} dot>
                  {pinResult.source === 'live' ? (
                    <>
                      <Wifi className="h-3 w-3" aria-hidden="true" />
                      Live India Post
                    </>
                  ) : (
                    <>
                      <WifiOff className="h-3 w-3" aria-hidden="true" />
                      Offline fallback
                    </>
                  )}
                </Badge>
              </div>
              <div className="mt-2 grid grid-cols-2 gap-x-4 sm:grid-cols-3">
                <FieldRow label="Post Office" value={pinResult.postOffice} />
                <FieldRow label="District" value={pinResult.district} />
                <FieldRow label="State" value={pinResult.state} />
                <FieldRow label="Division" value={pinResult.division ?? '—'} />
                <FieldRow label="Branch type" value={pinResult.branchType ?? '—'} />
                <FieldRow label="Delivery" value={pinResult.deliveryStatus ?? '—'} />
              </div>
              {pinResult.note && <p className="mt-2 text-[10.5px] leading-relaxed text-amber-700">{pinResult.note}</p>}
            </div>
          )}

          <div className="mt-4 rounded-xl border border-slate-200 bg-white p-3.5">
            <p className="text-[10px] font-extrabold uppercase tracking-[0.1em] text-slate-400">Collateral / business address on profile</p>
            <div className="mt-2 grid gap-2.5 sm:grid-cols-2">
              <label className="block sm:col-span-2">
                <span className="mb-1 block text-[11px] font-bold text-slate-600">Address line</span>
                <input
                  type="text"
                  value={addressLine}
                  onChange={(event) => setAddressLine(event.target.value)}
                  className="field h-9 py-1.5 text-[12px] font-semibold"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-[11px] font-bold text-slate-600">City / District</span>
                <input
                  type="text"
                  value={city}
                  onChange={(event) => setCity(event.target.value)}
                  className="field h-9 py-1.5 text-[12px] font-semibold"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-[11px] font-bold text-slate-600">State</span>
                <input
                  type="text"
                  value={stateName}
                  onChange={(event) => setStateName(event.target.value)}
                  className="field h-9 py-1.5 text-[12px] font-semibold"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-[11px] font-bold text-slate-600">PIN code</span>
                <input
                  type="text"
                  inputMode="numeric"
                  value={pincode}
                  onChange={(event) => setPincode(event.target.value.replace(/\D/g, '').slice(0, 6))}
                  className="field h-9 py-1.5 font-mono text-[12px] font-semibold"
                />
              </label>
              <div className="flex items-end">
                <Button
                  variant="secondary"
                  size="sm"
                  className="w-full"
                  disabled={!addressChanged}
                  onClick={() =>
                    updateBusinessProfile({
                      addressLine: addressLine.trim() || profile.addressLine,
                      city: city.trim() || profile.city,
                      state: stateName.trim() || profile.state,
                      pincode: pincode.trim() || profile.pincode,
                    })
                  }
                >
                  <Save className="h-3.5 w-3.5" aria-hidden="true" />
                  {addressChanged ? 'Save address' : 'Address saved'}
                </Button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 1-click GPS + OpenStreetMap Nominatim geo-tag */}
      <div className="xl:col-span-2">
        <GeoTagCard target="business" />
      </div>

      {/* Udyam / PAN-GSTIN / CIN validators */}
      <div className="xl:col-span-2">
        <BusinessIdentityCard />
      </div>
    </div>
  );
}
