import { useEffect, useState } from 'react';
import { Calculator, Loader2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { Button, Modal } from './ui';

export function AssignCaModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { profile, assignCaEmail } = useApp();
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setEmail(profile.ca.email && /@/.test(profile.ca.email) ? profile.ca.email : '');
    setBusy(false);
    setError(null);
  }, [open, profile.ca.email]);

  const handleSave = async () => {
    setError(null);
    setBusy(true);
    try {
      await assignCaEmail(profile.id, email);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update the assigned CA email.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!busy) onClose();
      }}
      title="Assign / Change CA Email"
      subtitle={`Link a real Chartered Accountant account to ${profile.shortName}. The CA must sign up with this exact email — RLS lets them open only lockers assigned to them.`}
      icon={<Calculator className="h-5 w-5" aria-hidden="true" />}
      size="md"
      hideClose={busy}
      closeOnBackdrop={!busy}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="emerald" onClick={() => void handleSave()} disabled={busy}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Calculator className="h-4 w-4" aria-hidden="true" />}
            {busy ? 'Saving…' : 'Save CA Email'}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-[12px] font-semibold text-red-800" role="alert">
            {error}
          </div>
        )}
        <label className="block">
          <span className="mb-1 block text-[11.5px] font-bold text-slate-700">Assigned CA email</span>
          <input
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') void handleSave();
            }}
            placeholder="ca@firm.in"
            className="field h-10 py-2 text-[12.5px] font-semibold"
            autoFocus
          />
          <span className="mt-1.5 block text-[10.5px] leading-relaxed text-slate-500">
            Leave blank and save to unassign. Changing the email removes the previous CA&apos;s access immediately via RLS.
          </span>
        </label>
      </div>
    </Modal>
  );
}
