import type {
  Filing,
  FinancialMetrics,
  PaymentMode,
  Profile,
  ProfileAnalytics,
  TaxSummary,
} from '../types';
import { BRAND_MARK_SVG, downloadText, printHtmlDocument, wrapPrintDocument } from './files';
import {
  escapeHtml,
  formatDate,
  formatDateTime,
  formatLakhs,
  formatNumberIN,
  formatPct,
  formatRatioPlain,
  getDaysUntil,
  getFinancialYearLabel,
  getMonthYearLabel,
  round2,
} from './format';
import { randomHex } from './crypto';

function randomDigits(length: number): string {
  let out = '';
  for (let i = 0; i < length; i += 1) out += Math.floor(Math.random() * 10).toString();
  return out;
}

export function generateChallanNumber(filing: Filing, now: Date = new Date()): string {
  const fy = getFinancialYearLabel(now).replace('FY ', '').replace('-', '');
  switch (filing.type) {
    case 'GSTR-1':
      return `ACK-${fy}-${randomHex(3).toUpperCase()}`;
    case 'GSTR-3B':
      return `PMT06-${fy}-${randomHex(4).toUpperCase()}`;
    case 'Advance Tax':
      return `ITNS280-ADV-${randomHex(4).toUpperCase()}`;
    case 'ITR':
      return `ITNS280-SA-${randomHex(4).toUpperCase()}`;
  }
}

export function generateUtr(filing: Filing): string {
  return filing.type === 'GSTR-1' ? `GSTN${randomDigits(10)}` : randomDigits(12);
}

export function getPaymentModeLabel(filing: Filing): string {
  if (filing.paymentMode === 'UPI') return 'UPI (BHIM UPI — Sandbox)';
  if (filing.paymentMode === 'NetBanking') return 'NetBanking (Sandbox)';
  if (filing.paymentMode === 'GSTN Portal') return 'GSTN Portal (Filed)';
  return '—';
}

export function getReceiptTitle(filing: Filing): string {
  if (filing.type === 'GSTR-1') return 'GSTR-1 Filing Acknowledgement';
  if (filing.type === 'GSTR-3B') return 'GST Challan Receipt — Form PMT-06';
  if (filing.type === 'Advance Tax') return 'Income Tax Challan Receipt — ITNS 280 (Advance Tax)';
  return 'Income Tax Challan Receipt — ITNS 280 (Self-Assessment Tax)';
}

export function isTaxPayment(filing: Filing): boolean {
  return filing.type !== 'GSTR-1';
}

export interface GstBreakup {
  taxableTurnover: number;
  gstRatePct: number;
  outputGst: number;
  eligibleItc: number;
  netPayable: number;
  cgst: number;
  sgst: number;
}

/** Reconstruct the GST breakup from the filing amount and the profile's effective GST / ITC assumptions. */
export function deriveGstBreakup(profile: Profile, filing: Filing): GstBreakup {
  const fin = profile.financials;
  const itcRatio = Math.min(0.95, Math.max(0, fin.itcRatioPct / 100));
  const net = filing.amount;
  const output = itcRatio < 1 ? round2(net / (1 - itcRatio)) : net;
  const itc = round2(Math.max(0, output - net));
  const rate = fin.gstRatePct > 0 ? fin.gstRatePct : 18;
  const taxable = round2(output / (rate / 100));
  return {
    taxableTurnover: taxable,
    gstRatePct: rate,
    outputGst: output,
    eligibleItc: itc,
    netPayable: net,
    cgst: round2(net / 2),
    sgst: round2(net / 2),
  };
}

/* ------------------------------------------------------------------ */
/* Challan / filing receipt                                            */
/* ------------------------------------------------------------------ */

