import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { initialSession, sessionForUser, currentAccess, isProtectedArea, withAuthDeadline } from '../lib/auth-navigation.mjs';
let session = sessionForUser(initialSession, { id: 'one' });
const verified = { identity: session.identity, profile: { role: 'admin' }, memberships: [{ organization_id: 'org' }] };
assert.equal(currentAccess(session, verified), verified);
const firstUser = session.user;
for (let i = 0; i < 20; i++) {
  session = sessionForUser(session, { id: 'one', refreshed: i });
  assert.equal(session.user, firstUser);
  assert.equal(currentAccess(session, verified), verified);
  assert.equal(session.loading, false);
}
session = sessionForUser(session, { id: 'two' });
assert.equal(currentAccess(session, verified), null);
session = sessionForUser(session, null);
assert.equal(currentAccess(session, verified), null);
session = sessionForUser(session, { id: 'one' });
assert.equal(currentAccess(session, verified), null, 'Relogin must not reuse old permissions');
for (const path of ['/admin', '/admin/match/123', '/admin/login', '/team-rep']) assert.equal(isProtectedArea(path), true);
for (const path of ['/', '/match/123', '/team/123', '/adminish']) assert.equal(isProtectedArea(path), false);
assert.equal(await withAuthDeadline(Promise.resolve('ok'), 100), 'ok');
await assert.rejects(withAuthDeadline(new Promise(() => {}), 5), /timed out/);
const root = readFileSync(new URL('../components/Providers.jsx', import.meta.url), 'utf8');
assert.match(root, /<AuthProvider>\{children\}<\/AuthProvider>/);
for (const path of ['../app/admin/layout.jsx','../app/team-rep/layout.jsx']) assert.doesNotMatch(readFileSync(new URL(path, import.meta.url), 'utf8'), /<AuthProvider>/);
const layout = readFileSync(new URL('../app/layout.jsx', import.meta.url), 'utf8');
const boot = layout.match(/__html: `([^`]+)`/)[1];
for (const mode of ['light','dark']) {
  const html = { dataset: {}, style: {} };
  runInNewContext(boot, { localStorage: { getItem: () => mode }, document: { documentElement: html } });
  assert.equal(html.dataset.theme, mode);
  assert.equal(html.style.colorScheme, mode);
}
const shell = readFileSync(new URL('../components/admin/AdminPortalShell.jsx', import.meta.url), 'utf8');
assert.match(shell, /background: "var\(--tl-loading-bg\)"/);
const publicLoading = readFileSync(new URL('../app/team/[id]/loading.jsx', import.meta.url), 'utf8');
assert.doesNotMatch(publicLoading, /#000|#171719/);
console.log('Auth navigation: stable identities, account isolation, timeout recovery, persistent provider and theme bootstrap checks passed.');
