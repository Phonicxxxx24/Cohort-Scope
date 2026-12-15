#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();

function parseDotEnv(filePath) {
  const map = new Map();
  if (!fs.existsSync(filePath)) return map;
  const content = fs.readFileSync(filePath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    map.set(key, val);
  }
  return map;
}

const majorNode = Number(process.versions.node.split('.')[0]);
const nodeOk = Number.isFinite(majorNode) && majorNode >= 20;

const dotEnvPath = path.join(ROOT, '.env');
const hasDotEnvFile = fs.existsSync(dotEnvPath);
const dotEnv = parseDotEnv(dotEnvPath);

const cgKey = (process.env.COINGECKO_PRO_API_KEY ?? dotEnv.get('COINGECKO_PRO_API_KEY') ?? '').trim();
const cgEnv = (process.env.COINGECKO_ENV ?? dotEnv.get('COINGECKO_ENV') ?? 'pro').trim() || 'pro';
const solRpc = (process.env.SOLANA_RPC_URL ?? dotEnv.get('SOLANA_RPC_URL') ?? '').trim();

console.log('CohortScope Doctor');
console.log('------------------');
console.log(`Node.js version : ${process.version} (${nodeOk ? 'OK >= 20' : 'FAIL: requires Node >= 20'})`);
console.log(`.env file       : ${hasDotEnvFile ? 'Present' : 'Missing (copy .env.example to .env)'}`);
console.log(`COINGECKO_ENV   : ${cgEnv}`);
console.log(
  `COINGECKO_PRO_API_KEY : ${cgKey.length > 0 ? `Configured (${cgKey.length} chars, redacted)` : 'MISSING'}`,
);
console.log(
  `SOLANA_RPC_URL        : ${solRpc.length > 0 ? 'Custom RPC configured (redacted)' : 'Using default mainnet-beta public RPC'}`,
);

if (!nodeOk) {
  console.error('\nDoctor check FAILED: Node >= 20 is required.');
  process.exit(1);
}

if (cgKey.length === 0) {
  console.warn(
    '\nDoctor notice: COINGECKO_PRO_API_KEY is missing. App boots cleanly with API_KEY_MISSING status banners; add your key to .env for live market data.',
  );
} else {
  console.log('\nDoctor check PASSED.');
}
