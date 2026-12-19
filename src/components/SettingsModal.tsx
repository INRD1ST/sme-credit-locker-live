import { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { FIREWORKS_MODEL, FIREWORKS_URL } from '../data/catalog';
import { testFireworksConnection } from '../lib/fireworks';
import { Button, Modal, Toggle } from './ui';

export function SettingsModal() {
  const {
    settingsOpen,
    closeSettings,
    settings,
    saveSettings,
    clearApiKey,
    proxyAvailable,
  } = useApp();
  const [apiKey, setApiKey] = useState(settings.fireworksApiKey);
  const [showKey, setShowKey] = useState(false);
  const [remember, setRemember] = useState(settings.rememberKey);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);

  useEffect(() => {
    if (settingsOpen) {
      setApiKey(settings.fireworksApiKey);
      setRemember(settings.rememberKey);
      setShowKey(false);
      setTestResult(null);
      setTesting(false);
    }
  }, [settingsOpen, settings.fireworksApiKey, settings.rememberKey]);

  const handleTest = async () => {
    const key = apiKey.trim();
    if (!key) {
      setTestResult({ ok: false, message: 'Enter a Fireworks API key first.' });
      return;
    }
    setTesting(true);
    setTestResult(null);
    try {
      const result = await testFireworksConnection(key);
      setTestResult({ ok: true, message: `Connected to Fireworks Nexus · model: ${result.model}` });
    } catch (error) {
      setTestResult({
        ok: false,
        message: error instanceof Error ? error.message : 'Connection test failed.',
      });
    } finally {
      setTesting(false);
    }
  };

  const handleSave = () => {
    saveSettings(apiKey, remember);
    closeSettings();
  };

  const handleClear = () => {
    clearApiKey();
    setApiKey('');
    setTestResult(null);
  };

  return (
    <Modal
      open={settingsOpen}
      onClose={closeSettings}
      title="Settings & AI configuration"
      subtitle="Optionally connect Fireworks Nexus for live AI credit analysis. All locker data is stored securely in your Supabase workspace."
      icon={<KeyRound className="h-5 w-5" aria-hidden="true" />}
      size="lg"
      footer={
        <>
          {settings.fireworksApiKey && (
            <Button variant="danger" onClick={handleClear} className="sm:mr-auto">
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              Remove saved key
            </Button>
          )}
          <Button variant="secondary" onClick={closeSettings}>
            Cancel
          </Button>
          <Button variant="primary" onClick={handleSave}>
            Save settings
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        <div className="rounded-2xl border border-navy-100 bg-navy-50/60 p-4">
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white text-navy-800 shadow-sm ring-1 ring-navy-100">
              <ShieldCheck className="h-[18px] w-[18px]" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="text-[13px] font-extrabold text-navy-950">Fireworks Nexus Live — auto transport</p>
              <p className="mt-1 text-[12px] leading-relaxed text-slate-600">
                A browser key saved here takes priority and sends questions plus the live underwriting snapshot directly to Fireworks. With no browser key,
                the app tries the same-origin <span className="font-mono">/api/analyze</span> Vercel proxy (server-side{' '}
                <span className="font-mono">FIREWORKS_API_KEY</span>). If neither is available — or a call fails — it automatically uses the deterministic{' '}
                <strong>Local Underwriting Engine</strong>.
              </p>
              <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[10.5px] text-slate-500">
                <span>POST {FIREWORKS_URL.replace('https://', '')}</span>
                <span>model: {FIREWORKS_MODEL}</span>
                <span
                  className={
                    proxyAvailable
                      ? 'rounded-md bg-emerald-50 px-2 py-0.5 font-sans text-[10px] font-bold text-emerald-700'
                      : 'rounded-md bg-slate-100 px-2 py-0.5 font-sans text-[10px] font-bold text-slate-500'
                  }
                >
                  sme.bom.ae proxy: {proxyAvailable ? 'live' : 'not detected'}
                </span>
              </div>
            </div>
          </div>
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <label htmlFor="fireworks-key" className="text-[12.5px] font-bold text-navy-950">
              Fireworks API key
            </label>
            <a
              href="https://fireworks.ai/account/api-keys"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-[11.5px] font-bold text-navy-700 hover:text-navy-950 hover:underline"
            >
              Get a key
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
          </div>
          <div className="relative">
            <input
              id="fireworks-key"
              type={showKey ? 'text' : 'password'}
              value={apiKey}
              onChange={(event) => setApiKey(event.target.value)}
              placeholder="fw_… paste your Fireworks API key"
              autoComplete="off"
              spellCheck={false}
              className="field pr-11 font-mono text-[12.5px]"
            />
            <button
              type="button"
              onClick={() => setShowKey((prev) => !prev)}
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-navy-900"
              aria-label={showKey ? 'Hide API key' : 'Show API key'}
            >
              {showKey ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
            </button>
          </div>
          <p className="mt-2 text-[11.5px] leading-relaxed text-slate-500">
            The key is stored only in this browser (never hardcoded, never committed to the repo, never included in exports or audit logs) and is sent only to{' '}
            <span className="font-mono">api.fireworks.ai</span>. On Vercel (sme.bom.ae), judges do not need a key — the serverless proxy injects{' '}
            <span className="font-mono">FIREWORKS_API_KEY</span> automatically. If a request fails or is blocked, the analyst falls back to the local engine.
          </p>
        </div>

        <div className="flex items-start justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50/60 px-4 py-3.5">
          <div>
            <p className="text-[12.5px] font-bold text-navy-950">Remember on this device</p>
            <p className="mt-0.5 text-[11.5px] leading-relaxed text-slate-500">
              {remember
                ? 'Stored in localStorage on this browser until you remove it.'
                : 'Stored in sessionStorage only — cleared when this tab closes.'}
            </p>
          </div>
          <Toggle checked={remember} onChange={setRemember} label="Remember API key on this device" />
        </div>

        <div className="flex flex-col gap-3 rounded-xl border border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-[12.5px] font-bold text-navy-950">Test the connection</p>
            <p className="mt-0.5 text-[11.5px] text-slate-500">Sends a tiny “Reply OK” request to confirm the key and model access.</p>
          </div>
          <Button variant="secondary" onClick={() => void handleTest()} disabled={testing} className="shrink-0">
            {testing ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <KeyRound className="h-4 w-4" aria-hidden="true" />}
            {testing ? 'Testing…' : 'Test connection'}
          </Button>
        </div>

        {testResult && (
          <div
            className={
              testResult.ok
                ? 'flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-[12.5px] font-semibold text-emerald-800'
                : 'flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-[12.5px] font-semibold text-red-800'
            }
            role="status"
          >
            {testResult.ok ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            <span className="break-words">{testResult.message}</span>
          </div>
        )}
      </div>
    </Modal>
  );
}
