#!/usr/bin/env node
// deploy.mjs — publish each built site to GitHub Pages, one fixed URL per site.
// Needs GH_TOKEN (repo scope) and GH_OWNER. Uses the REST API only: no git, no server.
import fs from 'node:fs';
import path from 'node:path';

const TOKEN = process.env.GH_TOKEN;
const OWNER = process.env.GH_OWNER || 'abdulazizaboetaky';
const OUT = process.env.OUT_DIR || 'out';
const API = 'https://api.github.com';
if (!TOKEN) { console.error('GH_TOKEN missing'); process.exit(1); }

const H = { authorization: `token ${TOKEN}`, accept: 'application/vnd.github+json', 'user-agent': 'leadwise-automation' };
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

async function api(method, url, body) {
  const r = await fetch(API + url, { method, headers: { ...H, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const txt = await r.text();
  let json = null; try { json = txt ? JSON.parse(txt) : null; } catch { json = { raw: txt.slice(0, 200) }; }
  return { ok: r.ok, status: r.status, json };
}

async function deployRepo(repo, files) {
  const head = await api('GET', `/repos/${OWNER}/${repo}`);
  if (head.status === 404) {
    const c = await api('POST', '/user/repos', { name: repo, private: false, auto_init: false, has_issues: false, has_wiki: false, description: 'Demo site' });
    if (!c.ok && c.status !== 422) return { repo, error: `create ${c.status} ${JSON.stringify(c.json).slice(0, 160)}` };
  }
  for (const [name, content] of Object.entries(files)) {
    const b64 = Buffer.from(content, 'utf8').toString('base64');
    let cur = await api('GET', `/repos/${OWNER}/${repo}/contents/${name}`);
    const body = { message: `deploy ${name}`, content: b64, branch: 'main' };
    if (cur.ok && cur.json && cur.json.sha) body.sha = cur.json.sha;
    const put = await api('PUT', `/repos/${OWNER}/${repo}/contents/${name}`, body);
    if (!put.ok) return { repo, error: `upload ${name} ${put.status} ${JSON.stringify(put.json).slice(0, 160)}` };
  }
  const p = await api('POST', `/repos/${OWNER}/${repo}/pages`, { source: { branch: 'main', path: '/' } });
  if (!p.ok && p.status !== 409) return { repo, error: `pages ${p.status} ${JSON.stringify(p.json).slice(0, 200)}` };
  return { repo, url: `https://${OWNER}.github.io/${repo}/`, status: 'submitted' };
}

const slugs = fs.readdirSync(OUT).filter(n => fs.existsSync(path.join(OUT, n, 'index.html')));
const results = [];
for (const slug of slugs) {
  const html = fs.readFileSync(path.join(OUT, slug, 'index.html'), 'utf8');
  const r = await deployRepo(slug, { 'index.html': html });
  results.push(r);
  console.log(JSON.stringify(r));
}
const deadline = Date.now() + 70000;
const live = results.filter(x => !x.error);
for (const r of live) r.status = 'queued';
while (Date.now() < deadline && live.some(r => r.status !== 'built')) {
  await sleep(6000);
  for (const r of live) {
    const g = await api('GET', `/repos/${OWNER}/${r.repo}/pages`);
    if (g.ok && g.json) { r.status = g.json.status || r.status; if (g.json.html_url) r.url = g.json.html_url; }
  }
  console.log('poll:', live.map(r => `${r.repo}=${r.status}`).join(' '));
}
for (const r of live) {
  const probe = await fetch(r.url, { redirect: 'follow' }).then(x => `${x.status}`).catch(e => 'ERR');
  console.log(`probe ${r.url} -> ${probe} (pages=${r.status})`);
}
