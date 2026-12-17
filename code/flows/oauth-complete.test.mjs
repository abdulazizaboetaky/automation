import test from 'node:test';
import assert from 'node:assert/strict';
import { exchangeCode } from './oauth-complete.mjs';

const CID = 'client-123';
const SECRET = 'secret-abc';
const RU = 'http://localhost:5678/rest/oauth2-credential/callback';

function fakeFetch(payload, status = 200) {
  const calls = [];
  const f = async (url, opts) => { calls.push({ url, opts }); return new Response(JSON.stringify(payload), { status }); };
  f.calls = calls;
  return f;
}

test('a good code becomes tokens with the fields the gate needs', async () => {
  const ff = fakeFetch({ access_token: 'at-1', refresh_token: 'rt-1', expires_in: 3599, scope: 'https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/spreadsheets', token_type: 'Bearer' });
  const r = await exchangeCode({ code: 'CODE1', clientId: CID, clientSecret: SECRET, redirectUri: RU, fetchImpl: ff });
  assert.equal(r.ok, true);
  assert.equal(r.tokens.access_token, 'at-1');
  assert.equal(r.tokens.refresh_token, 'rt-1');
  assert.ok(r.tokens.obtainedAt, 'obtainedAt is what the token-age gate reads');
  assert.ok(Date.parse(r.tokens.expires_at) > Date.now());
  assert.deepEqual(r.tokens.scope.split(' ').filter(Boolean).length, 2);
  const { url, opts } = ff.calls[0];
  assert.equal(url, 'https://oauth2.googleapis.com/token');
  const sent = new URLSearchParams(opts.body);
  assert.equal(sent.get('grant_type'), 'authorization_code');
  assert.equal(sent.get('code'), 'CODE1');
  assert.equal(sent.get('redirect_uri'), RU);
  assert.equal(sent.get('client_secret'), SECRET);
});

test('a rejected code comes back as a plain failure with Google\'s reason', async () => {
  const ff = fakeFetch({ error: 'invalid_grant', error_description: 'Bad Request' }, 400);
  const r = await exchangeCode({ code: 'WRONG', clientId: CID, clientSecret: SECRET, redirectUri: RU, fetchImpl: ff });
  assert.equal(r.ok, false);
  assert.equal(r.error, 'invalid_grant');
  assert.equal(r.description, 'Bad Request');
});

test('a missing refresh token is reported, not hidden', async () => {
  const ff = fakeFetch({ access_token: 'at-2', expires_in: 3599, scope: 'x' });
  const r = await exchangeCode({ code: 'C', clientId: CID, clientSecret: SECRET, redirectUri: RU, fetchImpl: ff });
  assert.equal(r.ok, true);
  assert.equal(r.tokens.refresh_token, null);
});

test('a non-JSON failure does not throw', async () => {
  const f = async () => new Response('<html>oops</html>', { status: 500 });
  const r = await exchangeCode({ code: 'C', clientId: CID, clientSecret: SECRET, redirectUri: RU, fetchImpl: f });
  assert.equal(r.ok, false);
  assert.match(r.error, /500/);
});
