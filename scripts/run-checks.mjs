// Runs every check in scripts/checks/. Build first so the bundle check runs.
import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const run = (...args) => {
  const { status } = spawnSync(process.execPath, args, { cwd: root, stdio: 'inherit' });
  if (status !== 0) process.exit(status ?? 1);
};
run('node_modules/typescript/bin/tsc', '-p', 'tsconfig.json');
const checks = readdirSync(new URL('checks/', import.meta.url)).filter((name) => name.endsWith('.mjs')).sort();
for (const name of checks) run(`scripts/checks/${name}`);
