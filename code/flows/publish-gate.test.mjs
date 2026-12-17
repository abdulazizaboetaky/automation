import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TEMPLATE_VERSION, BLOCK, validateFlag, checkGate, idempotencyKey, ledgerCheck,
  checkUploadRequest, postUploadCheck, tokenHealth,
} from './publish-gate.mjs';

const flag = {
  approved: true,
  channelId: 'UC_bigpulls_123',
  channelTitle: 'Big Pulls',
  platform: 'youtube',
  templateVersion: TEMPLATE_VERSION,
  approvedAt: '2026-12-17T00:41:00+02:00',
};
const live = { channelId: 'UC_bigpulls_123', channelTitle: 'Big Pulls' };
const requested = { platform: 'youtube', templateVersion: TEMPLATE_VERSION };

test('all three match: gate opens', () => {
  const r = checkGate({ flag, requested, live });
  assert.equal(r.ok, true, r.reason);
});

test('no flag on disk: blocked', () => {
  const r = checkGate({ flag: null, requested, live });
  assert.equal(r.ok, false);
  assert.equal(r.code, BLOCK.NO_FLAG);
});

test('flag not approved: blocked', () => {
  const r = checkGate({ flag: { ...flag, approved: false }, requested, live });
  assert.equal(r.code, BLOCK.NOT_APPROVED);
});

test('flag missing a field: blocked as unreadable', () => {
  const r = checkGate({ flag: { ...flag, channelId: '' }, requested, live });
  assert.equal(r.code, BLOCK.FLAG_UNREADABLE);
});

test('platform differs (tiktok vs youtube): blocked', () => {
  const r = checkGate({ flag, requested: { ...requested, platform: 'tiktok' }, live });
  assert.equal(r.code, BLOCK.PLATFORM_MISMATCH);
});

test('template version differs: blocked', () => {
  const r = checkGate({ flag, requested: { ...requested, templateVersion: 'yt-short-v6.0' }, live });
  assert.equal(r.code, BLOCK.TEMPLATE_MISMATCH);
});

test('live channel differs from approved channel: blocked', () => {
  const r = checkGate({ flag, requested, live: { channelId: 'UC_someone_else', channelTitle: 'Other' } });
  assert.equal(r.code, BLOCK.CHANNEL_MISMATCH);
  assert.match(r.reason, /UC_someone_else/);
});

test('channel unreadable: blocked, never assumed', () => {
  const r = checkGate({ flag, requested, live: { error: 'HTTP 401' } });
  assert.equal(r.code, BLOCK.CHANNEL_UNREADABLE);
});

test('row names a different channel: blocked', () => {
  const r = checkGate({ flag, requested: { ...requested, channelId: 'UC_other' }, live });
  assert.equal(r.code, BLOCK.CHANNEL_MISMATCH);
});

test('same row twice: second run is a duplicate', () => {
  const key = idempotencyKey({ rowId: 'row-7', videoSha256: 'abc', channelId: flag.channelId, platform: 'youtube', templateVersion: TEMPLATE_VERSION });
  const ledger = { [key]: { status: 'uploaded', videoId: 'yt123', at: '2026-12-17T01:00:00Z' } };
  const r = ledgerCheck(ledger, key);
  assert.equal(r.duplicate, true);
  assert.equal(r.code, BLOCK.DUPLICATE_UPLOAD);
});

test('a crashed run that never finished still blocks the retry', () => {
  const key = idempotencyKey({ rowId: 'row-8', videoSha256: 'def', channelId: flag.channelId, platform: 'youtube', templateVersion: TEMPLATE_VERSION });
  const r = ledgerCheck({ [key]: { status: 'in_progress', at: '2026-12-17T01:00:00Z' } }, key);
  assert.equal(r.duplicate, true);
});

test('a failed upload may be retried', () => {
  const key = idempotencyKey({ rowId: 'row-9', videoSha256: 'ghi', channelId: flag.channelId, platform: 'youtube', templateVersion: TEMPLATE_VERSION });
  const r = ledgerCheck({ [key]: { status: 'failed', at: '2026-12-17T01:00:00Z' } }, key);
  assert.equal(r.duplicate, false);
});

test('upload without an explicit privacy status: blocked', () => {
  assert.equal(checkUploadRequest({}).code, BLOCK.PRIVACY_NOT_SET);
  assert.equal(checkUploadRequest({ privacyStatus: '' }).code, BLOCK.PRIVACY_NOT_SET);
  assert.equal(checkUploadRequest({ privacyStatus: 'PRIVATE' }).code, BLOCK.PRIVACY_NOT_SET);
  assert.equal(checkUploadRequest({ privacyStatus: 'private' }).ok, true);
});

test('read-back says public when approval said private: blocked', () => {
  const r = postUploadCheck({ expectedPrivacy: 'private', actual: 'public' });
  assert.equal(r.code, BLOCK.PRIVACY_MISMATCH);
});

test('read-back unavailable: unverified, not success', () => {
  assert.equal(postUploadCheck({ expectedPrivacy: 'private', actual: undefined }).code, BLOCK.UPLOAD_UNVERIFIED);
});

test('read-back matches: ok', () => {
  assert.equal(postUploadCheck({ expectedPrivacy: 'private', actual: 'private' }).ok, true);
});

test('token older than 7 days: blocked loudly', () => {
  const now = new Date('2026-12-17T00:00:00Z').getTime();
  const r = tokenHealth({ obtainedAt: '2026-12-09T00:00:00Z', now });
  assert.equal(r.ok, false);
  assert.equal(r.code, BLOCK.TOKEN_INVALID);
});

test('token at 6.5 days: warns but runs', () => {
  const now = new Date('2026-12-17T00:00:00Z').getTime();
  const r = tokenHealth({ obtainedAt: '2026-12-10T12:00:00Z', now });
  assert.equal(r.ok, true);
  assert.equal(r.warn, true);
});

test('fresh token: no warning', () => {
  const now = new Date('2026-12-17T00:00:00Z').getTime();
  assert.equal(tokenHealth({ obtainedAt: '2026-12-16T00:00:00Z', now }).warn, undefined);
});