export function buildReceiptBodyHtml(profile: Profile, filing: Filing): string {
  const paidAmount = filing.amountPaid ?? filing.amount;
  const paidAt = filing.paidAt ?? new Date().toISOString();
  const isGst3b = filing.type === 'GSTR-3B';
  const isGstr1 = filing.type === 'GSTR-1';
  const gstBreakup = isGst3b ? deriveGstBreakup(profile, filing) : null;

  const breakdownHtml = isGst3b && gstBreakup
    ? `
      <div class="section keep">
        <h2>Tax computation</h2>
        <div class="eq">
          <div class="item"><div class="lbl">Taxable turnover (GSTR-3B)</div><div class="val">${formatLakhs(gstBreakup.taxableTurnover)}</div></div>
          <div class="item"><div class="lbl">Output GST @ ${formatNumberIN(gstBreakup.gstRatePct, 0)}%</div><div class="val">${formatLakhs(gstBreakup.outputGst)}</div></div>
          <div class="item"><div class="lbl">Less: Eligible ITC</div><div class="val">− ${formatLakhs(gstBreakup.eligibleItc)}</div></div>
          <div class="item net"><div class="lbl">Net GST payable</div><div class="val">${formatLakhs(gstBreakup.netPayable)}</div></div>
        </div>
        <table>
          <thead><tr><th>Head</th><th class="num">Amount (₹)</th></tr></thead>
          <tbody>
            <tr><td>Central GST (CGST)</td><td class="num">${formatNumberIN(gstBreakup.cgst * 100000, 2)}</td></tr>
            <tr><td>State GST (SGST)</td><td class="num">${formatNumberIN(gstBreakup.sgst * 100000, 2)}</td></tr>
            <tr class="total-row"><td>Total amount paid</td><td class="num">${formatNumberIN(paidAmount * 100000, 2)}</td></tr>
          </tbody>
        </table>
      </div>`
    : isGstr1
      ? `
      <div class="section keep">
        <h2>Filing summary</h2>
        <table>
          <thead><tr><th>Particulars</th><th class="num">Value</th></tr></thead>
          <tbody>
            <tr><td>Return type</td><td class="num">GSTR-1 — Outward supplies</td></tr>
            <tr><td>Tax period</td><td class="num">${escapeHtml(filing.periodLabel)}</td></tr>
            <tr><td>Tax / fee payable</td><td class="num">₹0.00 (return filing only)</td></tr>
            <tr class="total-row"><td>Amount paid</td><td class="num">₹0.00</td></tr>
          </tbody>
        </table>
      </div>`
      : `
      <div class="section keep">
        <h2>Payment summary</h2>
        <table>
          <thead><tr><th>Head</th><th class="num">Amount (₹)</th></tr></thead>
          <tbody>
            <tr><td>${escapeHtml(filing.type)} — ${escapeHtml(filing.periodLabel)}</td><td class="num">${formatNumberIN(filing.amount * 100000, 2)}</td></tr>
            <tr><td>Interest / late fee</td><td class="num">₹0.00</td></tr>
            <tr class="total-row"><td>Total amount paid</td><td class="num">${formatNumberIN(paidAmount * 100000, 2)}</td></tr>
          </tbody>
        </table>
      </div>`;

  return `
  <div class="sheet">
    <div class="sheet-head">
      <div class="brand">
        <div class="brand-mark">${BRAND_MARK_SVG}</div>
        <div>
          <h1>SME Credit Locker</h1>
          <p>${escapeHtml(getReceiptTitle(filing))}</p>
        </div>
      </div>
      <div class="head-right">
        <span class="pill pill-green">Paid · Sandbox</span>
        <div style="margin-top:8px;">Receipt generated<br/>${escapeHtml(formatDateTime(new Date()))}</div>
      </div>
    </div>
    <div class="sheet-body">
      <div class="sandbox-note"><strong>Sandbox payment receipt.</strong> This is a simulated payment generated by SME Credit Locker's sandbox gateway for demonstration. No real money was debited and this receipt is not valid for statutory filing.</div>

      <div class="grid">
        <div>
          <div class="kv"><div class="k">Receipt / Challan number</div><div class="v mono">${escapeHtml(filing.challanNo ?? '—')}</div></div>
          <div class="kv"><div class="k">UTR / Bank reference</div><div class="v mono">${escapeHtml(filing.utr ?? '—')}</div></div>
          <div class="kv"><div class="k">Taxpayer / Borrower</div><div class="v">${escapeHtml(profile.legalName)}</div></div>
          <div class="kv"><div class="k">GSTIN / PAN</div><div class="v mono">${escapeHtml(profile.gstin)} · ${escapeHtml(profile.pan)}</div></div>
          <div class="kv"><div class="k">Entity type</div><div class="v">${escapeHtml(profile.entityType)}</div></div>
        </div>
        <div>
          <div class="kv"><div class="k">Filing / Payment</div><div class="v">${escapeHtml(filing.type)} — ${escapeHtml(filing.periodLabel)}</div></div>
          <div class="kv"><div class="k">Due date</div><div class="v">${escapeHtml(formatDate(filing.dueDate))}</div></div>
          <div class="kv"><div class="k">Paid on</div><div class="v">${escapeHtml(formatDateTime(paidAt))}</div></div>
          <div class="kv"><div class="k">Payment mode</div><div class="v">${escapeHtml(getPaymentModeLabel(filing))}</div></div>
          <div class="kv"><div class="k">Amount paid</div><div class="v" style="font-size:19px;color:#08664a;">${formatLakhs(paidAmount)} <span class="muted" style="font-size:11px;font-weight:500;">(₹${formatNumberIN(paidAmount * 100000, 2)})</span></div></div>
        </div>
      </div>

      ${breakdownHtml}

      <div class="sign-row">
        <div class="sign">Authorised signatory — SME Credit Locker<br/><span class="muted">Sandbox Payment Gateway (simulated)</span></div>
        <div class="sign">Taxpayer acknowledgement<br/><span class="muted">${escapeHtml(profile.legalName)}</span></div>
      </div>

      <div class="footer">
        Filing reference: ${escapeHtml(filing.id)}. This receipt is stored with the Compliance Copilot and can be regenerated at any time. For statutory payments, always use the official GST portal (gst.gov.in) or income-tax e-filing portal (incometax.gov.in) and retain the government-issued challan / acknowledgement.
      </div>
    </div>
  </div>`;
}

