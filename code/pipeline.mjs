#!/usr/bin/env node
// pipeline.mjs — business name + city  ->  verified dossier -> demo site -> message -> log.
// Usage:
//   node pipeline.mjs run --leads data/leads.json [--out out] [--angle proof]
//   node pipeline.mjs status [--out out]
import fs from 'node:fs';
import path from 'node:path';
import { enrich } from './lib/research.mjs';
import { renderSite, waNumber } from './lib/site.mjs';
import { renderMessages, waLink } from './lib/message.mjs';
import { appendLog, readLog } from './lib/log.mjs';

const argv = process.argv.slice(2);
const cmd = argv[0] || 'run';
const opt = (k, d) => { const i = argv.indexOf('--' + k); return i >= 0 ? argv[i + 1] : d; };
const OUT = opt('out', 'out');
const ANGLE = opt('angle', 'proof');
const OWNER = opt('owner', 'abdulazizaboetaky');
export const demoUrlFor = (slug) => `https://${OWNER}.github.io/${slug}/`;

async function run() {
  const leadsFile = opt('leads', 'data/leads.json');
  const leads = JSON.parse(fs.readFileSync(leadsFile, 'utf8'));
  const rows = [];
  for (const lead of leads) {
    const d = await enrich(lead);
    const demo_url = lead.demo_url || demoUrlFor(d.slug);
    const dir = path.join(OUT, d.slug);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'index.html'), renderSite(d));
    const msgs = renderMessages(d, { demoUrl: demo_url });
    const chosen = msgs[ANGLE] ? ANGLE : 'proof';
    fs.writeFileSync(path.join(dir, 'dossier.json'), JSON.stringify(d, null, 2));
    fs.writeFileSync(path.join(dir, 'messages.json'), JSON.stringify(msgs, null, 2));
    rows.push({
      ts: new Date().toISOString(), business: d.name, category: d.category, city: d.city,
      phone: d.phone || '', channel: waNumber(d.whatsapp || d.phone) ? 'whatsapp' : (d.phone ? 'call' : 'none'), gap: d.gap,
      demo_url, angle: chosen, status: 'ready_to_send',
      wa_link: waLink(d.whatsapp || d.phone, msgs[chosen]), message: msgs[chosen],
    });
    console.log(`\n== ${d.name} (${d.category}, ${d.city})`);
    console.log(`   gap: ${d.gap}  | site_status: ${d.site_status} | phone: ${d.phone || '-'}`);
    console.log(`   site: ${path.join(dir, 'index.html')}  ->  ${demo_url}`);
    console.log(`   message[${chosen}]: ${msgs[chosen].replace(/\n/g, ' ⏎ ')}`);
    const wl = waLink(d.whatsapp || d.phone, msgs[chosen]);
    console.log(`   wa: ${wl ? wl.slice(0, 80) + '…' : 'no WhatsApp number (landline)'}`);
  }
  const csv = appendLog(OUT, rows);
  console.log(`\nlogged ${rows.length} rows -> ${csv}`);
}

function status() {
  const rows = readLog(OUT);
  const by = rows.reduce((a, r) => (a[r.status] = (a[r.status] || 0) + 1, a), {});
  console.log(`log rows: ${rows.length}`, by);
  rows.slice(-5).forEach(r => console.log(` - ${r.business} | ${r.channel} | ${r.status} | ${r.demo_url}`));
}

if (cmd === 'run') await run();
else if (cmd === 'status') status();
else { console.log('commands: run, status'); process.exit(1); }
