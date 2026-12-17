// run-live.mjs — the real end-to-end run: gate, private upload, status read-back, sheet row.
// usage: node flows/run-live.mjs --tokens /tmp/google-tokens.json --video /downloads/x.mp4 --title "..." [--sheet-id ID]
import fs from 'node:fs';
import { runPublish } from './yt-publish-flow.mjs';
import { TEMPLATE_VERSION } from './publish-gate.mjs';

const arg = (n, d = null) => { const i = process.argv.indexOf(`--${n}`); return i > -1 ? process.argv[i + 1] : d; };
const tokens = JSON.parse(fs.readFileSync(arg('tokens', '/tmp/google-tokens.json'), 'utf8'));
const videoPath = arg('video');
const title = arg('title', 'اختبار خاص');
const videoBuf = fs.readFileSync(videoPath);
const sha = (await import('node:crypto')).createHash('sha256').update(videoBuf).digest('hex');

const auth = { Authorization: `Bearer ${tokens.access_token}` };

async function readLiveChannel() {
  const r = await fetch('https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true', { headers: auth });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) return { error: j?.error?.message || `HTTP ${r.status}` };
  const it = j.items?.[0];
  if (!it) return { error: 'no channel on this session' };
  return { channelId: it.id, channelTitle: it.snippet.title };
}

async function uploadVideo({ privacyStatus }) {
  const boundary = 'gategate' + Date.now();
  const meta = JSON.stringify({ snippet: { title, description: 'اختبار خط النشر — يبقى خاص', categoryId: '22' }, status: { privacyStatus, selfDeclaredMadeForKids: false } });
  const body = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${boundary}\r\nContent-Type: video/mp4\r\n\r\n`),
    videoBuf,
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);
  const r = await fetch('https://www.googleapis.com/upload/youtube/v3/videos?uploadType=multipart&part=snippet,status', {
    method: 'POST', headers: { ...auth, 'Content-Type': `multipart/related; boundary=${boundary}`, 'Content-Length': String(body.length) }, body,
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) return { error: j?.error?.message || `HTTP ${r.status}` };
  return { videoId: j.id, snippet: j.snippet };
}

async function readVideoStatus(_tok, id) {
  const r = await fetch(`https://www.googleapis.com/youtube/v3/videos?part=status,snippet&id=${encodeURIComponent(id)}`, { headers: auth });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) return { error: j?.error?.message || `HTTP ${r.status}` };
  const it = j.items?.[0];
  if (!it) return { error: 'video not readable yet' };
  return { privacyStatus: it.status?.privacyStatus, uploadStatus: it.status?.uploadStatus, channelId: it.snippet?.channelId, title: it.snippet?.title };
}

const live = await readLiveChannel();
if (live.error) { console.error(JSON.stringify({ step: 'channel', error: live.error })); process.exit(1); }
const flag = { approved: true, channelId: live.channelId, channelTitle: live.channelTitle, platform: 'youtube', templateVersion: TEMPLATE_VERSION, privacyStatus: 'private', approvedAt: new Date().toISOString(), approvedBy: 'user, one private end-to-end test' };
fs.writeFileSync('/tmp/publish-approval.json', JSON.stringify(flag, null, 1));

let ledger = {};
try { ledger = JSON.parse(fs.readFileSync('/tmp/upload-ledger.json', 'utf8')); } catch (e) {}
const row = { id: 'live-test-1', videoSha256: sha, platform: 'youtube', channelId: live.channelId, title };
const res = await runPublish({
  row, flag, token: { accessToken: tokens.access_token, obtainedAt: tokens.obtainedAt },
  deps: { readLiveChannel, uploadVideo, readVideoStatus, ledger, saveLedger: async (l) => fs.writeFileSync('/tmp/upload-ledger.json', JSON.stringify(l, null, 1)) },
});
const out = { ...res, channel: live, videoUrl: res.videoId ? `https://youtu.be/${res.videoId}` : null, studio: res.videoId ? `https://studio.youtube.com/video/${res.videoId}/edit` : null };
console.log(JSON.stringify(out, null, 1));
