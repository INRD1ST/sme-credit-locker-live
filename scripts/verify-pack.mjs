#!/usr/bin/env node
/**
 * Verify a Verifiable Credit Pack exported from SME Credit Locker.
 *
 * Usage:
 *   node scripts/verify-pack.mjs "C:\path\to\SME-Credit-Pack_apex_YYYYMMDD.json"
 *
 * The app seals the pack by computing SHA-256 over the UTF-8 JSON with
 * `verification.packHash` set to an empty string. This script reproduces that
 * check using Node's crypto module and also validates document hash formats.
 */
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const filePath = process.argv[2];
if (!filePath) {
  console.error('Usage: node scripts/verify-pack.mjs <path-to-credit-pack.json>');
  process.exit(2);
}

const pack = JSON.parse(readFileSync(filePath, 'utf8'));
const claimed = pack?.verification?.packHash;
if (!claimed) {
  console.error('Pack is missing verification.packHash.');
  process.exit(2);
}

pack.verification.packHash = '';
const actual = createHash('sha256').update(JSON.stringify(pack), 'utf8').digest('hex');
const documents = Array.isArray(pack.documents) ? pack.documents : [];
const docsValid = documents.every(
  (doc) => typeof doc.sha256 === 'string' && /^[a-f0-9]{64}$/.test(doc.sha256),
);

const result = {
  schema: pack.schema,
  generatedAt: pack.generatedAt,
  packHashValid: claimed === actual,
  claimedPackHash: claimed,
  recomputedPackHash: actual,
  documents: documents.length,
  documentHashesValid: docsValid,
};

console.log(JSON.stringify(result, null, 2));
process.exit(result.packHashValid && docsValid ? 0 : 1);
