// غيّر رقم النسخة عند تحديث الملفات
const CACHE = 'dabt-v13';
const RUNTIME_CACHE = 'tilawa-runtime-1.30.0';
const RUNTIME = ['tilawa/runtime/ort-wasm-simd-threaded.wasm', 'tilawa/runtime/ort-wasm-simd-threaded.mjs'];
const FA = 'https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.7.2/';
const FILES = [
  './', 'index.html', 'manifest.webmanifest',
  'css/style.css', 'css/mobile-style.css', 'js/app.js', 'js/check.js', 'js/voice.js', 'js/explain.js', 'js/engine-worker.js', 'js/mic-worklet.js', 'js/vendor/tilawa.js', 'tilawa/warmup.wav',
  'https://cdn.jsdelivr.net/npm/@muslims-community/quran@1.1.0/dist/quran.json',
  'img/logo.jpg', 'icons/icon-192.png', 'icons/icon-512.png',
  'https://cdn.jsdelivr.net/npm/quran-json@3.1.2/dist/quran.json',
  FA + 'css/all.min.css', FA + 'webfonts/fa-solid-900.woff2', FA + 'webfonts/fa-brands-400.woff2'
];
// ملفات الخط اختيارية: لا يفشل التثبيت إن لم تكن موجودة
const FONTS = ['fonts/JF_Flat.ttf', 'fonts/hafs.woff2'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(async c => {
    await c.addAll(FILES);
    await Promise.allSettled(FONTS.map(f => c.add(f)));
    // ملفات تشغيل التلاوة تبقى محفوظة عبر تحديثات التطبيق
    const runtime = await caches.open(RUNTIME_CACHE);
    await Promise.allSettled(RUNTIME.map(async f => (await runtime.match(f)) || runtime.add(f)));
    await self.skipWaiting();
  }));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('dabt-') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

async function save(request, response) {
  if (response.ok || response.type === 'opaque') {
    const cache = await caches.open(CACHE);
    await cache.put(request, response.clone());
  }
  return response;
}

// ترويسات تسمح بتشغيل محرك التلاوة على أكثر من نواة
function isolate(response) {
  if (!response || !response.status) return response;
  const headers = new Headers(response.headers);
  headers.set('Cross-Origin-Opener-Policy', 'same-origin');
  headers.set('Cross-Origin-Embedder-Policy', 'credentialless');
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

self.addEventListener('fetch', e => {
  const { request } = e;
  const url = new URL(request.url);
  // التلاوات لا تُخزَّن، وتحتاج إلى اتصال
  if (request.method !== 'GET' || url.hostname === 'everyayah.com') return;
  // ملفات النموذج تحفظها المكتبة بنفسها، فلا نكررها ولا نعيد تنزيلها
  if (/\/tilawa\/(models|reference)\//.test(url.pathname)) return;
  if (url.pathname.includes('/tilawa/runtime/')) {
    e.respondWith(caches.match(request).then(hit => hit || fetch(request).then(async r => {
      if (r.ok) await (await caches.open(RUNTIME_CACHE)).put(request, r.clone());
      return r;
    })).then(isolate));
    return;
  }
  if (url.origin === location.origin) {
    // ملفات التطبيق: الشبكة أولاً لتصل التحديثات، ثم المخزن
    e.respondWith(fetch(request).then(r => save(request, r))
      .catch(() => caches.match(request, { ignoreSearch: true })).then(isolate));
  } else {
    // المكتبات والخطوط: المخزن أولاً
    e.respondWith(caches.match(request).then(hit => hit || fetch(request).then(r => save(request, r))));
  }
});
