// The redesign's promise: no watching, polling or rewriting Steam's page.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../frontend/', import.meta.url));
const files = [];
const walk = (dir) => readdirSync(dir).forEach((name) => {
  const path = join(dir, name);
  if (statSync(path).isDirectory()) walk(path);
  else if (/\.(ts|tsx)$/.test(name)) files.push(path);
});
walk(root);
assert.ok(files.length > 5);

const forbidden = [
  [/\bMutationObserver\b/, 'MutationObserver'],
  [/\bResizeObserver\b/, 'ResizeObserver'],
  [/\bsetInterval\s*\(/, 'setInterval'],
  [/\brequestAnimationFrame\s*\(/, 'requestAnimationFrame'],
  [/\bAddWindowCreateHook\b/, 'window-creation hook'],
  [/\.style\.(left|top|width|height|objectPosition)\s*=/, 'inline style writes on Steam elements'],
  [/\.style\.setProperty\(/, 'inline style writes on Steam elements'],
  [/classList\.(add|remove|toggle)\(/, 'class changes on Steam elements'],
  // Steam's hashed class names, e.g. NZMJ6g2iVnFsOOp-lDmIP.
  [/['"`.][A-Za-z_][A-Za-z0-9_-]{19,}['"`\s,{]/, 'hard-coded Steam class hashes'],
];
for (const file of files) {
  const text = readFileSync(file, 'utf8');
  for (const [pattern, label] of forbidden) {
    const match = text.match(pattern);
    if (label === 'hard-coded Steam class hashes' && match && !/\d/.test(match[0])) continue;
    assert.ok(!match, `${file}: ${label} (${match?.[0]})`);
  }
}
console.log(`No polling, observers or style rewriting in ${files.length} frontend files`);
