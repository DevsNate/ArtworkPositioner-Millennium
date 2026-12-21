// The built .star holds the backend, the frontend and the hook exports.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';

const star = 'dist/artwork-and-logo-positioner.star';
if (!existsSync(star)) {
  console.log('Bundle check skipped: run pnpm build first.');
  process.exit(0);
}
const inspect = (query) => execFileSync(process.execPath, ['node_modules/@steambrew/starlight/bin/starlight.js', '-i', star, '-q', query], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
const backend = inspect('backend:backend/main.lua');
const frontend = inspect('frontend:bundle.js');
assert.ok(backend.includes('local patches = {'), 'backend with serve patches');
assert.ok(backend.includes('artwork-positioner'), 'v1.1 data folder');
for (const name of ['logoBox', 'applyLogoBox', 'heroStyle', 'applyHeroStyle', 'capsuleOverlay', 'libraryMenuItems', 'heroMenuItems', 'editLogo', 'hasLogoPosition', 'resetLogo']) {
  assert.ok(frontend.includes(name), `frontend exports ${name}`);
}
assert.ok(frontend.includes('Right-click the header artwork to check'), 'unopened header menu has a check prompt');
assert.ok(!/MutationObserver|setInterval/.test(frontend), 'no observers or polling in the bundle');
console.log('Bundle has backend, frontend and every hook');
