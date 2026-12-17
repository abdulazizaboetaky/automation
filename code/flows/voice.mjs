// voice.mjs
// One place that decides which voice renders. ElevenLabs is the only provider allowed to
// produce a final video; edge-tts is kept behind an explicit allow flag for scratch work only,
// because the user rejected it and it must not slip back in as a silent fallback.

export class VoiceError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

export const DEFAULT_MODEL = 'eleven_multilingual_v2';

export function resolveProvider({ provider, env = {} } = {}) {
  const p = (provider || env.VOICE_PROVIDER || 'elevenlabs').toLowerCase();
  if (p === 'elevenlabs') {
    if (!env.ELEVENLABS_API_KEY) {
      return { ok: false, provider: p, code: 'MISSING_KEY', reason: 'ELEVENLABS_API_KEY is not set; refusing to fall back to another voice' };
    }
    return { ok: true, provider: p };
  }
  if (p === 'edge') {
    if (env.ALLOW_EDGE_TTS !== '1') {
      return { ok: false, provider: p, code: 'EDGE_BLOCKED', reason: 'edge-tts is blocked for rendered output; set ALLOW_EDGE_TTS=1 only for scratch tests' };
    }
    return { ok: true, provider: p };
  }
  return { ok: false, provider: p, code: 'UNKNOWN_PROVIDER', reason: `unknown voice provider ${p}` };
}

export async function synthesize({
  text, outPath, provider, voiceId, modelId, env = {}, fetchImpl = fetch,
}) {
  if (!text || !text.trim()) throw new VoiceError('EMPTY_TEXT', 'nothing to say');
  const resolved = resolveProvider({ provider, env });
  if (!resolved.ok) throw new VoiceError(resolved.code, resolved.reason);

  if (resolved.provider === 'elevenlabs') {
    const id = voiceId || env.ELEVENLABS_VOICE_ID;
    if (!id) throw new VoiceError('MISSING_VOICE_ID', 'ELEVENLABS_VOICE_ID is not set; a library voice id returns 402 on the free plan, so there is no default to fall back to');
    const url = `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(id)}?output_format=mp3_44100_128`;
    const body = {
      text,
      model_id: modelId || env.ELEVENLABS_MODEL_ID || DEFAULT_MODEL,
      voice_settings: { stability: 0.42, similarity_boost: 0.78, style: 0.12, use_speaker_boost: true },
    };
    const r = await fetchImpl(url, {
      method: 'POST',
      headers: { 'xi-api-key': env.ELEVENLABS_API_KEY, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
      body: JSON.stringify(body),
    });
    if (!r.ok) {
      const detail = await r.text().catch(() => '');
      throw new VoiceError('PROVIDER_ERROR', `ElevenLabs ${r.status}: ${String(detail).slice(0, 200)}`);
    }
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length < 2000) throw new VoiceError('EMPTY_AUDIO', `only ${buf.length} bytes came back`);
    if (outPath) await import('node:fs/promises').then((fs) => fs.writeFile(outPath, buf));
    return { ok: true, provider: 'elevenlabs', voiceId: id, bytes: buf.length, outPath };
  }

  // edge path, only reachable when explicitly allowed
  const { execFile } = await import('node:child_process');
  const bin = env.EDGE_TTS_BIN || `${process.env.HOME}/.local/bin/edge-tts`;
  const voice = voiceId || 'ar-EG-SalmaNeural';
  await new Promise((res, rej) => {
    execFile(bin, ['--voice', voice, '--text', text, '--write-media', outPath], (e) => (e ? rej(new VoiceError('PROVIDER_ERROR', String(e.message))) : res()));
  });
  return { ok: true, provider: 'edge', voiceId: voice, outPath };
}
