#!/usr/bin/env node

import { execFileSync } from 'node:child_process';
import { relative, resolve } from 'node:path';

const projectRoot = resolve(import.meta.dirname, '..');
const repositoryRoot = execFileSync('git', ['rev-parse', '--show-toplevel'], {
  cwd: projectRoot,
  encoding: 'utf8',
}).trim();
const hooksPath = relative(repositoryRoot, resolve(projectRoot, '.githooks')).replaceAll('\\', '/');

execFileSync('git', ['config', 'core.hooksPath', hooksPath], { cwd: repositoryRoot });
console.log(`Git hooks installed from ${hooksPath}.`);