export function downloadReceiptHtml(profile: Profile, filing: Filing): void {
  const html = wrapPrintDocument(getReceiptTitle(filing), buildReceiptBodyHtml(profile, filing));
  const safeName = `${filing.type.replace(/\s+/g, '-')}_${filing.periodLabel.replace(/[^A-Za-z0-9]+/g, '-')}_${filing.challanNo ?? 'receipt'}.html`;
  downloadText(safeName, html, 'text/html;charset=utf-8');
}

export function printReceipt(profile: Profile, filing: Filing): boolean {
  return printHtmlDocument(getReceiptTitle(filing), buildReceiptBodyHtml(profile, filing), true);
}

/* ------------------------------------------------------------------ */
/* Payment simulation                                                  */
/* ------------------------------------------------------------------ */

export interface PaymentReceipt {
  filingId: string;
  challanNo: string;
  utr: string;
  paidAt: string;
  paymentMode: PaymentMode;
  amount: number;
}

export function createPaymentReceipt(
  filing: Filing,
  paymentMode: PaymentMode,
  now: Date = new Date(),
): PaymentReceipt {
  return {
    filingId: filing.id,
    challanNo: generateChallanNumber(filing, now),
    utr: generateUtr(filing),
    paidAt: now.toISOString(),
    paymentMode,
    amount: filing.amount,
  };
}

/* ------------------------------------------------------------------ */
/* Auto-CA Sync brief                                                  */
/* ------------------------------------------------------------------ */

export interface CaBrief {
  to: string;
  firm: string;
  subject: string;
  text: string;
  signature: string;
  generatedAt: string;
}

export function caSignature(profile: Profile, analytics: ProfileAnalytics): string {
  const m = analytics.metrics;
  return [
    analytics.score.total,
    m.gstBankVariancePct.toFixed(2),
    m.gstr1Vs3bPct.toFixed(2),
    m.dscr.toFixed(2),
    m.currentRatio.toFixed(2),
    m.debtToEquity.toFixed(2),
    analytics.taxSummary.netPayable.toFixed(2),
    analytics.compliance.overdueCount,
    analytics.compliance.paidCount,
    profile.missingInvoices.length,
  ].join('|');
}

