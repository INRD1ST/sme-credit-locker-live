import { useState } from 'react';
import { CheckCircle2, ExternalLink, Loader2, LocateFixed, MapPin, Wifi, WifiOff } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { formatDateTime } from '../lib/format';
import { geotagCurrentLocation, reverseGeocodeNominatim } from '../lib/govPublicApis';
import { Badge, Button, cn } from './ui';

/**
 * 1-click "Geo-Tag Business / Collateral Location" panel.
 * Uses browser Geolocation + OpenStreetMap Nominatim reverse geocoding (free, no key)
 * and persists latitude / longitude / district / state into sme_lockers.vault_data
 * with an audit-chain event (GEO_TAG_SAVED).
 */
export function GeoTagCard({
  target = 'business',
  className,
}: {
  target?: 'business' | 'collateral';
  className?: string;
}) {
  const { profile, saveGeoTag } = useApp();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [manualOpen, setManualOpen] = useState(false);
  const [manualLat, setManualLat] = useState('');
  const [manualLon, setManualLon] = useState('');
  const [manualBusy, setManualBusy] = useState(false);
  const geo = profile.geoTag;
  const label = target === 'collateral' ? 'Geo-Tag Collateral Location' : 'Geo-Tag Business Location';

  const handleCapture = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await geotagCurrentLocation();
      await saveGeoTag({
        latitude: result.latitude,
        longitude: result.longitude,
        displayName: result.displayName,
        district: result.district,
        city: result.city,
        state: result.state,
        postcode: result.postcode,
        country: result.country,
        source: result.source,
        target,
      });
      if (result.note) setError(result.note);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not capture your location.');
      setManualOpen(true);
    } finally {
      setBusy(false);
    }
  };

  const handleManualSave = async () => {
    const lat = Number(manualLat);
    const lon = Number(manualLon);
    if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lon) || lon < -180 || lon > 180) {
      setError('Enter valid latitude (-90 to 90) and longitude (-180 to 180).');
      return;
    }
    setManualBusy(true);
    setError(null);
    try {
      const result = await reverseGeocodeNominatim(lat, lon);
      await saveGeoTag({
        latitude: result.latitude,
        longitude: result.longitude,
        displayName: result.displayName,
        district: result.district,
        city: result.city,
        state: result.state,
        postcode: result.postcode,
        country: result.country,
        source: result.source,
        target,
      });
      setManualOpen(false);
      setManualLat('');
      setManualLon('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the coordinates.');
    } finally {
      setManualBusy(false);
    }
  };

  return (
    <div className={cn('rounded-2xl border border-[#E2E8F0] bg-white p-4', className)}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
            <LocateFixed className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-[13.5px] font-extrabold tracking-tight text-[#0F172A]">Geo-Tag {target === 'collateral' ? 'Collateral' : 'Business'} Location</h3>
              <Badge tone="emerald">Free · OpenStreetMap Nominatim</Badge>
            </div>
            <p className="mt-0.5 max-w-2xl text-[11.5px] leading-relaxed text-slate-500">
              Capture GPS latitude / longitude and resolve the district &amp; state for bank physical inspection and Patta / land-record verification.
              Saved into <span className="font-mono">sme_lockers.vault_data</span> and logged to the audit chain.
            </p>
          </div>
        </div>
        <Button variant="emerald" size="sm" className="shrink-0 self-start" onClick={() => void handleCapture()} disabled={busy}>
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <MapPin className="h-3.5 w-3.5" aria-hidden="true" />}
          {busy ? 'Capturing GPS…' : label}
        </Button>
      </div>

      {error && (
        <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-[11px] font-semibold leading-relaxed text-amber-900" role="status">
          {error}
        </p>
      )}

      {geo && (
        <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50/50 px-3.5 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="flex items-center gap-1.5 text-[11.5px] font-extrabold text-emerald-900">
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              {geo.target === 'collateral' ? 'Collateral location geo-tagged' : 'Business location geo-tagged'}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={geo.source === 'live' ? 'emerald' : 'amber'} dot>
                {geo.source === 'live' ? (
                  <>
                    <Wifi className="h-3 w-3" aria-hidden="true" />
                    Live Nominatim address
                  </>
                ) : (
                  <>
                    <WifiOff className="h-3 w-3" aria-hidden="true" />
                    Coordinates only
                  </>
                )}
              </Badge>
              <a
                href={`https://www.openstreetmap.org/?mlat=${geo.latitude}&mlon=${geo.longitude}#map=17/${geo.latitude}/${geo.longitude}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-[10.5px] font-extrabold text-emerald-800 hover:underline"
              >
                View on map
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </a>
            </div>
          </div>
          <div className="mt-2 grid grid-cols-2 gap-2 lg:grid-cols-4">
            <div className="rounded-lg border border-emerald-100 bg-white px-2.5 py-2">
              <p className="text-[9px] font-extrabold uppercase tracking-[0.1em] text-slate-400">Latitude</p>
              <p className="mt-0.5 font-mono text-[12px] font-extrabold text-[#0F172A]">{geo.latitude.toFixed(6)}</p>
            </div>
            <div className="rounded-lg border border-emerald-100 bg-white px-2.5 py-2">
              <p className="text-[9px] font-extrabold uppercase tracking-[0.1em] text-slate-400">Longitude</p>
              <p className="mt-0.5 font-mono text-[12px] font-extrabold text-[#0F172A]">{geo.longitude.toFixed(6)}</p>
            </div>
            <div className="rounded-lg border border-emerald-100 bg-white px-2.5 py-2">
              <p className="text-[9px] font-extrabold uppercase tracking-[0.1em] text-slate-400">District / State</p>
              <p className="mt-0.5 truncate text-[11.5px] font-extrabold text-[#0F172A]">
                {[geo.district || geo.city, geo.state].filter(Boolean).join(', ') || '—'}
              </p>
            </div>
            <div className="rounded-lg border border-emerald-100 bg-white px-2.5 py-2">
              <p className="text-[9px] font-extrabold uppercase tracking-[0.1em] text-slate-400">Captured</p>
              <p className="mt-0.5 text-[11px] font-semibold text-[#0F172A]">{formatDateTime(geo.capturedAt)}</p>
            </div>
          </div>
          {geo.displayName && <p className="mt-2 text-[10.5px] leading-relaxed text-slate-600">{geo.displayName}</p>}
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setManualOpen((prev) => !prev)}
          className="text-[10.5px] font-bold text-slate-500 underline-offset-2 hover:text-navy-900 hover:underline"
        >
          {manualOpen ? 'Hide manual coordinates' : 'Location blocked? Enter latitude / longitude manually'}
        </button>
        <span className="text-[10px] font-medium text-slate-400">Browser GPS + Nominatim reverse geocode · no API key</span>
      </div>

      {manualOpen && (
        <div className="mt-2.5 flex flex-col gap-2 rounded-xl border border-[#E2E8F0] bg-slate-50/70 p-3 sm:flex-row sm:items-end">
          <label className="block flex-1">
            <span className="mb-1 block text-[10px] font-extrabold uppercase tracking-[0.08em] text-slate-500">Latitude</span>
            <input
              type="number"
              step="any"
              value={manualLat}
              onChange={(event) => setManualLat(event.target.value)}
              placeholder="e.g. 18.5204"
              className="field h-9 py-1.5 font-mono text-[12px] font-semibold"
            />
          </label>
          <label className="block flex-1">
            <span className="mb-1 block text-[10px] font-extrabold uppercase tracking-[0.08em] text-slate-500">Longitude</span>
            <input
              type="number"
              step="any"
              value={manualLon}
              onChange={(event) => setManualLon(event.target.value)}
              placeholder="e.g. 73.8567"
              className="field h-9 py-1.5 font-mono text-[12px] font-semibold"
            />
          </label>
          <Button variant="primary" size="sm" className="h-9 shrink-0" onClick={() => void handleManualSave()} disabled={manualBusy}>
            {manualBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <MapPin className="h-3.5 w-3.5" aria-hidden="true" />}
            {manualBusy ? 'Resolving…' : 'Resolve & Save'}
          </Button>
        </div>
      )}
    </div>
  );
}
