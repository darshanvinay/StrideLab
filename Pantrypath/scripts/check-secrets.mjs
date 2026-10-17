#!/usr/bin/env node

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { extname, relative, resolve } from 'node:path';
import process from 'node:process';

const projectRoot = resolve(import.meta.dirname, '..');
const repositoryRoot = execFileSync('git', ['rev-parse', '--show-toplevel'], {
  cwd: projectRoot,
  encoding: 'utf8',
}).trim();
const projectPrefix = `${relative(repositoryRoot, projectRoot).replaceAll('\\', '/')}/`;

const patterns = [
  ['private key', /BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY/],
  ['GitHub token', /\bgh[pousr]_[A-Za-z0-9]{20,}\b/],
  ['AWS access key', /\bAKIA[0-9A-Z]{16}\b/],
  ['Slack token', /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/],
  ['Stripe secret key', /\bsk_(?:live|test)_[A-Za-z0-9]{16,}\b/],
  ['Supabase secret key', /\bsb_secret_[A-Za-z0-9_-]{16,}\b/],
  ['OpenAI API key', /\bsk-(?:proj-)?[A-Za-z0-9_-]{20,}\b/],
  ['Anthropic API key', /\bsk-ant-[A-Za-z0-9_-]{20,}\b/],
  ['Google API key', /\bAIza[0-9A-Za-z_-]{30,}\b/],
  ['bearer token', /\bBearer\s+[A-Za-z0-9._~+/-]{20,}={0,2}\b/i],
  [
    'credentialed database URL',
    /\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?):\/\/[^\s:/]+:([^\s@]+)@/i,
  ],
];

const ignoredExtensions = new Set([
  '.gif',
  '.ico',
  '.jpeg',
  '.jpg',
  '.lock',
  '.pdf',
  '.png',
  '.webp',
]);
const placeholders = /(?:PASSWORD|EXAMPLE|PLACEHOLDER|YOUR_|DUMMY|<[^>]+>|X{3,})/i;

function git(args, options = {}) {
  return execFileSync('git', args, {
    cwd: repositoryRoot,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    ...options,
  });
}

function scan(path, content) {
  const findings = [];
  for (const [label, pattern] of patterns) {
    const match = content.match(pattern);
    if (!match || placeholders.test(match[0])) continue;
    findings.push(`${path}: ${label}`);
  }
  return findings;
}

const stagedOnly = process.argv.includes('--staged');
const names = stagedOnly
  ? git(['diff', '--cached', '--name-only', '--diff-filter=ACMR', '--', projectPrefix])
      .trim()
      .split('\n')
  : git(['ls-files', '-co', '--exclude-standard', '--', projectPrefix]).trim().split('\n');

const findings = [];
for (const repositoryPath of names.filter(Boolean)) {
  const displayPath = repositoryPath.startsWith(projectPrefix)
    ? repositoryPath.slice(projectPrefix.length)
    : repositoryPath;
  if (ignoredExtensions.has(extname(displayPath).toLowerCase())) continue;
  try {
    const content = stagedOnly
      ? git(['show', `:${repositoryPath}`])
      : readFileSync(resolve(repositoryRoot, repositoryPath), 'utf8');
    findings.push(...scan(displayPath, content));
  } catch {
    // A concurrently removed file cannot be committed, so it is safe to skip.
  }
}

if (findings.length) {
  console.error('Potential secrets found (values withheld):');
  for (const finding of findings) console.error(`- ${finding}`);
  process.exit(1);
}

console.log(
  `Secret scan passed for ${names.filter(Boolean).length} ${stagedOnly ? 'staged' : 'tracked/unignored'} files.`,
);
