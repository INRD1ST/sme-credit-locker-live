import { getLender, getScope } from '../data/catalog';
import type { Profile, ProfileAnalytics } from '../types';
import type { LenderMemo } from './access';
import { BRAND_MARK_SVG, printHtmlDocument } from './files';
import {
  escapeHtml,
  formatDateTime,
  formatLakhs,
  formatNumberIN,
  formatPct,
  formatRatioPlain,
} from './format';

export function buildLenderMemoBodyHtml(
  profile: Profile,
  _analytics: ProfileAnalytics,
  memo: LenderMemo,
  now: Date,
): string {
  if (!memo.available || !memo.metrics || !memo.score || !memo.exposure) {
    return `<div class="sheet"><div class="sheet-body"><div class="sandbox-note">This memo is not available under the active consent.</div></div></div>`;
  }
  const m = memo.metrics;
  const score = memo.score;
  const exposure = memo.exposure;
  const hasGst = memo.scopes.includes('gst');
  const hasFinancials = memo.scopes.includes('financials');
  const lender = getLender(memo.lenderId);

  const ratioRows: Array<[string, string]> = [
    ['Monthly Average Balance (MAB)', formatLakhs(m.mab)],
    ['Annual bank credits (12M)', formatLakhs(m.annualBankCredits)],
    ['Monthly debt service', formatLakhs(m.monthlyDebtService)],
    ['Annual debt service', formatLakhs(m.annualDebtService)],
    ['Debt Service Coverage Ratio (DSCR)', m.dscr >= 90 ? 'Nil debt' : `${formatRatioPlain(m.dscr)}`],
    ['Current ratio', m.currentRatio >= 90 ? 'Nil current liabilities' : `${formatRatioPlain(m.currentRatio)}`],
    ['Debt-to-equity', m.debtToEquity >= 90 ? 'Negative net worth' : `${formatRatioPlain(m.debtToEquity)}`],
    ['Cheque bounce / EMI discipline score', `${m.disciplineScore}/100 (${m.chequeBounces} bounces, ${m.emiDelays} EMI delays)`],
    ['Debtor days', `${m.debtorDays} days`],
  ];
  if (hasGst && m.gstTurnover !== undefined) {
    ratioRows.push(
      ['GSTR-3B turnover (12M)', formatLakhs(m.gstTurnover)],
      ['GSTR-1 turnover (12M)', formatLakhs(m.gstr1Turnover ?? 0)],
      ['GST vs bank credit variance', `${formatPct(m.gstBankVariancePct ?? 0)} ${(m.gstBankVariancePct ?? 0) > 12 ? '(FLAG > 12%)' : '(within 12%)'}`],
      ['GSTR-1 vs GSTR-3B variance', `${formatPct(m.gstr1Vs3bPct ?? 0)} ${(m.gstr1Vs3bPct ?? 0) > 5 ? '(FLAG > 5%)' : '(within 5%)'}`],
    );
  }
  if (hasFinancials && m.balanceSheetRevenue !== undefined) {
    ratioRows.push(
      ['Balance sheet revenue (12M)', formatLakhs(m.balanceSheetRevenue)],
      ['EBITDA', formatLakhs(m.ebitda ?? 0)],
    );
  }

  const productsHtml = exposure.products
    .map(
      (product) => `
      <tr>
        <td><strong>${escapeHtml(product.name)}</strong><br/><span class="muted">${escapeHtml(product.formula)}</span></td>
        <td class="num"><strong>${formatLakhs(product.eligible)}</strong></td>
        <td class="num">${formatLakhs(product.min)} – ${formatLakhs(product.max)}</td>
        <td class="num">${formatNumberIN(product.sharePct, 1)}%</td>
      </tr>`,
    )
    .join('');

  const flagsHtml =
    memo.redFlags.length > 0
      ? memo.redFlags
          .map(
            (flag) => `
        <tr>
          <td><span class="pill ${flag.severity === 'critical' || flag.severity === 'high' ? 'pill-red' : 'pill-amber'}">${escapeHtml(flag.severity)}</span></td>
          <td><strong>${escapeHtml(flag.title)}</strong><br/><span class="muted">${escapeHtml(flag.detail)}</span><br/><strong>Fix:</strong> ${escapeHtml(flag.fix)}</td>
        </tr>`,
          )
          .join('')
      : `<tr><td colspan="2"><span class="pill pill-green">Clear</span> No material red flags within the consented scope.</td></tr>`;

  const offersHtml = memo.offers
    .map(
      (offer) => `
      <tr>
        <td><strong>${escapeHtml(offer.lenderName)}</strong> <span class="muted">(${escapeHtml(offer.lenderCategory)})</span><br/><span class="muted">${escapeHtml(offer.productName)}</span></td>
        <td class="num">${offer.maxLimit > 0 ? formatLakhs(offer.maxLimit) : '—'}</td>
        <td class="num">${formatNumberIN(offer.rateMin, 2)}–${formatNumberIN(offer.rateMax, 2)}%</td>
        <td class="num">${offer.approvalProbability}%<br/><span class="muted">${escapeHtml(offer.matchLabel)}</span></td>
      </tr>`,
    )
    .join('');

  const hashesHtml =
    memo.verificationHashes.length > 0
      ? memo.verificationHashes
          .map(
            (doc) => `
        <tr>
          <td><strong>${escapeHtml(doc.name)}</strong><br/><span class="muted">${escapeHtml(doc.category)} · ${escapeHtml(doc.period)} · uploaded ${escapeHtml(formatDateTime(doc.uploadedAt))}</span></td>
          <td><span class="pill pill-green">${doc.verified ? 'SHA-256 verified' : 'Unverified'}</span></td>
          <td class="hash">${escapeHtml(doc.sha256)}</td>
        </tr>`,
          )
          .join('')
      : `<tr><td colspan="3">No documents shared under the active consent.</td></tr>`;

  const conditionsHtml = memo.conditions.map((condition) => `<li>${escapeHtml(condition)}</li>`).join('');

  return `
  <div class="sheet">
    <div class="sheet-head">
      <div class="brand">
        <div class="brand-mark">${BRAND_MARK_SVG}</div>
        <div>
          <h1>AI Credit Exposure Memo</h1>
          <p>SME Credit Locker · Consent-gated underwriting memo</p>
        </div>
      </div>
      <div class="head-right">
        <span class="pill pill-green">Confidential</span>
        <div style="margin-top:8px;">${escapeHtml(memo.memoId)}<br/>Generated ${escapeHtml(formatDateTime(now))}</div>
      </div>
    </div>
    <div class="sheet-body">
      <div class="sandbox-note"><strong>Consent-gated memo.</strong> Prepared for ${escapeHtml(memo.lenderName)} using only the data scopes actively consented by ${escapeHtml(profile.legalName)}. Model outputs are decision support, not a sanction letter. Figures are in ₹ Lakhs unless stated. Sandbox data is simulated.</div>

      <div class="grid">
        <div>
          <div class="kv"><div class="k">Borrower</div><div class="v">${escapeHtml(profile.legalName)}</div></div>
          <div class="kv"><div class="k">Entity type / segment</div><div class="v">${escapeHtml(profile.entityType)} · ${escapeHtml(profile.segment)}</div></div>
          <div class="kv"><div class="k">Location</div><div class="v">${escapeHtml(profile.city)}, ${escapeHtml(profile.state)}</div></div>
        </div>
        <div>
          <div class="kv"><div class="k">Prepared for</div><div class="v">${escapeHtml(memo.lenderName)} (${escapeHtml(lender.category)})</div></div>
          <div class="kv"><div class="k">Consent scopes</div><div class="v">${escapeHtml(memo.scopes.map((scopeId) => getScope(scopeId).label).join(', '))}</div></div>
          <div class="kv"><div class="k">Access mode / expiry</div><div class="v">${memo.readOnly ? 'Read-only' : 'Download permitted'} · valid until ${escapeHtml(formatDateTime(memo.expiresAt ?? ''))}</div></div>
        </div>
      </div>

      <div class="section keep">
        <h2>1. Assessment summary</h2>
        <div class="eq">
          <div class="item"><div class="lbl">Readiness score</div><div class="val">${score.total} / 100</div><div class="muted">${escapeHtml(score.band)} · Grade ${escapeHtml(score.grade)}</div></div>
          <div class="item"><div class="lbl">Indicative exposure</div><div class="val">${formatLakhs(exposure.total)}</div><div class="muted">Across 3 facilities</div></div>
          <div class="item net"><div class="lbl">Red flags in scope</div><div class="val">${memo.redFlags.length}</div><div style="color:#b9c9dd;font-size:10px;">Consented data only</div></div>
        </div>
        <p style="margin:8px 0 0;">${escapeHtml(score.summary)}</p>
      </div>

      <div class="section keep">
        <h2>2. Estimated eligible credit exposure</h2>
        <table>
          <thead><tr><th>Facility</th><th class="num">Eligible</th><th class="num">Indicative range</th><th class="num">Share</th></tr></thead>
          <tbody>${productsHtml}<tr class="total-row"><td>Total indicative exposure</td><td class="num">${formatLakhs(exposure.total)}</td><td class="num"></td><td class="num">100%</td></tr></tbody>
        </table>
      </div>

      <div class="section keep">
        <h2>3. Key ratios &amp; consented metrics</h2>
        <div class="grid">
          ${ratioRows
            .map(
              ([label, value]) =>
                `<div class="kv"><div class="k">${escapeHtml(label)}</div><div class="v">${escapeHtml(value)}</div></div>`,
            )
            .join('')}
        </div>
        <p class="muted" style="margin-top:8px;font-size:10px;">Fields outside the active consent scopes are intentionally omitted. AA Bank Summary scope covers banking ratios, score and indicative exposure; GST and book-revenue figures appear only when those scopes are shared.</p>
      </div>

      <div class="section">
        <h2>4. Red flags &amp; mitigants</h2>
        <table>
          <thead><tr><th style="width:78px;">Severity</th><th>Finding and recommended fix</th></tr></thead>
          <tbody>${flagsHtml}</tbody>
        </table>
      </div>

      <div class="section keep">
        <h2>5. Matched bank &amp; NBFC offers (indicative)</h2>
        <table>
          <thead><tr><th>Lender / product</th><th class="num">Max limit</th><th class="num">Rate band</th><th class="num">Est. approval</th></tr></thead>
          <tbody>${offersHtml}</tbody>
        </table>
      </div>

      <div class="section">
        <h2>6. Shared document hashes (SHA-256)</h2>
        <table>
          <thead><tr><th>Document</th><th>Status</th><th style="width:38%;">Fingerprint</th></tr></thead>
          <tbody>${hashesHtml}</tbody>
        </table>
      </div>

      <div class="section keep">
        <h2>7. Consent conditions</h2>
        <ul>${conditionsHtml}</ul>
      </div>

      <div class="footer">
        Prepared by SME Credit Locker for ${escapeHtml(memo.lenderName)} on ${escapeHtml(formatDateTime(now))}. Memo reference ${escapeHtml(memo.memoId)}. Consent token SHA-256: <span class="hash">${escapeHtml(memo.token ?? '—')}</span>. This memo is confidential, derived solely from consented data, and must not be relied on as a credit sanction or tax opinion. Lenders must complete independent bureau, financial and legal verification.
      </div>
    </div>
  </div>`;
}

export function printLenderMemo(
  profile: Profile,
  analytics: ProfileAnalytics,
  memo: LenderMemo,
  now: Date,
): boolean {
  const body = buildLenderMemoBodyHtml(profile, analytics, memo, now);
  return printHtmlDocument(`AI Credit Exposure Memo — ${profile.legalName}`, body, true);
}
