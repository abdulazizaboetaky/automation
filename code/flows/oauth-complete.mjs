// oauth-complete.mjs
// Takes the code Google puts in the failed localhost redirect, exchanges it, and writes
// tokens where the gate can read them. Never prints a token.
import fs from 'node:fs';

const arg = (name, def = null) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : def;
};

export async function exchangeCode({ code, clientId, clientSecret, redirectUri, fetchImpl = fetch }) {
  const body = new URLSearchParams({
    code, client_id: clientId, client_secret: clientSecret,
    redirect_uri: redirectUri, grant_type: 'authorization_code',
  });
  const r = await fetchImpl('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) {
    return { ok: false, error: j.error || `HTTP ${r.status}`, description: j.error_description || '' };
  }
  const now = Date.now();
  return {
    ok: true,
    tokens: {
      access_token: j.access_token,
      refresh_token: j.refresh_token || null,
      scope: j.scope || '',
      token_type: j.token_type || 'Bearer',
      expires_at: new Date(now + (j.expires_in || 3600) * 1000).toISOString(),
      obtainedAt: new Date(now).toISOString(),
    },
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const codeFile = arg('code-file');
  const secretFile = arg('secret-file');
  const clientId = arg('client-id');
  const out = arg('out', '/tmp/google-tokens.json');
  const redirectUri = arg('redirect-uri', 'http://localhost:5678/rest/oauth2-credential/callback');
  if (!codeFile || !secretFile || !clientId) {
    console.error('need --code-file --secret-file --client-id');
    process.exit(2);
  }
  const code = fs.readFileSync(codeFile, 'utf8').trim();
  const clientSecret = fs.readFileSync(secretFile, 'utf8').replace(/[\r\n]/g, '');
  const res = await exchangeCode({ code, clientId, clientSecret, redirectUri });
  if (!res.ok) {
    console.error('exchange failed:', res.error, res.description);
    process.exit(1);
  }
  fs.writeFileSync(out, JSON.stringify(res.tokens, null, 1), { mode: 0o600 });
  console.log(JSON.stringify({
    ok: true, out, has_refresh: Boolean(res.tokens.refresh_token),
    scopes: res.tokens.scope.split(' ').filter(Boolean), expires_at: res.tokens.expires_at,
  }));
}
