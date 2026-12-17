// yt-publish-flow.mjs
// The runtime the n8n workflow mirrors, step for step. Every stop is a return, never a throw,
// so the caller can write the reason back to the sheet and alert instead of failing silently.
import {
  TEMPLATE_VERSION, BLOCK, checkGate, idempotencyKey, ledgerCheck,
  checkUploadRequest, postUploadCheck, tokenHealth,
} from './publish-gate.mjs';

export async function runPublish({ row, flag, requested = {}, token, deps }) {
  const {
    readLiveChannel, uploadVideo, readVideoStatus,
    ledger = {}, saveLedger = async () => {},
    now = Date.now(),
  } = deps;

  const req = {
    platform: requested.platform || row.platform || 'youtube',
    templateVersion: requested.templateVersion || TEMPLATE_VERSION,
    channelId: requested.channelId || row.channelId,
    rowId: row.id,
  };

  if (token?.obtainedAt) {
    const th = tokenHealth({ obtainedAt: token.obtainedAt, now });
    if (!th.ok) return { status: 'blocked', code: th.code, reason: th.reason };
  }

  const live = await readLiveChannel(token.accessToken);
  if (live.error) return { status: 'blocked', code: BLOCK.CHANNEL_UNREADABLE, reason: 'YouTube: ' + live.error };

  const gate = checkGate({ flag, requested: req, live });
  if (!gate.ok) return { status: 'needs_review', code: gate.code, reason: gate.reason, live };

  const key = idempotencyKey({
    rowId: row.id, videoSha256: row.videoSha256,
    channelId: flag.channelId, platform: flag.platform, templateVersion: flag.templateVersion,
  });
  const dup = ledgerCheck(ledger, key);
  if (dup.duplicate) return { status: 'blocked', code: dup.code, reason: dup.reason, key };

  const privacyStatus = flag.privacyStatus || 'private';
  const pre = checkUploadRequest({ privacyStatus });
  if (!pre.ok) return { status: 'blocked', code: pre.code, reason: pre.reason };

  ledger[key] = { status: 'in_progress', at: new Date(now).toISOString(), rowId: row.id };
  await saveLedger(ledger);

  let uploaded;
  try {
    uploaded = await uploadVideo({ row, privacyStatus, token: token.accessToken });
  } catch (e) {
    ledger[key] = { ...ledger[key], status: 'failed', at: new Date(now).toISOString(), error: String(e.message || e) };
    await saveLedger(ledger);
    return { status: 'blocked', code: 'UPLOAD_FAILED', reason: String(e.message || e), key };
  }
  if (uploaded.error || !uploaded.videoId) {
    ledger[key] = { ...ledger[key], status: 'failed', at: new Date(now).toISOString(), error: uploaded.error || 'no video id' };
    await saveLedger(ledger);
    return { status: 'blocked', code: 'UPLOAD_FAILED', reason: uploaded.error || 'upload returned no video id', key };
  }

  const back = await readVideoStatus(token.accessToken, uploaded.videoId);
  const verified = postUploadCheck({ expectedPrivacy: privacyStatus, actual: back.privacyStatus });
  if (!verified.ok) {
    ledger[key] = { ...ledger[key], status: 'needs_review', at: new Date(now).toISOString(), videoId: uploaded.videoId, error: verified.reason };
    await saveLedger(ledger);
    return { status: 'needs_review', code: verified.code, reason: verified.reason, videoId: uploaded.videoId, key };
  }

  if (back.channelId && back.channelId !== flag.channelId) {
    ledger[key] = { ...ledger[key], status: 'needs_review', at: new Date(now).toISOString(), videoId: uploaded.videoId };
    await saveLedger(ledger);
    return {
      status: 'needs_review', code: BLOCK.CHANNEL_MISMATCH,
      reason: 'video landed on ' + back.channelId + ', approval is for ' + flag.channelId,
      videoId: uploaded.videoId, key,
    };
  }

  ledger[key] = { status: 'uploaded', at: new Date(now).toISOString(), videoId: uploaded.videoId, privacyStatus, rowId: row.id };
  await saveLedger(ledger);
  return { status: 'published', code: 'OK', reason: 'uploaded ' + uploaded.videoId + ' as ' + privacyStatus + ' on ' + flag.channelTitle, videoId: uploaded.videoId, key, privacyStatus };
}
