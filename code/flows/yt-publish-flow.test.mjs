import test from 'node:test';
import assert from 'node:assert/strict';
import { runPublish } from './yt-publish-flow.mjs';
import { TEMPLATE_VERSION, BLOCK } from './publish-gate.mjs';

const flag = {
  approved: true, channelId: 'UC_bigpulls_123', channelTitle: 'Big Pulls',
  platform: 'youtube', templateVersion: TEMPLATE_VERSION,
  approvedAt: '2026-12-17T00:41:00+02:00', privacyStatus: 'private',
};
const row = { id: 'row-7', videoSha256: 'sha-abc', platform: 'youtube', channelId: 'UC_bigpulls_123' };
const token = { accessToken: 'tok', obtainedAt: '2026-12-16T20:00:00Z' };
const NOW = new Date('2026-12-17T02:00:00Z').getTime();

function fakeYouTube({ liveChannel = 'UC_bigpulls_123', forcePublic = false, readError = null } = {}) {
  const state = { uploads: [], reads: 0 };
  return {
    state,
    deps: {
      readLiveChannel: async () => ({ channelId: liveChannel, channelTitle: 'Big Pulls' }),
      uploadVideo: async ({ row, privacyStatus }) => {
        state.uploads.push({ rowId: row.id, privacyStatus });
        return { videoId: 'yt-777' };
      },
      readVideoStatus: async () => {
        state.reads++;
        if (readError) return { error: readError };
        const last = state.uploads[state.uploads.length - 1];
        const actual = forcePublic ? 'public' : (last && last.privacyStatus ? last.privacyStatus : 'public');
        return { privacyStatus: actual, channelId: liveChannel };
      },
    },
  };
}

test('happy path: uploads private, verifies, records the ledger', async () => {
  const yt = fakeYouTube();
  const ledger = {};
  const saves = [];
  const r = await runPublish({
    row, flag, token, now: NOW,
    deps: { ...yt.deps, ledger, saveLedger: async (l) => saves.push(JSON.parse(JSON.stringify(l))) },
  });
  assert.equal(r.status, 'published', r.reason);
  assert.equal(yt.state.uploads.length, 1);
  assert.equal(yt.state.uploads[0].privacyStatus, 'private');
  assert.equal(yt.state.reads, 1);
  assert.equal(ledger[r.key].status, 'uploaded');
  assert.equal(saves.length, 2);
});

test('a second run of the same row never uploads twice', async () => {
  const yt = fakeYouTube();
  const ledger = {};
  const deps = { ...yt.deps, ledger, saveLedger: async () => {} };
  const first = await runPublish({ row, flag, token, now: NOW, deps });
  const second = await runPublish({ row, flag, token, now: NOW + 60000, deps });
  assert.equal(first.status, 'published');
  assert.equal(second.status, 'blocked');
  assert.equal(second.code, BLOCK.DUPLICATE_UPLOAD);
  assert.equal(yt.state.uploads.length, 1);
});

test('the YouTube session is a different channel: stops for review, uploads nothing', async () => {
  const yt = fakeYouTube({ liveChannel: 'UC_someone_else' });
  const r = await runPublish({ row, flag, token, now: NOW, deps: { ...yt.deps, ledger: {}, saveLedger: async () => {} } });
  assert.equal(r.status, 'needs_review');
  assert.equal(r.code, BLOCK.CHANNEL_MISMATCH);
  assert.equal(yt.state.uploads.length, 0);
});

test('the row is for another platform: stops', async () => {
  const yt = fakeYouTube();
  const r = await runPublish({ row: { ...row, platform: 'tiktok' }, flag, token, now: NOW, deps: { ...yt.deps, ledger: {}, saveLedger: async () => {} } });
  assert.equal(r.code, BLOCK.PLATFORM_MISMATCH);
  assert.equal(yt.state.uploads.length, 0);
});

test('a new template version needs a new approval', async () => {
  const yt = fakeYouTube();
  const r = await runPublish({ row, flag, token, now: NOW, requested: { templateVersion: 'yt-short-v6.0' }, deps: { ...yt.deps, ledger: {}, saveLedger: async () => {} } });
  assert.equal(r.code, BLOCK.TEMPLATE_MISMATCH);
});

test('no approval flag: nothing happens', async () => {
  const yt = fakeYouTube();
  const r = await runPublish({ row, flag: null, token, now: NOW, deps: { ...yt.deps, ledger: {}, saveLedger: async () => {} } });
  assert.equal(r.code, BLOCK.NO_FLAG);
  assert.equal(yt.state.uploads.length, 0);
});

test('a video that comes back public when private was approved is flagged, not accepted', async () => {
  const yt = fakeYouTube({ forcePublic: true });
  const ledger = {};
  const r = await runPublish({ row, flag, token, now: NOW, deps: { ...yt.deps, ledger, saveLedger: async () => {} } });
  assert.equal(r.status, 'needs_review');
  assert.equal(r.code, BLOCK.PRIVACY_MISMATCH);
  assert.equal(ledger[r.key].status, 'needs_review');
});

test('unreadable read-back is not treated as success', async () => {
  const yt = fakeYouTube({ readError: 'video not readable yet' });
  const r = await runPublish({ row, flag, token, now: NOW, deps: { ...yt.deps, ledger: {}, saveLedger: async () => {} } });
  assert.equal(r.status, 'needs_review');
  assert.equal(r.code, BLOCK.UPLOAD_UNVERIFIED);
});

test('a token past the 7 day Testing limit stops before any network call', async () => {
  const yt = fakeYouTube();
  const r = await runPublish({
    row, flag, now: NOW,
    token: { accessToken: 'tok', obtainedAt: '2026-12-09T20:00:00Z' },
    deps: { ...yt.deps, ledger: {}, saveLedger: async () => {} },
  });
  assert.equal(r.status, 'blocked');
  assert.equal(r.code, BLOCK.TOKEN_INVALID);
  assert.equal(yt.state.uploads.length, 0);
});

test('a failed upload is retryable, and the retry succeeds', async () => {
  const yt = fakeYouTube();
  const ledger = {};
  let first = true;
  const deps = {
    ...yt.deps,
    uploadVideo: async (a) => { if (first) { first = false; throw new Error('socket hang up'); } return yt.deps.uploadVideo(a); },
    ledger, saveLedger: async () => {},
  };
  const r1 = await runPublish({ row, flag, token, now: NOW, deps });
  assert.equal(r1.code, 'UPLOAD_FAILED');
  const r2 = await runPublish({ row, flag, token, now: NOW + 1000, deps });
  assert.equal(r2.status, 'published');
});
