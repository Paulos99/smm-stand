// Yandex SpeechKit for the voice mode of «Допрос клиента»: TTS v3 (MP3) and sync STT v1 (16 kHz LPCM, ≤30 s per request).
// Recordings are processed in memory and dropped; only TTS output for identical texts is cached (in memory).
export const VOICE_RATE = 16000, VOICE_MAX_S = 60;
const STT_CHUNK_S = 28;

export function createSpeech({ iamToken, folder }) {
  const cache = new Map(); // `${voice}|${role}|${text}` -> Buffer (mp3), ~80 items
  async function tts(text, { voice = 'alena', role = '', speed = 1 } = {}) {
    text = String(text || '').replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 900);
    if (!text) throw Object.assign(new Error('Пустой текст'), { code: 400 });
    const key = `${voice}|${role}|${speed}|${text}`; const hit = cache.get(key); if (hit) { cache.delete(key); cache.set(key, hit); return hit; }
    const hints = [{ voice }]; if (role) hints.push({ role }); if (speed !== 1) hints.push({ speed });
    const r = await fetch('https://tts.api.cloud.yandex.net/tts/v3/utteranceSynthesis', { method: 'POST',
      headers: { authorization: 'Bearer ' + await iamToken(), 'x-folder-id': folder, 'content-type': 'application/json' },
      body: JSON.stringify({ text, hints, outputAudioSpec: { containerAudio: { containerAudioType: 'MP3' } }, loudnessNormalizationType: 'LUFS', unsafeMode: true }),
      signal: AbortSignal.timeout(25000) });
    const t = await r.text(); if (!r.ok) throw Object.assign(new Error('ai tts ' + r.status + ' ' + t.slice(0, 160)), { code: 502 });
    const buf = Buffer.concat(t.split('\n').filter(Boolean).map(l => { try { return Buffer.from(JSON.parse(l).result?.audioChunk?.data || '', 'base64'); } catch { return Buffer.alloc(0); } }));
    if (!buf.length) throw Object.assign(new Error('ai tts empty'), { code: 502 });
    cache.set(key, buf); if (cache.size > 80) cache.delete(cache.keys().next().value);
    return buf;
  }
  // upload: 8-bit G.711 μ-law mono 16 kHz (half the size of 16-bit PCM); expanded here to LPCM for SpeechKit
  function mulaw(buf) {
    const out = Buffer.alloc(buf.length * 2);
    for (let i = 0; i < buf.length; i++) { const u = ~buf[i] & 0xff, e = (u >> 4) & 7, m = u & 15; const x = (((m << 3) + 0x84) << e) - 0x84; out.writeInt16LE(u & 0x80 ? -x : x, i * 2); }
    return out;
  }
  function cuts(pcm) { // ≤28 s pieces, cut at the quietest 100 ms between 20 and 28 s so words stay whole
    const n = pcm.length / 2, max = STT_CHUNK_S * VOICE_RATE, win = VOICE_RATE / 10, out = []; let a = 0;
    while (n - a > max) {
      let best = a + max, bestE = Infinity;
      for (let s = a + 20 * VOICE_RATE; s + win <= a + max; s += win / 2) { let e = 0; for (let k = s; k < s + win; k += 4) e += Math.abs(pcm.readInt16LE(k * 2)); if (e < bestE) { bestE = e; best = s + win / 2; } }
      out.push([a, best]); a = best;
    }
    out.push([a, n]); return out.map(([x, y]) => pcm.subarray(x * 2, y * 2));
  }
  async function stt(ulaw) {
    const pcm = mulaw(ulaw);
    const parts = await Promise.all(cuts(pcm).map(async (b) => {
      const r = await fetch(`https://stt.api.cloud.yandex.net/speech/v1/stt:recognize?folderId=${folder}&lang=ru-RU&format=lpcm&sampleRateHertz=${VOICE_RATE}&topic=general`,
        { method: 'POST', headers: { authorization: 'Bearer ' + await iamToken() }, body: b, signal: AbortSignal.timeout(30000) });
      const j = await r.json().catch(() => ({})); if (!r.ok) throw Object.assign(new Error('ai stt ' + r.status + ' ' + JSON.stringify(j).slice(0, 160)), { code: 502 });
      return String(j.result || '').trim();
    }));
    let t = parts.filter(Boolean).join(' ').replace(/\s+/g, ' ').trim(); if (!t) return '';
    t = t[0].toUpperCase() + t.slice(1);
    const q = /(^|\s)(как|что|какой|какая|какое|какие|каким|какую|каких|когда|сколько|почему|зачем|где|куда|откуда|кто|чем|чего|кого|кому|можно|подскажите|расскажите|скажите)(\s|$)/i.test(t) || /\sли(\s|$)/i.test(t);
    return t + (q ? '?' : '.');
  }
  return { tts, stt };
}
// a distinct voice per client character; an unknown male name gets a male voice
export const VOICES = { 'Марина': { voice: 'marina', role: 'friendly' }, 'Ирина': { voice: 'dasha', role: 'friendly' }, 'Светлана': { voice: 'jane', role: 'good' }, 'Наталья': { voice: 'lera', role: 'friendly' },
  'Елена': { voice: 'julia', role: 'neutral' }, 'Анастасия': { voice: 'masha', role: 'friendly' }, 'Вера': { voice: 'alena', role: 'good' },
  'Артём': { voice: 'filipp' }, 'Ольга': { voice: 'omazh' }, 'Тимур': { voice: 'ermil', role: 'good' }, 'Ксения': { voice: 'jane', role: 'neutral' } };
export const voiceFor = (name = '') => VOICES[name] || (/[бвгджзклмнпрстфхцчшщ]$/i.test(name) ? { voice: 'filipp' } : { voice: 'alena', role: 'good' });