function describeMetrics(m: FinancialMetrics, analytics: ProfileAnalytics): string[] {
  const lines = [
    `Bank credits (12M): ${formatLakhs(m.annualBankCredits)} vs GSTR-3B turnover ${formatLakhs(m.gstTurnover)} — variance ${formatPct(m.gstBankVariancePct)} (${m.gstBankVarianceFlag ? 'ABOVE the 12% threshold' : 'within the 12% threshold'}).`,
    `GSTR-1 turnover: ${formatLakhs(m.gstr1Turnover)} vs GSTR-3B ${formatLakhs(m.gstTurnover)} — gap ${formatPct(m.gstr1Vs3bPct)} (${m.gstr1MismatchFlag ? 'needs reconciliation' : 'within tolerance'}).`,
    `Book revenue: ${formatLakhs(m.balanceSheetRevenue)} · EBITDA ${formatLakhs(m.ebitda)} (${formatPct(m.ebitdaMarginPct)} margin) · DSCR ${m.dscr >= 90 ? 'Nil debt' : formatRatioPlain(m.dscr)}.`,
    `Current ratio ${formatRatioPlain(m.currentRatio)} · Debt-to-equity ${m.debtToEquity >= 90 ? 'negative net worth' : formatRatioPlain(m.debtToEquity)} · Discipline score ${m.disciplineScore}/100.`,
    `Credit Readiness Score: ${analytics.score.total}/100 (${analytics.score.band}) · Indicative eligible exposure: ${formatLakhs(analytics.exposure.total)}.`,
  ];
  return lines;
}

