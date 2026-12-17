// publish-gate.mjs
// The publish gate for the YouTube flow. Nothing uploads unless this module says ok.
// Three things must match the approval at run time: channel, platform, template version.
// Then the live channel is read from YouTube, duplicates are blocked by idempotency key,
// the privacy status is set explicitly, and the result is read back and confirmed.

export const TEMPLATE_VERSION = 'yt-short-v5.0';

export const BLOCK = {
  NO_FLAG: 'NO_FLAG',
  FLAG_UNREADABLE: 'FLAG_UNREADABLE',
  NOT_APPROVED: 'NOT_APPROVED',
  PLATFORM_MISMATCH: 'PLATFORM_MISMATCH',
  TEMPLATE_MISMATCH: 'TEMPLATE_MISMATCH',
  CHANNEL_MISMATCH: 'CHANNEL_MISMATCH',
  CHANNEL_UNREADABLE: 'CHANNEL_UNREADABLE',
  DUPLICATE_UPLOAD: 'DUPLICATE_UPLOAD',
  PRIVACY_NOT_SET: 'PRIVACY_NOT_SET',
  PRIVACY_MISMATCH: 'PRIVACY_MISMATCH',
  TOKEN_INVALID: 'TOKEN_INVALID',
  UPLOAD_UNVERIFIED: 'UPLOAD_UNVERIFIED',
};

const REQUIRED_FLAG_FIELDS = ['approved', 'channelId', 'channelTitle', 'platform', 'templateVersion', 'approvedAt'];

// ---------------------------------------------------------------- flag

export function validateFlag(flag) {
  if (!flag || typeof flag !== 'object') return { ok: false, code: BLOCK.NO_FLAG, reason: 'no approval flag on disk' };
  const missing = REQUIRED_FLAG_FIELDS.filter((f) => flag[f] === undefined || flag[f] === null || flag[f] === '');
  if (missing.length) return { ok: false, code: BLOCK.FLAG_UNREADABLE, reason: `flag is missing ${missing.join(', ')}` };
  if (flag.approved !== true) return { ok: false, code: BLOCK.NOT_APPROVED, reason: 'flag is not approved' };
  return { ok: true };
}

// ---------------------------------------------------------------- gate

// requested: { platform, templateVersion, channelId, rowId }
// live:      { channelId, channelTitle }  <- read from YouTube, never from config
export function checkGate({ flag, requested, live }) {
  const v = validateFlag(flag);
  if (!v.ok) return { ok: false, ...v };

  const wantPlatform = (requested.platform || 'youtube').toLowerCase();
  if (wantPlatform !== String(flag.platform).toLowerCase()) {
    return {
      ok: false, code: BLOCK.PLATFORM_MISMATCH,
      reason: `run is for ${wantPlatform}, approval is for ${flag.platform}`,
    };
  }

  const wantVersion = requested.templateVersion || TEMPLATE_VERSION;
  if (wantVersion !== flag.templateVersion) {
    return {
      ok: false, code: BLOCK.TEMPLATE_MISMATCH,
      reason: `run uses template ${wantVersion}, approval covers ${flag.templateVersion}`,
    };
  }

  if (!live || !live.channelId) {
    return { ok: false, code: BLOCK.CHANNEL_UNREADABLE, reason: 'could not read the authenticated channel from YouTube' };
  }
  if (live.channelId !== flag.channelId) {
    return {
      ok: false, code: BLOCK.CHANNEL_MISMATCH,
      reason: `YouTube session is ${live.channelId} (${live.channelTitle || 'unknown'}), approval is for ${flag.channelId} (${flag.channelTitle})`,
    };
  }
  if (requested.channelId && requested.channelId !== flag.channelId) {
    return {
      ok: false, code: BLOCK.CHANNEL_MISMATCH,
      reason: `row asks for channel ${requested.channelId}, approval is for ${flag.channelId}`,
    };
  }
  return { ok: true, code: 'OK', reason: 'channel, platform and template all match the approval' };
}

