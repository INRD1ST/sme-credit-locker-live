import { SANDBOX_DATASETS } from '../data/catalog';
import type { DocHealth, Profile, VaultDocument } from '../types';
import { randomHex, sha256Hex } from './crypto';
import { computeFinancialMetrics } from './finance';
import { getPeriodLabels, round2 } from './format';

const SIZE_BY_CATEGORY: Record<string, number> = {
  'GSTR-1': 184_320,
  'GSTR-3B': 156_672,
  'ITR Acknowledgement': 98_304,
  'Balance Sheet & P&L': 412_876,
  'Udyam Registration': 76_800,
  'Bank Statement': 863_232,
};

/**
 * Simulate an EntityLocker / GSTN fetch for the active profile and compute a real
 * browser-side SHA-256 fingerprint for every generated document payload.
 * This function never touches a real government or EntityLocker API.
 */
export async function fetchSandboxDocuments(
  profile: Profile,
  datasetIds: string[],
  now: Date = new Date(),
): Promise<VaultDocument[]> {
  const periods = getPeriodLabels(now);
  const metrics = computeFinancialMetrics(profile.financials, profile.cashBridge);
  const datasets = SANDBOX_DATASETS.filter((dataset) => datasetIds.includes(dataset.id));
  const docs: VaultDocument[] = [];

  for (const dataset of datasets) {
    const connector = dataset.connector;
    const period =
      dataset.periodKey === 'gstr'
        ? periods.gstr
        : dataset.periodKey === 'itr'
          ? periods.itr
          : dataset.periodKey === 'bs'
            ? periods.bs
            : dataset.periodKey === 'udyam'
              ? periods.udyam
              : periods.bank;

    let payload: Record<string, unknown>;
    switch (dataset.category) {
      case 'GSTR-1':
        payload = {
          returnType: 'GSTR-1',
          financialYear: periods.fy,
          taxPeriod: period,
          totalInvoices: Math.max(12, Math.round(metrics.gstr1Turnover * 4)),
          taxableValueLakhs: round2(profile.financials.monthlyGstr1[11] ?? 0),
          annualTurnoverLakhs: round2(metrics.gstr1Turnover),
          filingStatus: 'Filed',
        };
        break;
      case 'GSTR-3B':
        payload = {
          returnType: 'GSTR-3B',
          financialYear: periods.fy,
          taxPeriod: period,
          taxableTurnoverLakhs: round2(profile.financials.monthlyGstr3b[11] ?? 0),
          annualDeclaredTurnoverLakhs: round2(metrics.gstTurnover),
          itcUtilisationPct: profile.financials.itcRatioPct,
          filingStatus: 'Filed',
        };
        break;
      case 'ITR Acknowledgement':
        payload = {
          acknowledgementNumber: `2748${randomHex(5).replace(/[a-f]/g, '7')}`,
          assessmentYear: periods.itr,
          returnForm: profile.entityType === 'Proprietorship' ? 'ITR-3' : 'ITR-6',
          pan: profile.pan,
          eVerificationStatus: 'Verified',
          sandboxGeneratedAt: now.toISOString(),
        };
        break;
      case 'Balance Sheet & P&L':
        payload = {
          financialYear: periods.bs,
          revenueFromOperationsLakhs: round2(metrics.balanceSheetRevenue),
          ebitdaLakhs: round2(metrics.ebitda),
          netWorthLakhs: profile.financials.netWorth,
          totalDebtLakhs: profile.financials.totalDebt,
          auditor: profile.ca.firm,
          opinion: 'Unqualified',
        };
        break;
      case 'Udyam Registration':
        payload = {
          udyamNumber: profile.udyam,
          enterpriseType: metrics.gstTurnover < 500 ? 'Micro Enterprise' : 'Small Enterprise',
          majorActivity: /pvt|private|limited|llp/i.test(profile.entityType) ? 'Manufacturing / Services' : 'Trading & Services',
          nicCode: '46900 — Non-specialised wholesale trade',
          dateOfRegistration: new Date(profile.createdAt).toLocaleDateString('en-IN', {
            day: '2-digit',
            month: 'short',
            year: 'numeric',
          }),
          socialCategory: 'General',
        };
        break;
      case 'Bank Statement':
      default:
        payload = {
          accounts: profile.bankAccounts.map(
            (account) => `${account.bankName} ${account.accountType} ${account.maskedNumber}`,
          ),
          annualBankCreditsLakhs: round2(metrics.annualBankCredits),
          monthlyAverageBalanceLakhs: profile.financials.mab,
          chequeBounces: profile.financials.chequeBounces,
          statementMonths: 12,
          fetchedAt: now.toISOString(),
        };
        break;
    }

    const content = {
      sandbox: true,
      connector: `${connector} (Mock API)`,
      document: dataset.category,
      period,
      borrower: {
        id: profile.id,
        name: profile.legalName,
        gstin: profile.gstin,
        pan: profile.pan,
        udyam: profile.udyam,
      },
      fetchedAt: now.toISOString(),
      payload,
    };
    const preview = JSON.stringify(content, null, 2);
    const sha256 = await sha256Hex(preview);
    const slug = dataset.category.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const periodSlug = period.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const borrowerSlug =
      profile.shortName.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 32) || 'Business';
    const health: DocHealth =
      dataset.category === 'GSTR-3B' && metrics.gstBankVarianceFlag ? 'review' : 'healthy';

    docs.push({
      id: `doc_${profile.id}_${slug}_${randomHex(4)}`,
      name: `${slug}_${periodSlug}_${borrowerSlug}.pdf`,
      category: dataset.category,
      period,
      issuer: connector,
      mimeType: 'application/pdf',
      size: SIZE_BY_CATEGORY[dataset.category] ?? 128_000,
      sha256,
      uploadedAt: now.toISOString(),
      source: dataset.source,
      health,
      verified: true,
      preview,
      note:
        health === 'review'
          ? 'Turnover variance against linked bank credits exceeds 12%. Reconciliation advised before lender submission.'
          : `Sandbox fetch via ${connector} mock connector. SHA-256 fingerprint computed in-browser over the generated document payload.`,
    });
  }

  return docs;
}
