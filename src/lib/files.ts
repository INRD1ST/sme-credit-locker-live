import { escapeHtml } from './format';

/* ------------------------------------------------------------------ */
/* Downloads & clipboard                                               */
/* ------------------------------------------------------------------ */

export function downloadBlob(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  window.setTimeout(() => {
    anchor.remove();
    URL.revokeObjectURL(url);
  }, 800);
}

export function downloadText(filename: string, content: string, mime = 'text/plain;charset=utf-8'): void {
  downloadBlob(filename, new Blob([content], { type: mime }));
}

export function downloadJson(filename: string, data: unknown): void {
  downloadText(filename, JSON.stringify(data, null, 2), 'application/json;charset=utf-8');
}

/** Convert a Blob to base64 (without the data-URL prefix) for vault backups. */
export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(reader.error ?? new Error('Could not read file blob.'));
    reader.readAsDataURL(blob);
  });
}

/** Rebuild a Blob from base64 data stored in a vault backup. */
export function base64ToBlob(base64: string, mimeType: string): Blob {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType || 'application/octet-stream' });
}

export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fall through to legacy copy
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.left = '-9999px';
    textarea.style.top = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    textarea.remove();
    return ok;
  } catch {
    return false;
  }
}

/* ------------------------------------------------------------------ */
/* IndexedDB blob store for locally uploaded originals                 */
/* ------------------------------------------------------------------ */

const DB_NAME = 'sme_credit_locker_files_v1';
const STORE_NAME = 'files';

function openFileDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable in this browser.'));
      return;
    }
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Unable to open file store.'));
  });
}

export async function saveFileBlob(id: string, blob: Blob): Promise<boolean> {
  try {
    const db = await openFileDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(blob, id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Unable to store file.'));
      tx.onabort = () => reject(tx.error ?? new Error('File store transaction aborted.'));
    });
    db.close();
    return true;
  } catch {
    return false;
  }
}

export async function getFileBlob(id: string): Promise<Blob | null> {
  try {
    const db = await openFileDb();
    const blob = await new Promise<Blob | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const request = tx.objectStore(STORE_NAME).get(id);
      request.onsuccess = () => resolve((request.result as Blob | undefined) ?? null);
      request.onerror = () => reject(request.error ?? new Error('Unable to read file.'));
    });
    db.close();
    return blob;
  } catch {
    return null;
  }
}

export async function deleteFileBlob(id: string): Promise<void> {
  try {
    const db = await openFileDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    });
    db.close();
  } catch {
    // best-effort cleanup
  }
}

/* ------------------------------------------------------------------ */
/* Printable HTML documents                                            */
/* ------------------------------------------------------------------ */

