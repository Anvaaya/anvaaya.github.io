/* Voice engine: Kokoro-82M (Apache 2.0) with ONNX Runtime Web (MIT) and eSpeak NG for pronunciation (GPL-3.0, unmodified, separate file).
   Runs on the user's own device: the typed text is not sent anywhere. */
import * as ort from '../ort/ort.wasm.min.mjs';
import ESpeakNG from './espeak-ng.js';
const base = new URL('./', import.meta.url).href;
ort.env.wasm.wasmPaths = new URL('../ort/', import.meta.url).href;
ort.env.wasm.numThreads = self.crossOriginIsolated ? (+new URL(self.location.href).searchParams.get('t') || Math.min(6, (navigator.hardwareConcurrency || 4) - 1)) : 1;
let sess, vocab, esMod, parts = 0, voices = {}, loading;
async function get(u, onp) {
  const r = await fetch(u); if (!r.ok) throw new Error('Could not load ' + u.split('/').pop() + ' (' + r.status + ')');
  if (!onp) return new Uint8Array(await r.arrayBuffer());
  const rd = r.body.getReader(), out = []; let n = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; out.push(value); n += value.length; onp(value.length); }
  const a = new Uint8Array(n); let o = 0; for (const c of out) { a.set(c, o); o += c.length; } return a;
}
async function cached(u, onp) {
  let c = null; try { c = await caches.open('anv-reel-voice-v1'); const h = await c.match(u); if (h) { const b = new Uint8Array(await h.arrayBuffer()); onp && onp(b.length); return b; } } catch (e) { c = null; }
  const b = await get(u, onp); if (c) try { await c.put(u, new Response(b)); } catch (e) {} return b;
}
function load() {
  return loading || (loading = (async () => {
    const total = 92361116; let got = 0;
    const onp = n => { got += n; postMessage({ type: 'load', p: Math.min(.95, got / total) }); };
    vocab = JSON.parse(new TextDecoder().decode(await get(base + 'vocab.json')));
    esMod = await WebAssembly.compile(await cached(base + 'espeak-ng.wasm'));
    const ps = []; for (let i = 0; i < 4; i++) ps.push(await cached(base + 'kokoro-q8.part' + i + '.bin', onp));
    const m = new Uint8Array(ps.reduce((a, b) => a + b.length, 0)); let o = 0; for (const p of ps) { m.set(p, o); o += p.length; }
    sess = await ort.InferenceSession.create(m, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
    postMessage({ type: 'load', p: 1 });
  })().catch(e => { loading = null; throw e; }));
}
async function espeak(text, lang) {
  const m = await ESpeakNG({ arguments: ['--phonout', 'o', '-q', '--ipa=3', '-v', lang, text], print() {}, printErr() {},
    instantiateWasm(imp, cb) { WebAssembly.instantiate(esMod, imp).then(i => cb(i, esMod)); return {}; } });
  return m.FS.readFile('o', { encoding: 'utf8' }).replace(/\([a-z-]+\)/g, '').replace(/\s*\n\s*/g, ' ').trim();   // (en) (hi) switches are removed
}
/* keep punctuation: speak the words between the marks, then put the marks back (they give the pauses) */
async function phon(text, lang) {
  const bits = text.replace(/[।॥]/g, '.').replace(/[“”"()]/g, '').split(/([,.!?;:—…]+(?=\s|$))/); let out = '';
  for (const b of bits) { if (!b.trim()) continue; if (/^[,.!?;:—…]+$/.test(b)) { out += b[0] + ' '; continue; } out += (out && !/ $/.test(out) ? ' ' : '') + await espeak(b.trim(), lang); }
  return [...out.replace(/ ([,.!?;:])/g, '$1')].filter(c => c in vocab).join('').trim();
}
async function say({ text, voice, lang, speed, ipa }) {
  await load();
  let ph = await phon(text, lang); for (const [a, b] of ipa || []) ph = ph.split(a).join(b);
  if (!ph) throw new Error('There is nothing to speak in this line.');
  if (!voices[voice]) { const b = await cached(base + 'voices/' + voice + '.bin'); voices[voice] = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); }
  const chunks = []; let s = ph;                                  // model limit is about 500 sounds: split at a full stop, comma or space
  while (s.length > 420) { let k = Math.max(s.lastIndexOf('. ', 420), s.lastIndexOf('? ', 420)); if (k < 120) k = s.lastIndexOf(', ', 420); if (k < 120) k = s.lastIndexOf(' ', 420); chunks.push(s.slice(0, k + 1)); s = s.slice(k + 1).trim(); }
  chunks.push(s); const pcm = []; let n = 0;
  for (const c of chunks) {
    const t = [...c].map(x => vocab[x]), st = voices[voice].slice(256 * Math.min(t.length - 1, 509), 256 * Math.min(t.length - 1, 509) + 256);
    const r = await sess.run({ input_ids: new ort.Tensor('int64', BigInt64Array.from([0, ...t, 0].map(BigInt)), [1, t.length + 2]), style: new ort.Tensor('float32', st, [1, 256]), speed: new ort.Tensor('float32', [speed || 1], [1]) });
    const w = Object.values(r)[0].data; pcm.push(w); n += w.length;
  }
  const out = new Float32Array(n); let o = 0; for (const p of pcm) { out.set(p, o); o += p.length; }
  return { pcm: out, rate: 24000, ph };
}
let q = Promise.resolve();
onmessage = e => { const m = e.data; q = q.then(async () => {
  try { if (m.type === 'load') { await load(); postMessage({ id: m.id, ok: true }); } else { const r = await say(m); postMessage({ id: m.id, ok: true, ...r }, [r.pcm.buffer]); } }
  catch (x) { postMessage({ id: m.id, ok: false, error: String(x && x.message || x) }); } }); };
