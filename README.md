# SME Credit Locker

**AI-powered Business Credit Vault, Offline Collateral Locker, AI Stock & Drawing Power Builder, Account Aggregator Reconciler, Consent-Based Lender Data Room, Single-Screen ₹10L+ BRE Pack and CA/Tax Compliance Copilot for Indian SMEs and enterprises.**

Built by **BOM Protocol · [scl.bom.ae](https://scl.bom.ae)**. A production-grade, fully client-side React application with a crisp Indian FinTech / Tier-1 banking aesthetic: deep navy, emerald verification badges, clean white cards and restrained borders.

> **Production multi-user workspace (Supabase):** Email + password authentication, strict 4-role isolation (`sme`, `ca`, `bank`, `gov`) backed by PostgreSQL Row-Level Security, private document Storage (`credit-documents`) with 5-minute signed URLs, database-enforced lender consent, two-way locker messaging, a live published insurer marketplace and a tamper-proof hash-chained audit ledger (`mirror_chain_events`). Connector payloads (EntityLocker / GSTN / AA), CA UDINs and tax payments remain clearly labelled simulations. **IFSC, PIN and GSTIN checks are live** (with offline fallback).

---

## The problem we are solving: the broken ₹10L+ MSME BRE workflow

For a ₹10 lakh+ MSME credit proposal, the legacy **`sbiloansin59minutes` / `psbloansin59minutes`-style journey** forces a borrower and underwriter through disconnected tabs and repeated logins:

- One portal for GST returns (GSTR-1 / GSTR-3B), another for the income-tax return, another for bank statements, another for audited financials, another for physical collateral, and yet another for stock statements.
- Every portal asks for separate credentials, OTPs and re-uploads. Data goes stale between tabs, versions drift, and the underwriter cannot see which figures the SME actually consented to share.
- Physical records (Land Patta / Title Deed, Registered Lease Agreement, Shop / Municipal Trade License) stay offline and are never reconciled with the digital credit file. Stock statements and drawing power are prepared separately in spreadsheets and become stale before credit committee.
- When consent is withdrawn, copies already downloaded from multiple portals cannot be recalled.

**SME Credit Locker replaces that with one consent-gated screen.** The SME builds a hash-verified vault, offline collateral locker, stock/DP statement and CA-certified financials once. A Bank / NBFC / BRE Partner then opens a **Single-Screen ₹10L+ BRE Underwriting Pack** that consolidates consent-approved GST, parsed ITR `.json`, Balance Sheet, AA bank cashflow, offline collateral, CA UDIN status and AI Stock Statement / Drawing Power — **zero manual logins to GST or ITR portals** — and immediately loses access if the SME revokes consent.

---

## Quick start (Windows)

```powershell
npm install
npm run dev
```

Open **http://localhost:5173**.

Create `.env.local` in the project root (already git-ignored) with your Supabase project credentials:

```env
VITE_SUPABASE_URL=https://<project-ref>.supabase.co
VITE_SUPABASE_ANON_KEY=<publishable-anon-key>
```

Sign in or create an account with Email + Password. New accounts are locked to the role selected at sign-up (`sme`, `ca`, `bank`, `gov`). Email confirmation is handled by Supabase Auth — if confirmation is enabled, confirm your email and then sign in.

```powershell
npm run build       # strict TypeScript check + production build to dist/
npm run preview     # preview production build on http://localhost:4173
npm run typecheck   # TypeScript strict check
```

Requirements: Node.js 18+ (tested on Node 24) and npm, plus a Supabase project with the `profiles`, `sme_lockers`, `locker_documents`, `lender_consents`, `locker_messages`, `insurance_plans` and `mirror_chain_events` tables and the private `credit-documents` Storage bucket.

---

## 4-Role Portal Switcher

The top bar has a clean four-role switcher and a compact **role login banner** showing the active actor's credentials and permissions.

| Role | Active actor / credentials | Dedicated workspace & permissions |
|---|---|---|
| **SME Owner** | Business owner, entity type and GSTIN | Full access: Overview, **Document Locker** (online vault + ITR `.json` parser + sandbox connectors), **Offline Collateral** (physical records, GSTIN/PIN verification, A&L editor), **Stock & DP Builder**, **AA Reconciler**, **Credit Analyzer**, **Consent Manager**, **Compliance Copilot**, Settings and Verifiable Credit Pack export. |
| **Chartered Accountant (CA)** | `CA Rohan Deshmukh · Deshmukh & Associates · M.No. 148293` | Dedicated **CA Workbench**: assigned SME clients, GST vs ITR vs Balance Sheet discrepancies, missing ITC register, sign-off checklist and 1-click **“Certify Financials & Attach UDIN”**. Generates a simulated 18-digit UDIN + SHA-256 stamp bound to the PAN and financial snapshot, and updates the SME's locker status to **CA-Certified**. |
| **Bank / NBFC / BRE Partner** | Lender BRE credit officer (e.g. `HDFC Bank · Priya Nair · HDFC-BRE-2041`) | Dedicated **Single-Screen ₹10L+ BRE Underwriting Pack** plus the existing **Lender Data Room** and **Credit Exposure Memo**. Only consented scopes load. Revoking consent locks every lender screen immediately. |
| **Government / Registry Verifier** | `Sub-Registrar Verifier · Delhi / Maharashtra e-Registry Node · GOV-DL-0208 / GOV-MH-0412` | Dedicated **Registry Verification Queue** for physical/offline records (Land Patta / Title Deed, Registered Lease Agreement, Shop / Municipal Trade License). Inspect uploaded file SHA-256 hashes and click **“Stamp Registry Verification”** to mark a record **Gov-Verified** with a registry reference and SHA-256 stamp. |

Every role change resets the portal to that role's home workspace; borrower/lender/client selectors appear in the role banner row where relevant.

---

## The two 1-click demo profiles

Switch profiles at the top of **Document Locker**, in the top bar, or from CA client cards. Every ratio, score, flag, offer, memo, stock statement, CA brief, BRE pack and credit pack recalculates live.

| Profile | Entity | Tagline | Seeded data highlights |
|---|---|---|---|
| **Apex Precision Traders** | GST Proprietorship, Pune (Maharashtra) | Strong Credit | 6/6 online core docs + parsed ITR JSON + 4 offline collateral records; 1.41% GST–bank variance; DSCR 4.41×; **CA-Certified** with UDIN; stock statement fresh (18 days); **96/100 Prime (A+)**, ~₹3.58 Cr indicative exposure |
| **Metro Logistics & Cold Chain** | Private Limited, New Delhi (Delhi) | GST/Bank Mismatch Alert | 5/6 core docs (Udyam missing) + parsed ITR JSON showing a turnover gap vs GST/books + 4 offline records; 13.1% GST–bank variance; overdue advance tax; 2 cheque bounces; stock statement approaching the 90-day IRACP limit (72 days); **not yet CA-certified**; **Watch (C)**, 9 red flags |

**Reset Demo Data** in the sidebar restores both seeded profiles, clears local uploads/edits and returns to SME Owner View. Schema version is `2`.

---

## Core modules

### 1. Business Document Locker (online vault)
- Upload real local files (**PDF, CSV, JSON, TXT, PNG, JPG, WEBP**, up to 15 MB) with real browser-side **SHA-256** (`crypto.subtle.digest('SHA-256', …)` plus a deterministic fallback for non-secure contexts). Originals are kept in IndexedDB for local download and live hash re-verification.
- **Fetch via EntityLocker / GSTN** sandbox connector (clearly labelled **Sandbox / Mock API**) for GSTR-1, GSTR-3B, ITR Acknowledgement, Audited Balance Sheet & P&L, Udyam Registration and Bank Statement.
- Every document shows Verified badge, upload timestamp, source, copyable SHA-256 fingerprint, health status and a detail view with payload preview, proof download and **Verify fingerprint now**.
- **Locker status banner:** shows **CA-Certified** with UDIN/SHA-256 stamp once certified by the CA role, or UDIN pending.
- **Import CSV / JSON** and **Edit financials** with a live before → after recalculation preview. Downloadable CSV/JSON templates included.
- Tabbed navigation: **Online Vault Documents** ↔ **Offline Collateral & Physical Records**.

### 2. Real ITR `.json` Auto-Parser (inside Document Locker)
- **Download Sample ITR `.json`** generates a valid sample from the active profile's financials.
- Drag-and-drop or upload any ITR `.json`; the parser auto-extracts **Gross Turnover, Net Profit, Tax Paid, Assessment Year, PAN, form and filing date** and displays them with the SHA-256 fingerprint.
- Supports the sample schema and common flattened / nested ITR JSON key names, with `unit` handling (`INR`, `LAKHS`, `CRORES`).
- **Eligibility recalculates instantly:** balance-sheet revenue is aligned to ITR gross turnover and operating expenses are derived so EBITDA equals Net Profit + Tax Paid. The parsed ITR JSON document replaces the previous one in the vault.
- Warnings are shown for missing fields, PAN mismatch with the profile, or taxpayer-name mismatch.

### 3. Offline Collateral & Physical Records (inside Document Locker)
- Real file upload + client-side SHA-256 hashing for documents not available on online portals:
  1. **Land Patta / Title Deed**
  2. **Lease / Rent Agreement**
  3. **Shop / Municipal Trade License**
  4. **Asset & Liability (A&L) Statement**
- Each record shows a Gov-Verified badge (once stamped by the Registry Verifier role), registry reference, verified-by/timestamp, SHA-256 fingerprint and hash inspection modal.
- **Interactive A&L table editor:** add/edit/remove assets and liabilities (₹ Lakhs), computes **Net Worth = Total Assets − Total Liabilities**, and on save syncs Net Worth into underwriting (`financials.netWorth`), the BRE Pack and the Credit Pack.
- **Business Profile & Collateral Address verification** panel:
  - **GSTIN checksum & embedded PAN decoder** (client-side)
  - **Collateral address + India Post PIN verifier** with save-to-profile

### 4. AI Stock Statement & Drawing Power (DP) Builder (new sidebar module)
- Add/edit/remove inventory rows: **Raw Material, Work-in-Progress, Finished Goods** with item name, quantity, unit cost (₹), market value / unit (₹).
- Or paste a plain-text shop goods list and click **“AI Structure Stock Statement”**:
  - Uses **Fireworks Nexus (`model: "auto"`)** when a browser key or the `sme.bom.ae` proxy is connected.
  - Automatically falls back to a smart deterministic local parser (also handles natural text lines).
  - Includes a “Load sample goods list” shortcut.
- Computes a **Bank-Ready Stock Statement (SBI CC/OD format)**:
  - **A. Total Stock Value** — lower of cost or market value
  - **B. Less: Unpaid Sundry Creditors** (editable, ₹ Lakhs)
  - **C. Paid Stock Value** = A − B
  - **D. Less: Bank Margin** @ configurable slider/input (default **25%**)
  - **E. Net Stock Drawing Power** = C − D
  - **F. Eligible Receivables (< 90 days)** (editable, ₹ Lakhs) less **G. Receivable margin** (default **40%**)
  - **H. Eligible Receivables after margin** = F − G
  - **Final Eligible Drawing Power (DP)** = E + H, displayed in ₹ Lakhs and Crores
- **RBI IRACP staleness indicator:** tracks statement age against the 90-day norm — `Fresh` (<60 days), `Approaching` (60–89 days) or `Stale` (≥90 days), with progress bar and actionable warning.
- **Print / Export Bank Stock Statement** opens a print-ready SBI CC/OD-format statement (or downloads print-ready HTML if pop-ups are blocked).
- Saving updates the Drawing Power directly in the **BRE Underwriting Pack**, the **Credit Analyzer** exposure card and the **Exportable Verifiable Credit Pack**.

### 5. Account Aggregator (AA) & Cross-Check Engine
- Simulated RBI Account Aggregator / Sahamati-style linking: provider → accounts → consent terms → OTP → consent artefact with SHA-256 hash.
- Linked accounts with masked numbers, IFSC and primary flag.
- Recharts **Bank Cashflow vs GSTR-3B Turnover vs Balance Sheet Revenue** 12-month chart.
- Live ratios: MAB & MAB cover, **GST vs Bank Credit Variance** (red above 12%), GSTR-1 vs GSTR-3B, **DSCR**, **Current Ratio**, **Debt-to-Equity**, **Cheque Bounce / EMI Discipline Score** and month-wise reconciliation table.
- **Live Bank IFSC Verifier** embedded in the AA linking flow and on the Reconciler bank-details panel.

### 6. AI Credit Availability & Loan Match Analyzer
- **Credit Readiness Score (0–100)** with six-pillar breakdown.
- **Estimated Eligible Credit Exposure** across Working Capital CC/OD, Term Loan and Invoice Discounting, plus a stock-statement Drawing Power strip.
- **Loan Rejection Shield** with severity-ranked red flags and fixes.
- **Matched Bank & NBFC Offers** (HDFC Bank, SBI, ICICI Bank, Bajaj Finance) with dynamic rates, limits, approval odds and conditions; create consent or open the lender data room directly.
- **Ask AI Credit Analyst**:
  - **Fireworks Nexus Live** via saved browser key (direct) or `/api/analyze` Vercel proxy when no browser key is present.
  - Automatic fallback to the thorough deterministic **Local Underwriting Engine**.
  - Every answer is labelled **Fireworks Nexus Live (model name)** or **Local Underwriting Engine**; fallbacks show an explanatory notice.

### 7. Consent Manager & Lender Data Room
- Granular consent grants per bank/NBFC with scopes: **GST Returns, ITR Acknowledgement & JSON, Balance Sheet & P&L, AA Bank Summary, Udyam Registration, Offline Collateral & A&L, Stock Statement & Drawing Power**.
- Expiry: **24 hours / 7 days / 30 days**; read-only toggle (disables downloads/printing for the lender); purpose text; unique SHA-256 access token.
- **Revoke Consent** is immediate and irreversible for that grant. Expired or revoked grants never grant access.
- **Immutable append-only audit log** records grants, revocations, lender access/denial, document/memo views, CA certification, registry verification, ITR parsing, stock updates, A&L updates, business profile updates, tax payments, AA links, imports, CA brief sends and pack exports — each with a SHA-256 token.
- **Lender View** can only see documents and data covered by active, unrevoked, unexpired consent. Existing **Lender Data Room** and **Credit Exposure Memo** are preserved, plus the new **BRE Underwriting Pack**.

### 8. Single-Screen ₹10L+ BRE Underwriting Pack (Bank / NBFC / BRE Partner)
- Consolidates, on one screen and gated by consent scopes:
  - Zero-login data assembly checklist (GST, parsed ITR `.json`, Balance Sheet, AA cashflow, offline collateral, CA UDIN, Stock/DP)
  - Readiness score, indicative exposure, final drawing power, CA UDIN status and Gov-verified collateral counts
  - Consent-approved **GST returns** (turnover + variance)
  - **Parsed ITR JSON** (gross turnover, net profit, tax paid, AY, PAN, file + hash) — locked if ITR scope is not consented
  - **Financials & CA UDIN** (book revenue, EBITDA, net worth, UDIN, stamp hash, certification status)
  - **AA Bank Cashflow** ratios and Recharts chart with consented overlays only
  - **Offline Collateral & A&L net worth** with Gov-Verified badges
  - **AI Stock Statement & Drawing Power** with full DP computation, stock items and IRACP freshness warning
  - Red flags & mitigants, BRE decision summary and consent/verification conditions
- If the SME revokes consent, the BRE Pack, Data Room and Credit Memo all switch to **Access Restricted** immediately and the denial is audit-logged.

### 9. Compliance, Tax & CA Copilot (“Click Only to Pay”)
- Filing tracker for GSTR-1 (11th), GSTR-3B (20th), Advance Tax instalments and ITR (31 Jul) with live countdowns.
- Auto-calculated GST Tax Summary (Output GST − Eligible ITC = Net GST payable, CGST/SGST split).
- 1-click sandbox UPI/NetBanking payment with printable/downloadable challan receipt.
- Missing ITC invoice register and ready-to-send **Auto-CA Sync** brief with Copy / Send to CA / Download `.txt` and change detection.

### 10. Settings & Export
- **Settings modal:** save a Fireworks API key in `localStorage` (remember on device) or `sessionStorage` (session only), test connection, or remove it. The key is never hardcoded, never stored in app state, never exported and never logged.
- **Export Verifiable Credit Pack (schema v2)**:
  - JSON sealed with SHA-256 `packHash`, now including `itrJson`, `assetLiability`, `stockStatement` (with computed Drawing Power), `caCertification`, `documents` with Gov-Verified metadata, consents and audit trail.
  - Printable PDF view (opens bank-style pack and launches print → Save as PDF) and print-ready HTML fallback.
- Verify any exported JSON independently:

```powershell
node scripts/verify-pack.mjs "C:\path\to\SME-Credit-Pack_apex_YYYYMMDD.json"
```

---

## Live free Indian verification APIs (zero API key)

| Check | Implementation | Behaviour |
|---|---|---|
| **Bank IFSC** | `GET https://ifsc.razorpay.com/{IFSC}` | Enter any real IFSC (e.g. `SBIN0000300`, `HDFC0000240`). Live-fetches Bank Name, Branch, City, State, address, MICR and NEFT / RTGS / IMPS / UPI flags. Shown in **AA linking** and **Reconciler bank details**. If the network/API fails, an offline cached fallback (for known demo IFSCs and bank prefixes) is shown clearly labelled **Offline fallback**. |
| **India Post PIN** | `GET https://api.postalpincode.in/pincode/{PIN}` | Enter any 6-digit PIN (e.g. `411001`, `795149`). Live-verifies Post Office, District, State, Division, Branch Type and Delivery status in the **Collateral Address** panel. Offline cached fallback covers `411001`, `795149`, `110001`, `400001`, `560001`. |
| **GSTIN checksum + PAN decoder** | Client-side, works offline | Mathematically validates 15-character format, **official Mod-36 check digit**, decodes the **Indian state** from the first two digits and extracts the **embedded 10-character PAN**. Try the valid sample `27AAPFU0939F1ZV` or edit any digit to see the checksum mismatch. |

All three gracefully degrade offline and never require an API key.

---

## Fireworks Nexus Auto + Vercel Live Proxy

### Behaviour & precedence

1. **Saved browser key (Settings):** `callFireworksAuto` sends requests directly to `https://api.fireworks.ai/inference/v1/chat/completions` with `model: "auto"`.
2. **No browser key:** the client calls the same-origin Vercel serverless function **`/api/analyze`** (`api/analyze.ts`). The function injects `process.env.FIREWORKS_API_KEY` server-side and forwards to Fireworks with `model: "auto"`. Judges visiting **sme.bom.ae** therefore get live Fireworks Nexus responses automatically without entering a key.
3. **Neither available / any failure:** the AI Credit Analyst automatically falls back to the deterministic **Local Underwriting Engine** and explains why. On plain local `vite` dev, `/api/analyze` does not exist, so either add a browser key in Settings or use the local engine.
4. **Stock structuring** uses the same auto transport for “AI Structure Stock Statement”, with a local parser fallback.
5. The client probes `/api/analyze` with `GET` on load (`{ ok, configured, model: "auto" }`) to display whether live mode is via saved key, sme.bom.ae proxy, or local engine.

### Proxy safety (`api/analyze.ts`)
- POST only (plus GET health probe / OPTIONS); validates non-empty messages, roles, max 24 messages, max 20k chars per message and 70k chars total.
- Forces `model: "auto"`, clamps `temperature` (0–1) and `max_tokens` (32–1600), applies a 42s upstream timeout.
- Never returns or logs the API key; returns sanitised errors (`PROXY_KEY_MISSING`, `UPSTREAM_ERROR`, `RATE_LIMITED`, `UPSTREAM_TIMEOUT`).
- **No API key is hardcoded anywhere in the repository.**

### Quick Vercel deployment (sme.bom.ae)

1. Push this repository to GitHub/GitLab.
2. In Vercel, **Add New → Project** and import the repo. Vercel detects Vite; `vercel.json` pins `buildCommand: npm run build`, `outputDirectory: dist` and `maxDuration: 45` for `api/analyze.ts`.
3. In **Project Settings → Environment Variables**, add:
   - `FIREWORKS_API_KEY` = your Fireworks API key (Production, and Preview if desired)
4. Deploy. The serverless function is automatically available at `https://<project>.vercel.app/api/analyze` — no extra routing needed.
5. In **Settings → Domains**, add `sme.bom.ae` and configure the DNS record shown by Vercel.
6. Open `https://sme.bom.ae` → the role banner/AI panel should show **Fireworks Nexus Live (auto) · sme.bom.ae proxy** in the analyst header without any browser key.

CLI alternative:

```powershell
npm install -g vercel
vercel login
vercel link
vercel env add FIREWORKS_API_KEY production
vercel --prod
```

> Local Vite dev does not execute `/api/analyze`; use `vercel dev` if you want to test the serverless proxy locally, or enter a browser key in Settings.

---

## Underwriting methodology (transparent by design)

All monetary values in the model are **₹ Lakhs**.

- **GST vs Bank Variance** = `|Annual bank credits − GSTR-3B turnover| ÷ GSTR-3B turnover` — flagged when **> 12%**.
- **GSTR-1 vs GSTR-3B** = `|GSTR-1 − GSTR-3B| ÷ GSTR-3B` — flagged when **> 5%**.
- **EBITDA** = balance-sheet revenue − operating expenses.
- **DSCR** = `EBITDA ÷ [(existing monthly EMI + proposed monthly EMI) × 12]`; comfort ≥ 1.50×.
- **MAB cover** = `Monthly Average Balance ÷ monthly debt service`; healthy ≥ 2×.
- **Current Ratio** = current assets ÷ current liabilities; **Debt-to-Equity** = total debt ÷ tangible net worth.
- **Discipline Score** = `max(0, 100 − 15 × cheque bounces − 8 × late EMIs)`.
- **Credit Readiness Score (0–100):** Cashflow & Banking (20) + GST & Turnover Integrity (20) + Debt Servicing (20) + Leverage & Liquidity (15) + Credit Discipline (15) + Compliance & Documentation (10).
- **Eligible exposure:** Working Capital (20% of conservative turnover × readiness × reconciliation haircuts); Term Loan (lower of 1.5× net worth and 3× EBITDA, less 60% of existing debt, × readiness × DSCR comfort); Invoice Discounting (receivable book × advance rate × quality factor, capped at 15% of turnover).
- **ITR JSON patch:** balance-sheet revenue aligns to ITR gross turnover; operating expenses = gross turnover − (net profit + tax paid), so EBITDA equals net profit + tax paid.
- **A&L net worth:** `Total Assets − Total Liabilities`; saving syncs it to `financials.netWorth`.
- **Drawing Power (SBI CC/OD format):**
  - Total Stock = Σ `quantity × min(unit cost, market value)` (per-unit prices in ₹)
  - Paid Stock = Total Stock − Unpaid Creditors
  - Stock DP = Paid Stock × (1 − bank margin %)
  - Receivables DP = Eligible Receivables (<90 days) × (1 − receivable margin %)
  - **Final DP = Stock DP + Receivables DP**
  - **RBI IRACP freshness:** stock statement age ≥ 60 days = approaching, ≥ 90 days = stale (must refresh).
- **Indicative tax provision** for Advance Tax / ITR = `(25% + 4% cess) × max(0, EBITDA − 10% of revenue)`; confirm with a CA.
- Scores, exposure, DP, approval odds and memos are deterministic decision-support estimates — **not sanction letters, tax advice or guarantees**.

---

## Tech stack

- **Vite 6** + **React 18** + **TypeScript** (strict)
- **Tailwind CSS 3.4** with custom navy/emerald banking design system
- **Lucide React** icons and **Recharts** cashflow charts
- Browser APIs: Web Crypto, localStorage, sessionStorage, IndexedDB, Blob downloads, print windows, live `fetch` to IFSC / India Post APIs
- Vercel Serverless Function (`api/analyze.ts`) for the Fireworks Nexus Auto proxy
- Zero database or backend required locally

---

## Persistence, privacy & security

- **Authentication:** Supabase Auth (Email + Password). A database trigger (`handle_new_user`) creates the `public.profiles` row from sign-up metadata (`full_name`, `role`, `org_name`, `credential_id`). Each workspace is strictly locked to the profile role.
- **Lockers:** every SME business is a row in `public.sme_lockers` owned by `auth.uid()`. Structured state (financials, stock & DP, A&L, cash bridge & statutory entries, CA UDINs/attestations, insurance requirement & policy metadata, BRE decisions, compliance checklist, audit log) is saved in `vault_data` JSONB together with `readiness_score` and `updated_at`.
- **Documents:** every uploaded file is SHA-256 hashed in the browser, uploaded to the private `credit-documents` Storage bucket under `${lockerId}/${category}/${Date.now()}_${safeFileName}`, and recorded in `public.locker_documents` with `gov_status` (`pending` for offline collateral, `not_required` otherwise). Downloads use short-lived signed URLs (`createSignedUrl(path, 300)`).
- **Consent:** `public.lender_consents` rows (lender name, banker email, scopes, expiry) drive PostgreSQL RLS for lockers, documents and Storage. Revoking sets `status = 'revoked'` and `revoked_at = now()`, cutting off access immediately.
- **Messaging:** Contact Desk and CA/Bank queries are stored in `public.locker_messages` with a client-side SHA-256 `message_hash`; incoming messages are marked read via `read_at`.
- **Insurance marketplace:** plans load from `public.insurance_plans`; Bank / BRE users can toggle `is_published` or publish new plans from the BRE workspace.
- **Audit chain:** critical events append to `public.mirror_chain_events` with `payload_hash`, `prev_hash` and `chain_hash`, and can be verified from the Audit Chain panel in the SME Vault and Bank BRE Pack.
- Fireworks API key: `localStorage` (`sme_credit_locker_settings_v1`) when “Remember on this device” is on; otherwise `sessionStorage` (`sme_credit_locker_session_key_v1`). It is excluded from app state, exports and audit logs.
- `api/analyze.ts` keeps `FIREWORKS_API_KEY` server-side only and never returns it to the browser.
- Error Boundary offers a reload or local-data reset recovery path.

---

## Project structure

```text
sme-credit-locker/
├─ api/analyze.ts                    # Vercel serverless Fireworks Nexus Auto proxy
├─ vercel.json                       # Vite build + function maxDuration
├─ scripts/verify-pack.mjs           # independent Credit Pack hash verifier
├─ index.html / package.json / tsconfig.json / vite.config.ts / tailwind.config.js / postcss.config.js
├─ public/favicon.svg
└─ src/
   ├─ main.tsx / App.tsx / index.css / types.ts
   ├─ data/
   │  ├─ catalog.ts                  # lenders, scopes, categories, credentials, datasets
   │  └─ roles.ts                    # 4-role homes, permissions, actor credentials
   ├─ context/AppContext.tsx          # state, persistence, audit log, all actions, proxy probe
   ├─ lib/
   │  ├─ crypto.ts                   # SHA-256 (Web Crypto + fallback)
   │  ├─ finance.ts                  # metrics, score, exposure, flags, offers, tax summary
   │  ├─ access.ts                   # consent-gated access + Credit Exposure Memo
   │  ├─ bre.ts                      # single-screen BRE Pack assembly (scope-gated)
   │  ├─ stock.ts                    # DP engine, local stock parser, AI structuring, print statement
   │  ├─ itr.ts                      # real ITR .json parser, financial patch, sample generator
   │  ├─ indiaVerify.ts              # GSTIN Mod-36, live IFSC & PIN with offline fallback
   │  ├─ localAnalyst.ts             # deterministic AI Credit Analyst engine
   │  ├─ fireworks.ts                # direct Fireworks + /api/analyze auto transport & proxy probe
   │  ├─ compliance.ts               # receipts, payments, CA brief
   │  ├─ parsers.ts / sandbox.ts / seed.ts / export.ts / memoPrint.ts / files.ts / format.ts
   ├─ components/                    # TopBar, Sidebar, UI, modals, IFSC/Business verification, ITR panel...
   └─ pages/                         # Overview, Locker, Collateral, StockDP, Reconciler, CreditAnalyzer,
                                      # ConsentManager, Compliance, CaWorkbench, BrePack, LenderDataRoom,
                                      # LenderMemo, VerifierQueue
```

---

## Notes & limitations

- Connectors, AA, OTP, registry stamps, CA UDINs and payments are sandbox simulations and labelled as such. Live IFSC/PIN checks depend on public APIs and fall back offline.
- IFSC lookups use Razorpay's free public IFSC directory; PIN lookups use the India Post public API. Please respect their fair-use limits.
- Fireworks direct calls from the browser depend on network/CORS; if unavailable, use the Vercel proxy or the local engine.
- Tax positions and simulated UDINs are for demonstration only; confirm with a qualified Chartered Accountant and use the official GST / income-tax portals for statutory filings.
- For production, move connector secrets, AA artefacts, registry attestations, payment initiation and Fireworks calls behind hardened backend services with signed consent artefacts, audit immutability guarantees and encryption at rest.

---

**SME Credit Locker v2.0** · by **BOM Protocol · [sme.bom.ae](https://sme.bom.ae)**