export const PRINT_BASE_CSS = `
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; }
  body {
    font-family: "Manrope", "Segoe UI", Arial, sans-serif;
    color: #0f1c2e;
    background: #eef2f7;
    font-size: 12.5px;
    line-height: 1.55;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .sheet {
    max-width: 860px;
    margin: 28px auto;
    background: #ffffff;
    border: 1px solid #dbe3ee;
    border-radius: 14px;
    overflow: hidden;
    box-shadow: 0 18px 50px -30px rgba(8, 23, 43, 0.35);
  }
  .sheet-head {
    background: #0b1f3a;
    color: #ffffff;
    padding: 26px 32px;
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 24px;
  }
  .sheet-head h1 { margin: 0; font-size: 21px; letter-spacing: -0.01em; }
  .sheet-head p { margin: 5px 0 0; color: #b9c9dd; font-size: 11.5px; }
  .brand { display: flex; align-items: center; gap: 12px; }
  .brand-mark {
    width: 38px; height: 38px; border-radius: 10px; background: #17385f;
    display: flex; align-items: center; justify-content: center;
    border: 1px solid rgba(52, 211, 153, 0.45);
  }
  .brand-mark svg { width: 22px; height: 22px; }
  .head-right { text-align: right; font-size: 11px; color: #cfe0f2; text-align: right; }
  .pill {
    display: inline-block; padding: 3px 9px; border-radius: 999px; font-size: 10px;
    font-weight: 700; letter-spacing: 0.04em; text-transform: uppercase;
  }
  .pill-green { background: #d9f5e9; color: #08664a; }
  .pill-amber { background: #fef1d6; color: #92510a; }
  .pill-navy { background: #e3ebf6; color: #17385f; }
  .pill-red { background: #fde4e4; color: #9b1c1c; }
  .sheet-body { padding: 26px 32px 30px; }
  .sandbox-note {
    background: #fff8e7; border: 1px dashed #e4b34b; color: #7a4d05;
    padding: 9px 13px; border-radius: 9px; font-size: 11px; margin-bottom: 20px;
  }
  h2 { font-size: 13px; margin: 22px 0 8px; color: #0b1f3a; letter-spacing: 0.02em; }
  h2:first-child { margin-top: 0; }
  .muted { color: #64748b; }
  .mono { font-family: "IBM Plex Mono", Consolas, monospace; }
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px 28px; }
  .grid-3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px 20px; }
  .kv { padding: 7px 0; border-bottom: 1px solid #edf1f6; }
  .kv .k { font-size: 9.5px; text-transform: uppercase; letter-spacing: 0.08em; color: #64748b; font-weight: 700; }
  .kv .v { font-size: 12.5px; font-weight: 600; margin-top: 2px; word-break: break-word; }
  table { width: 100%; border-collapse: collapse; margin-top: 8px; }
  th {
    text-align: left; font-size: 9.5px; text-transform: uppercase; letter-spacing: 0.07em;
    color: #475569; background: #f5f7fa; padding: 8px 10px; border-bottom: 1px solid #dbe3ee;
  }
  td { padding: 8px 10px; border-bottom: 1px solid #edf1f6; vertical-align: top; }
  td.num, th.num { text-align: right; }
  .total-row td { font-weight: 800; background: #f5f7fa; border-top: 1px solid #cbd5e1; }
  .hash { font-family: "IBM Plex Mono", Consolas, monospace; font-size: 9.5px; word-break: break-all; color: #334155; }
  .box { background: #f6f8fb; border: 1px solid #e1e8f0; border-radius: 10px; padding: 14px 16px; }
  .box-amber { background: #fffaf0; border-color: #f1d39a; }
  .box-green { background: #f1fbf7; border-color: #b8e6d5; }
  .big { font-size: 23px; font-weight: 800; letter-spacing: -0.02em; color: #0b1f3a; }
  .eq { display: flex; gap: 12px; margin: 14px 0; }
  .eq .item { flex: 1; border: 1px solid #dfe6ef; border-radius: 10px; padding: 12px 14px; background: #fff; }
  .eq .item .lbl { font-size: 9.5px; text-transform: uppercase; letter-spacing: 0.07em; color: #64748b; font-weight: 700; }
  .eq .item .val { font-size: 18px; font-weight: 800; margin-top: 4px; color: #0b1f3a; }
  .eq .item.net { background: #0b1f3a; color: #fff; border-color: #0b1f3a; }
  .eq .item.net .lbl { color: #a9c0da; }
  .eq .item.net .val { color: #6ee7b7; }
  .sign-row { display: flex; justify-content: space-between; gap: 30px; margin-top: 38px; }
  .sign { flex: 1; border-top: 1px solid #94a3b8; padding-top: 6px; font-size: 10.5px; color: #475569; }
  .footer { margin-top: 26px; padding-top: 14px; border-top: 1px solid #e2e8f0; font-size: 9.5px; color: #7b8798; line-height: 1.6; }
  ul { margin: 6px 0 0; padding-left: 18px; }
  li { margin-bottom: 4px; }
  .section { margin-top: 20px; }
  .keep { page-break-inside: avoid; }
  .toolbar {
    max-width: 860px; margin: 16px auto 0; display: flex; gap: 8px; justify-content: flex-end;
  }
  .toolbar button {
    border: 1px solid #cbd5e1; background: #fff; border-radius: 8px; padding: 8px 14px;
    font-family: inherit; font-size: 12px; font-weight: 700; cursor: pointer;
  }
  @media print {
    body { background: #ffffff; -webkit-print-color-adjust: exact; print-color-adjust: exact; font-variant-numeric: tabular-nums; }
    .sheet { margin: 0 auto; border: none; border-radius: 0; box-shadow: none; max-width: 100%; }
    .no-print, .toolbar, button { display: none !important; }
    .section, .card, .keep, tr { break-inside: avoid; }
    @page { size: A4 portrait; margin: 12mm; }
  }
  @media (max-width: 640px) {
    .sheet-head { flex-direction: column; padding: 20px; }
    .sheet-body { padding: 20px; }
    .grid, .grid-3, .eq { grid-template-columns: 1fr; display: grid; }
    .eq { display: block; }
    .eq .item { margin-bottom: 8px; }
  }
`;

export function wrapPrintDocument(title: string, bodyHtml: string): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeHtml(title)}</title>
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
<link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500;600&family=Manrope:wght@400;500;600;700;800&display=swap" rel="stylesheet" />
<style>${PRINT_BASE_CSS}</style>
</head>
<body>${bodyHtml}</body>
</html>`;
}

/**
 * Open a print-ready document in a new window and trigger the print dialog.
 * Returns false if the popup was blocked so callers can fall back to a download.
 */
export function printHtmlDocument(title: string, bodyHtml: string, autoPrint = true): boolean {
  const win = window.open('', '_blank', 'width=980,height=1100,scrollbars=yes,resizable=yes');
  if (!win) return false;
  win.document.open();
  win.document.write(wrapPrintDocument(title, bodyHtml));
  win.document.close();
  win.focus();
  if (autoPrint) {
    window.setTimeout(() => {
      try {
        win.print();
      } catch {
        // user can still print from the opened window
      }
    }, 550);
  }
  return true;
}

export const BRAND_MARK_SVG = `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><path d="M32 9l18 6.8V29c0 12-7.7 21.4-18 26-10.3-4.6-18-14-18-26V15.8L32 9z" fill="none" stroke="#34D399" stroke-width="4" stroke-linejoin="round" fill-opacity="0"/><path d="M23.5 31.5l5.5 5.5L41 24.5" fill="none" stroke="#ffffff" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
