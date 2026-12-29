/* Speech reader: Whisper base (OpenAI, MIT; ONNX copy Apache 2.0) with Transformers.js (Apache 2.0). Runs on the user's own device. */
import { AutoProcessor, AutoTokenizer, WhisperForConditionalGeneration, env } from './transformers.min.js';
const base = new URL('./', import.meta.url).href;
env.allowRemoteModels = false; env.allowLocalModels = true; env.localModelPath = base; env.backends.onnx.wasm.wasmPaths = base;
env.backends.onnx.wasm.numThreads = self.crossOriginIsolated ? (+new URL(self.location.href).searchParams.get('t') || Math.min(6, (navigator.hardwareConcurrency || 4) - 1)) : 1;
/* the decoder file is stored in parts of at most 20 MB, so it also fits hosts with a 25 MB limit; it is joined here while it loads */
const PARTS = 3, SIZE = 53693315, web = self.fetch.bind(self);
self.fetch = async (u, o) => {
  const s = String(u && u.url || u); if (!s.endsWith('decoder_model_merged_quantized.onnx')) return web(u, o);
  let k = 0, rd = null;
  const body = new ReadableStream({ async pull(c) { for (;;) { if (!rd) { if (k === PARTS) return c.close(); const r = await web(s.replace('.onnx', '.part' + k++ + '.bin')); if (!r.ok) throw new Error('The speech reader could not be loaded (' + r.status + ').'); rd = r.body.getReader(); } const x = await rd.read(); if (x.done) { rd = null; continue; } return c.enqueue(x.value); } } });
  return new Response(body, { headers: { 'Content-Length': String(SIZE), 'Content-Type': 'application/octet-stream' } });
};
let L; const seen = {};
const load = () => L || (L = (async () => {
  const progress_callback = p => { if (p.status === 'progress' && p.total) { seen[p.file] = [p.loaded, p.total]; const v = Object.values(seen); postMessage({ type: 'load', p: Math.min(.98, v.reduce((a, b) => a + b[0], 0) / Math.max(76e6, v.reduce((a, b) => a + b[1], 0))) }); } };
  const [pr, tk, md] = await Promise.all([AutoProcessor.from_pretrained('whisper-base'), AutoTokenizer.from_pretrained('whisper-base'), WhisperForConditionalGeneration.from_pretrained('whisper-base', { dtype: 'q8', device: 'wasm', progress_callback })]);
  postMessage({ type: 'load', p: 1 }); return { pr, tk, md };
})().catch(e => { L = null; throw e; }));
let q = Promise.resolve();
onmessage = e => { const m = e.data; q = q.then(async () => { try {
  const { pr, tk, md } = await load(), inp = await pr(m.pcm); let lang = m.lang;
  if (!lang) {                                                    // first piece: let the model name the language, English or Hindi only
    const { Tensor } = await import('./transformers.min.js'); const start = md.generation_config.decoder_start_token_id, map = md.generation_config.lang_to_id;
    const o = await md({ ...inp, decoder_input_ids: new Tensor('int64', [BigInt(start)], [1, 1]) }), d = o.logits.data; lang = d[map['<|hi|>']] > d[map['<|en|>']] || d[map['<|ur|>']] > d[map['<|en|>']] ? 'hi' : 'en';
  }
  const ids = await md.generate({ ...inp, language: lang, task: 'transcribe', return_timestamps: true, max_new_tokens: 220, no_repeat_ngram_size: 4 });
  const beg = tk.model.convert_tokens_to_ids(['<|notimestamps|>'])[0] + 1, a = Array.from(ids[0].data || ids.tolist()[0], Number), segs = []; let s = null, buf = [];
  for (const t of a) { if (t >= beg) { const v = (t - beg) * .02; if (s == null || !buf.length) s = v; else { segs.push({ a: s, b: v, text: tk.decode(buf, { skip_special_tokens: true }) }); buf = []; s = null; } } else if (t < beg - 1 && s != null) buf.push(t); }
  if (buf.length) segs.push({ a: s || 0, b: null, text: tk.decode(buf, { skip_special_tokens: true }) });
  postMessage({ id: m.id, ok: true, lang, segs });
} catch (x) { postMessage({ id: m.id, ok: false, error: String(x && x.message || x) }); } }); };
