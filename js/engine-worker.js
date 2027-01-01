// محرك التلاوة يعمل في الخلفية حتى لا تتعلق الواجهة
import { createTilawa } from './vendor/tilawa.js';

let engine = null, ready = null, session = null, id = 0, heard, reached;
let queue = Promise.resolve(); // تُنفَّذ الرسائل بالترتيب، فلا يضيع صوت أثناء التجهيز

let threads = 1;

async function load() {
  const base = new URL('../tilawa/', self.location.href).href;
  threads = self.crossOriginIsolated ? Math.min(2, navigator.hardwareConcurrency || 1) : 1;
  engine = await createTilawa({
    assetBase: base,
    wasmPaths: base + 'runtime/',
    // نواتان فقط: الأنوية الضعيفة في الجوال تُبطئ التحقق
    threads,
    telemetry: false, // لا تُرسل أي بيانات استخدام
    onProgress: p => {
      if (p.stage === 'model' && !p.fromCache)
        postMessage({ type: 'progress', text: `جاري تنزيل ملفات التلاوة للمرة الأولى… ${Math.round(100 * p.loaded / p.total)}%` });
    }
  });
  postMessage({ type: 'ready', threads });
}

// تسخين بتلاوة قصيرة حتى يكون أول تحقق سريعاً
async function warmup() {
  const view = new DataView(await (await fetch(new URL('../tilawa/warmup.wav', self.location.href))).arrayBuffer());
  const pcm = Float32Array.from({ length: (view.byteLength - 44) >> 1 }, (_, i) => view.getInt16(44 + i * 2, true) / 32768);
  const warm = engine.startMemorization({ surah: 36, fromAyah: 2, toAyah: 2 });
  for (let i = 0; i < pcm.length && !id; i += 1600) await warm.pushAudio(pcm.slice(i, i + 1600), 16000);
  await warm.end();
  warm.dispose();
}

function track(events, ayah) {
  events.forEach(e => {
    const found = e.type === 'position' && e.observed[0];
    if (!found || found.span.start.ayah !== ayah || found.span.end.ayah !== ayah) return;
    reached = Math.max(reached, found.span.end.word);
    // نتجاهل التخمين الضعيف الذي قد ينتج عن ضجيج
    if (found.confidence <= 0.5 && !found.support?.matched) return;
    for (let w = found.span.start.word; w <= found.span.end.word; w++) heard.add(w);
  });
}

let ayah = 0;
const handlers = {
  async load() {
    if (ready) return ready;
    ready = load().then(() => warmup().catch(() => {}));
    ready.catch(e => { ready = null; });
    return ready;
  },
  async start(m) {
    await handlers.load();
    session?.dispose();
    ayah = m.ayah; heard = new Set(); reached = 0;
    session = engine.startMemorization({ surah: m.surah, fromAyah: ayah, toAyah: ayah });
  },
  async audio(m) {
    if (session && m.id === id) track(await session.pushAudio(m.pcm, m.rate), ayah);
  },
  async stop(m) {
    if (!session || m.id !== id) throw new Error('no session');
    track(await session.end(), ayah);
    const latest = new Map();
    session.mistakes().forEach(x => latest.set(x.id, x));
    const mistakes = [...latest.values()].filter(x => x.state === 'confirmed')
      .map(x => ({ errorClass: x.errorClass, expected: x.expected, observed: x.observed, location: { ayah: x.location.ayah, word: x.location.word } }));
    session.dispose();
    session = null;
    postMessage({ type: 'result', id: m.id, heard: [...heard], reached, mistakes });
  },
  async cancel() { session?.dispose(); session = null; }
};

onmessage = e => {
  const m = e.data;
  if (m.type === 'start') id = m.id;
  queue = queue.then(() => handlers[m.type](m))
    .catch(() => postMessage({ type: 'error', id: m.id }));
};
