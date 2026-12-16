// lib/log.mjs — one append-only log: CSV (opens in Excel/Sheets) + JSONL.
import fs from 'node:fs';
import path from 'node:path';
const COLS = ['ts', 'business', 'category', 'city', 'phone', 'channel', 'gap', 'demo_url', 'angle', 'status', 'wa_link', 'message'];
const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
export function appendLog(dir, rows) {
  fs.mkdirSync(dir, { recursive: true });
  const csv = path.join(dir, 'outreach-log.csv');
  if (!fs.existsSync(csv)) fs.writeFileSync(csv, '\uFEFF' + COLS.join(',') + '\n');
  fs.appendFileSync(csv, rows.map(r => COLS.map(c => q(r[c])).join(',')).join('\n') + '\n');
  fs.appendFileSync(path.join(dir, 'outreach-log.jsonl'), rows.map(r => JSON.stringify(r)).join('\n') + '\n');
  return csv;
}
export function readLog(dir) {
  const f = path.join(dir, 'outreach-log.jsonl');
  if (!fs.existsSync(f)) return [];
  return fs.readFileSync(f, 'utf8').trim().split('\n').filter(Boolean).map(l => JSON.parse(l));
}
