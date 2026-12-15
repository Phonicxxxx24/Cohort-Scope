#!/usr/bin/env node
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();

const PATTERNS = [
  {
    name: 'CoinGecko API key (CG-...)',
    regex: new RegExp('CG' + '-[A-Za-z0-9_\\-]{12,}', 'g'),
  },
  {
    name: 'PEM private key header',
    regex: /-----BEGIN (?:RSA |EC |OPENSSH |DSA |PGP )?PRIVATE KEY-----/g,
  },
  {
    name: 'Hardcoded COINGECKO_PRO_API_KEY literal',
    regex: /COINGECKO_PRO_API_KEY[ \t]*[:=][ \t]*["'][A-Za-z0-9_\-]{8,}["']/g,
  },
  {
    name: 'Non-blank .env.example secret value',
    regex: /^(?:COINGECKO_PRO_API_KEY|SOLANA_RPC_URL)[ \t]*=[ \t]*\S+/gm,
  },
  {
    name: 'RPC API key query parameter',
    regex: /(?:api-key|api_key|apikey)=[A-Za-z0-9_\-]{12,}/gi,
  },
];

const TEXT_EXTENSIONS = new Set([
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
  '.json',
  '.md',
  '.css',
  '.txt',
  '.yml',
  '.yaml',
  '.example',
  '.env',
]);

function isExcludedEnvFile(relPath) {
  const base = path.basename(relPath);
  if (base === '.env.example') return false;
  return base === '.env' || base.startsWith('.env.');
}

function walkDir(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    const rel = path.relative(ROOT, full).replace(/\\/g, '/');
    if (entry.isDirectory()) {
      if (
        entry.name === 'node_modules' ||
        entry.name === '.git' ||
        (entry.name === '.next' && !rel.startsWith('.next/static'))
      ) {
        continue;
      }
      walkDir(full, out);
    } else if (entry.isFile()) {
      out.push(rel);
    }
  }
  return out;
}

function getTargetFiles() {
  const files = new Set();

  try {
    const trackedRaw = execSync('git ls-files -z', {
      cwd: ROOT,
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    for (const rel of trackedRaw.toString('utf8').split('\0')) {
      if (rel) files.add(rel.replace(/\\/g, '/'));
    }
  } catch {
    // Not a git repository yet; fall back to workspace file scan below.
  }

  for (const rel of walkDir(path.join(ROOT, 'src'))) files.add(rel);
  for (const rel of walkDir(path.join(ROOT, 'scripts'))) files.add(rel);
  for (const rel of walkDir(path.join(ROOT, '.next', 'static'))) files.add(rel);

  for (const rootFile of ['.env.example', 'package.json', 'next.config.ts', 'next.config.mjs']) {
    if (fs.existsSync(path.join(ROOT, rootFile))) {
      files.add(rootFile);
    }
  }

  return Array.from(files).filter((rel) => {
    if (isExcludedEnvFile(rel)) return false;
    if (rel === 'scripts/check-secrets.mjs') return false;
    const ext = path.extname(rel).toLowerCase();
    const base = path.basename(rel);
    return TEXT_EXTENSIONS.has(ext) || base === '.env.example';
  });
}

function scanFile(relPath) {
  const fullPath = path.join(ROOT, relPath);
  if (!fs.existsSync(fullPath)) return [];
  const stat = fs.statSync(fullPath);
  if (!stat.isFile() || stat.size > 5 * 1024 * 1024) return [];

  const content = fs.readFileSync(fullPath, 'utf8');
  const findings = [];

  for (const { name, regex } of PATTERNS) {
    regex.lastIndex = 0;
    const match = regex.exec(content);
    if (match) {
      const before = content.slice(0, match.index);
      const line = before.split('\n').length;
      findings.push({ file: relPath, line, rule: name });
    }
  }

  return findings;
}

const targets = getTargetFiles();
const allFindings = [];
for (const file of targets) {
  allFindings.push(...scanFile(file));
}

if (allFindings.length > 0) {
  console.error('Secret scan FAILED! Potential secrets detected:');
  for (const f of allFindings) {
    console.error(`  - ${f.file}:${f.line} [${f.rule}]`);
  }
  process.exit(1);
}

console.log(`Secret scan passed (${targets.length} files scanned, 0 leaks found).`);