// ---------------------------------------------------------------- duplicates

export function idempotencyKey({ rowId, videoSha256, channelId, platform, templateVersion }) {
  const parts = [String(rowId), String(videoSha256), String(channelId), String(platform), String(templateVersion)];
  // FNV-1a, stable and dependency free; the key is for equality, not secrecy.
  let h = 0x811c9dc5;
  const s = parts.join('|');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `v1-${h.toString(16).padStart(8, '0')}-${s.length}`;
}

// ledger entries: { [key]: { status: 'in_progress'|'uploaded'|'failed', videoId?, at } }
export function ledgerCheck(ledger, key) {
  const entry = ledger && ledger[key];
  if (!entry) return { duplicate: false };
  if (entry.status === 'uploaded' || entry.status === 'in_progress') {
    return {
      duplicate: true, code: BLOCK.DUPLICATE_UPLOAD,
      reason: `this row was already ${entry.status === 'uploaded' ? 'uploaded' : 'started'} (${entry.videoId || 'no video id yet'})`,
      entry,
    };
  }
  return { duplicate: false, entry };
}

// ---------------------------------------------------------------- privacy

// The upload request must name its privacy explicitly. November 2026: an omitted
// privacyStatus defaults to public, so omission is treated as a block, not a default.
export function checkUploadRequest({ privacyStatus }) {
  const allowed = ['private', 'unlisted', 'public'];
  if (!privacyStatus || !allowed.includes(privacyStatus)) {
    return { ok: false, code: BLOCK.PRIVACY_NOT_SET, reason: 'upload request does not set status.privacyStatus explicitly' };
  }
  return { ok: true };
}

export function postUploadCheck({ expectedPrivacy, actual }) {
  if (!actual) return { ok: false, code: BLOCK.UPLOAD_UNVERIFIED, reason: 'upload returned no readable status' };
  if (actual !== expectedPrivacy) {
    return {
      ok: false, code: BLOCK.PRIVACY_MISMATCH,
      reason: `video is ${actual} but the approval says ${expectedPrivacy}`,
    };
  }
  return { ok: true };
}

// ---------------------------------------------------------------- token

// Testing-status projects get a refresh token that dies after 7 days (Google OAuth docs).
export function tokenHealth({ obtainedAt, now = Date.now(), maxAgeDays = 7, warnDays = 6 }) {
  const ageDays = (now - new Date(obtainedAt).getTime()) / 86400000;
  if (!Number.isFinite(ageDays)) return { ok: false, code: BLOCK.TOKEN_INVALID, reason: 'token age unknown' };
  if (ageDays >= maxAgeDays) {
    return { ok: false, code: BLOCK.TOKEN_INVALID, reason: `token is ${ageDays.toFixed(1)} days old; Testing-mode tokens expire at 7 days, re-authorise` };
  }
  if (ageDays >= warnDays) {
    return { ok: true, warn: true, reason: `token is ${ageDays.toFixed(1)} days old and will expire at 7 days` };
  }
  return { ok: true };
}

// ---------------------------------------------------------------- adapters

export async function readLiveChannel(token, fetchImpl = fetch) {
  const r = await fetchImpl('https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true', {
    headers: { Authorization: `Bearer ${token}` },
  });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) return { error: body?.error?.message || `HTTP ${r.status}` };
  const item = body.items?.[0];
  if (!item) return { error: 'no channel on this session' };
  return { channelId: item.id, channelTitle: item.snippet?.title || '' };
}

export async function readVideoStatus(token, videoId, fetchImpl = fetch) {
  const r = await fetchImpl(`https://www.googleapis.com/youtube/v3/videos?part=status&id=${encodeURIComponent(videoId)}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) return { error: body?.error?.message || `HTTP ${r.status}` };
  const item = body.items?.[0];
  if (!item) return { error: 'video not readable yet' };
  return { privacyStatus: item.status?.privacyStatus, uploadStatus: item.status?.uploadStatus };
}
