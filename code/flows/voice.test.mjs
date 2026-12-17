import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveProvider, synthesize, VoiceError } from './voice.mjs';

const audio = Buffer.alloc(5000, 1);

function fakeFetch(handler) {
  const calls = [];
  const f = async (url, opts) => { calls.push({ url, opts }); return handler(url, opts); };
  f.calls = calls;
  return f;
}

test('edge-tts is refused by default', () => {
  const r = resolveProvider({ provider: 'edge', env: {} });
  assert.equal(r.ok, false);
  assert.equal(r.code, 'EDGE_BLOCKED');
});

test('edge-tts only runs with the explicit allow flag', () => {
  assert.equal(resolveProvider({ provider: 'edge', env: { ALLOW_EDGE_TTS: '1' } }).ok, true);
});

test('elevenlabs without a key refuses instead of falling back', () => {
  const r = resolveProvider({ provider: 'elevenlabs', env: {} });
  assert.equal(r.ok, false);
  assert.equal(r.code, 'MISSING_KEY');
  assert.match(r.reason, /refusing to fall back/);
});

test('default provider is elevenlabs, not edge', () => {
  const r = resolveProvider({ env: {} });
  assert.equal(r.provider, 'elevenlabs');
});

test('elevenlabs call carries the key, the model and the voice id', async () => {
  const ff = fakeFetch(async () => new Response(audio, { status: 200 }));
  const r = await synthesize({
    text: 'اختبار', outPath: null, provider: 'elevenlabs', voiceId: 'VOICE123', modelId: 'eleven_multilingual_v2',
    env: { ELEVENLABS_API_KEY: 'k-123' }, fetchImpl: ff,
  });
  assert.equal(r.ok, true);
  assert.equal(r.bytes, 5000);
  const { url, opts } = ff.calls[0];
  assert.match(url, /api\.elevenlabs\.io\/v1\/text-to-speech\/VOICE123/);
  assert.equal(opts.headers['xi-api-key'], 'k-123');
  const body = JSON.parse(opts.body);
  assert.equal(body.text, 'اختبار');
  assert.equal(body.model_id, 'eleven_multilingual_v2');
  assert.equal(body.voice_settings.use_speaker_boost, true);
});

test('no voice id is a hard failure, not a library default', async () => {
  const ff = fakeFetch(async () => new Response(audio, { status: 200 }));
  await assert.rejects(
    () => synthesize({ text: 'x', outPath: null, env: { ELEVENLABS_API_KEY: 'k' }, fetchImpl: ff }),
    (e) => e.code === 'MISSING_VOICE_ID' && /402/.test(e.message),
  );
  assert.equal(ff.calls.length, 0);
});

test('a provider error surfaces with the status, it does not silently pass', async () => {
  const ff = fakeFetch(async () => new Response('quota exceeded', { status: 401 }));
  await assert.rejects(
    () => synthesize({ text: 'x', outPath: null, voiceId: 'V', env: { ELEVENLABS_API_KEY: 'k' }, fetchImpl: ff }),
    (e) => e instanceof VoiceError && e.code === 'PROVIDER_ERROR' && /401/.test(e.message),
  );
});

test('a tiny or empty audio body is treated as failure', async () => {
  const ff = fakeFetch(async () => new Response(Buffer.alloc(10), { status: 200 }));
  await assert.rejects(() => synthesize({ text: 'x', outPath: null, voiceId: 'V', env: { ELEVENLABS_API_KEY: 'k' }, fetchImpl: ff }), (e) => e.code === 'EMPTY_AUDIO');
});

test('empty text never reaches the provider', async () => {
  const ff = fakeFetch(async () => new Response(audio, { status: 200 }));
  await assert.rejects(() => synthesize({ text: '   ', outPath: null, env: { ELEVENLABS_API_KEY: 'k' }, fetchImpl: ff }), (e) => e.code === 'EMPTY_TEXT');
  assert.equal(ff.calls.length, 0);
});