export function buildCaBrief(profile: Profile, analytics: ProfileAnalytics, now: Date): CaBrief {
  const m = analytics.metrics;
  const tax = analytics.taxSummary;
  const monthLabel = getMonthYearLabel(now);
  const subject = `Compliance & credit reconciliation brief — ${monthLabel} — ${profile.shortName}`;
  const unpaid = profile.filings
    .filter((filing) => filing.status === 'unpaid')
    .sort((a, b) => new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime());
  const recentPaid = profile.filings
    .filter((filing) => filing.status === 'paid')
    .sort((a, b) => new Date(b.paidAt ?? b.dueDate).getTime() - new Date(a.paidAt ?? a.dueDate).getTime())
    .slice(0, 4);

  const missingTotal = profile.missingInvoices.reduce((total, invoice) => total + invoice.gstAmount, 0);

  const lines: string[] = [];
  lines.push(`To: ${profile.ca.name} <${profile.ca.email}>`);
  lines.push(`Firm: ${profile.ca.firm}`);
  lines.push(`From: ${profile.legalName}`);
  lines.push(`GSTIN: ${profile.gstin} | PAN: ${profile.pan} | Udyam: ${profile.udyam}`);
  lines.push(`Subject: ${subject}`);
  lines.push('');
  lines.push(`Dear ${profile.ca.name.replace(/^CA\s+/i, 'CA ')},`);
  lines.push('');
  lines.push(
    `Please review the reconciled position below before the next statutory filing and our lender submission. The figures have been auto-reconciled from the document vault, Account Aggregator bank data and current books (sandbox environment).`,
  );
  lines.push('');
  lines.push('1) RECONCILIATION SNAPSHOT');
  describeMetrics(m, analytics).forEach((line) => lines.push(`- ${line}`));
  lines.push('');
  lines.push('2) GST & TAX POSITION');
  lines.push(
    `- GSTR-3B ${tax.periodLabel}: taxable turnover ${formatLakhs(tax.taxableTurnover)} · Output GST ${formatLakhs(tax.outputGst)} @ ${formatNumberIN(tax.gstRatePct, 0)}% · Eligible ITC ${formatLakhs(tax.eligibleItc)} (${formatNumberIN(tax.itcRatioPct, 0)}%) · Net payable ${formatLakhs(tax.netPayable)}.`,
  );
  const gstr3bFiling = profile.filings.find(
    (filing) => filing.type === 'GSTR-3B' && filing.periodLabel === tax.periodLabel,
  );
  if (gstr3bFiling) {
    const days = getDaysUntil(gstr3bFiling.dueDate, now);
    const status =
      gstr3bFiling.status === 'paid'
        ? `Paid on ${formatDate(gstr3bFiling.paidAt ?? gstr3bFiling.dueDate)} (Challan ${gstr3bFiling.challanNo ?? '—'})`
        : days < 0
          ? `OVERDUE by ${Math.abs(days)} day(s)`
          : days === 0
            ? 'Due today'
            : `Due in ${days} day(s)`;
    lines.push(`- GSTR-3B ${tax.periodLabel} status: ${status}.`);
  }
  lines.push(
    `- Indicative annual tax provision: ${formatLakhs(m.estimatedAnnualTax)} (25% + 4% cess on EBITDA less notional 10% of revenue for depreciation/interest). Confirm the final computation.`,
  );
  lines.push('');
  lines.push('3) PENDING FILINGS / PAYMENTS');
  if (unpaid.length === 0) {
    lines.push('- No pending filings. All tracked returns and challans are paid.');
  } else {
    unpaid.forEach((filing) => {
      const days = getDaysUntil(filing.dueDate, now);
      const timing =
        days < 0 ? `OVERDUE by ${Math.abs(days)} day(s)` : days === 0 ? 'due today' : `due in ${days} day(s)`;
      lines.push(
        `- ${filing.type} — ${filing.periodLabel}: ${formatLakhs(filing.amount)} · due ${formatDate(filing.dueDate)} (${timing}).`,
      );
    });
  }
  if (recentPaid.length > 0) {
    lines.push(
      `- Recently paid / filed: ${recentPaid
        .map(
          (filing) =>
            `${filing.type} ${filing.periodLabel} — ${formatLakhs(filing.amountPaid ?? filing.amount)}${filing.challanNo ? ` (${filing.challanNo})` : ''}`,
        )
        .join('; ')}.`,
    );
  }
  lines.push('');
  lines.push(`4) MISSING ITC INVOICES TO FOLLOW UP (GST at risk: ${formatLakhs(missingTotal)})`);
  if (profile.missingInvoices.length === 0) {
    lines.push('- None identified in the current reconciliation cycle.');
  } else {
    profile.missingInvoices.forEach((invoice) => {
      lines.push(
        `- ${invoice.vendor} | Invoice ${invoice.invoiceNo} | ${formatDate(invoice.invoiceDate)} | Taxable ${formatLakhs(invoice.taxableValue)} | GST ${formatLakhs(invoice.gstAmount)} | ${invoice.issue}.`,
      );
    });
  }
  lines.push('');
  lines.push('5) ACTION ITEMS & SIGN-OFFS REQUIRED');
  if (m.gstBankVarianceFlag) {
    lines.push(
      `- [ ] Reconcile bank credits of ${formatLakhs(m.annualBankCredits)} against GSTR-3B turnover of ${formatLakhs(m.gstTurnover)} (gap ${formatLakhs(Math.abs(m.gstBankGap))}); confirm non-GST receipts and advise on any DRC-03 / amendment.`,
    );
  }
  if (m.gstr1MismatchFlag) {
    lines.push('- [ ] Confirm the GSTR-1 vs GSTR-3B timing differences and correct the next return cycle.');
  }
  if (profile.missingInvoices.length > 0) {
    lines.push('- [ ] Follow up with vendors on missing GSTR-1 filings and confirm ITC eligibility before the next GSTR-3B.');
  }
  if (analytics.compliance.overdueCount > 0) {
    lines.push('- [ ] Clear overdue statutory dues, confirm late fee / interest and retain the official challans.');
  }
  const advancePending = unpaid.filter((filing) => filing.type === 'Advance Tax');
  if (advancePending.length > 0) {
    lines.push('- [ ] Confirm the advance-tax instalment working and payment schedule.');
  }
  lines.push('- [ ] Review and certify the provisional financials (revenue, EBITDA, debt and net worth) used for the credit assessment.');
  lines.push('- [ ] Confirm the ITR position and any self-assessment tax payable for the current assessment year.');
  lines.push('');
  lines.push('6) CREDIT READINESS CONTEXT');
  const topFlags = analytics.redFlags.slice(0, 3);
  if (topFlags.length === 0) {
    lines.push('- No material underwriting red flags detected. Documentation and ratios are bank-ready.');
  } else {
    topFlags.forEach((flag) => lines.push(`- ${flag.title}. Suggested fix: ${flag.fix}`));
  }
  lines.push('');
  lines.push('Please reply with your confirmation or corrections so we can lock the numbers for filing and lender sharing.');
  lines.push('');
  lines.push('Regards,');
  lines.push(`${profile.legalName}`);
  lines.push(`Prepared with SME Credit Locker — AI Compliance Copilot (sandbox; not a substitute for professional advice).`);

  return {
    to: profile.ca.email,
    firm: profile.ca.firm,
    subject,
    text: lines.join('\n'),
    signature: caSignature(profile, analytics),
    generatedAt: now.toISOString(),
  };
}

/** Optional helper used by the tax summary card to reconcile Output GST − ITC = Net. */
export function netGstPayable(summary: TaxSummary): number {
  return round2(Math.max(0, summary.outputGst - summary.eligibleItc));
}
