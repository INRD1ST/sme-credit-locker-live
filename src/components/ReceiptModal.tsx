import { useMemo } from 'react';
import { Download, Printer, Receipt } from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  buildReceiptBodyHtml,
  downloadReceiptHtml,
  getReceiptTitle,
  printReceipt,
} from '../lib/compliance';
import { wrapPrintDocument } from '../lib/files';
import type { Filing } from '../types';
import { Button, Modal } from './ui';

export function ReceiptModal({
  filingId,
  onClose,
}: {
  filingId: string | null;
  onClose: () => void;
}) {
  const { profile, toast } = useApp();
  const filing = filingId ? profile.filings.find((item) => item.id === filingId) ?? null : null;
  const isPaid = filing?.status === 'paid';

  const html = useMemo(() => {
    if (!filing || !isPaid) return '';
    return wrapPrintDocument(getReceiptTitle(filing), buildReceiptBodyHtml(profile, filing));
  }, [filing, isPaid, profile]);

  const handleDownload = () => {
    if (!filing) return;
    downloadReceiptHtml(profile, filing);
    toast('Receipt downloaded as a print-ready HTML file.', 'success');
  };

  const handlePrint = () => {
    if (!filing) return;
    const opened = printReceipt(profile, filing);
    if (!opened) {
      toast('Print window was blocked — downloaded the receipt HTML instead.', 'warning');
      downloadReceiptHtml(profile, filing);
    }
  };

  return (
    <Modal
      open={Boolean(filing)}
      onClose={onClose}
      title={filing ? getReceiptTitle(filing) : 'Receipt'}
      subtitle={
        filing
          ? `${filing.type} · ${filing.periodLabel} · ${filing.challanNo ?? 'Sandbox receipt'}`
          : undefined
      }
      icon={<Receipt className="h-5 w-5" aria-hidden="true" />}
      size="2xl"
      footer={
        <>
          <Button variant="secondary" onClick={handleDownload} disabled={!isPaid}>
            <Download className="h-4 w-4" aria-hidden="true" />
            Download Receipt
          </Button>
          <Button variant="primary" onClick={handlePrint} disabled={!isPaid}>
            <Printer className="h-4 w-4" aria-hidden="true" />
            Print Receipt
          </Button>
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
        </>
      }
    >
      <ReceiptPreview filing={filing} isPaid={isPaid} html={html} />
    </Modal>
  );
}

function ReceiptPreview({
  filing,
  isPaid,
  html,
}: {
  filing: Filing | null;
  isPaid: boolean;
  html: string;
}) {
  if (!filing) return null;
  if (!isPaid) {
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-4 text-[12.5px] font-semibold text-amber-900">
        This filing is not marked Paid yet. Complete the sandbox payment first to generate the challan receipt.
      </div>
    );
  }
  return (
    <div className="space-y-3">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-[11.5px] font-medium text-slate-500">
        <span>Preview of the printable challan / acknowledgement below.</span>
        <span>Use Print → “Save as PDF” to archive a PDF copy.</span>
      </div>
      <iframe
        title={`Receipt preview — ${filing.type} ${filing.periodLabel}`}
        srcDoc={html}
        className="h-[560px] w-full rounded-xl border border-slate-200 bg-white"
      />
    </div>
  );
}
