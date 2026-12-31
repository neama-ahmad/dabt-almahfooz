// التعرف على التلاوة بمكتبة Tilawa (tilawa.dev): يعمل على جهاز الطالب
const Voice = (() => {
  let engine = null, loading = null, lib = null, current = null, listener = null;

  // ملفات التعرف مستضافة مع التطبيق (مجلد tilawa)، وتُنزَّل مرة واحدة ثم تُحفظ
  function load(onProgress) {
    if (onProgress) listener = onProgress;
    loading ||= import('./vendor/tilawa.js').then(async module => {
      lib = module;
      const base = new URL('tilawa/', document.baseURI).href;
      engine = await lib.createTilawa({
        assetBase: base,
        wasmPaths: base + 'runtime/',
        telemetry: false, // لا تُرسل أي بيانات استخدام
        onProgress: p => listener?.(p.stage === 'model' && !p.fromCache
          ? `جاري تنزيل ملفات التلاوة للمرة الأولى… ${Math.round(100 * p.loaded / p.total)}%`
          : 'جاري تجهيز التلاوة…')
      });
      await warmup().catch(() => {});
      navigator.storage?.persist?.();
      return lib;
    }).catch(e => { loading = null; throw e; });
    return loading;
  }

  // تسخين المحرك بتلاوة قصيرة (لا تُشغَّل للطالب) حتى يكون أول تحقق سريعاً
  async function warmup() {
    const data = await (await fetch('tilawa/warmup.wav')).arrayBuffer();
    const context = new OfflineAudioContext(1, 1, 16000);
    const pcm = (await context.decodeAudioData(data)).getChannelData(0);
    const session = engine.startMemorization({ surah: 36, fromAyah: 2, toAyah: 2 });
    for (let i = 0; i < pcm.length; i += 1600) {
      await session.pushAudio(pcm.slice(i, i + 1600), 16000);
      await new Promise(r => setTimeout(r)); // لا نجمّد الواجهة
    }
    await session.end();
    session.dispose();
  }

  async function start(owner, surah, ayah, onStatus, onLevel) {
    cancel();
    const me = current = { owner, heard: new Set(), reached: 0, peak: -100 };
    let prepared = null;
    try {
      // يُطلب الميكروفون من ضغطة الطالب نفسها متى كانت المكتبة محملة
      prepared = lib ? lib.prepareMicrophone() : null;
      if (!engine) await load(onStatus);
      if (current !== me) { prepared?.release(); return false; }
      prepared ||= lib.prepareMicrophone();
      me.session = engine.startMemorization({ surah, fromAyah: ayah, toAyah: ayah });
      me.mic = await engine.listen(me.session, {
        prepared,
        onLevel: db => { if (current === me) { me.peak = Math.max(me.peak, db); onLevel?.(db); } },
        onEvents: events => events.forEach(e => {
          const found = e.type === 'position' && e.observed[0];
          if (found && found.span.end.ayah === ayah) me.reached = Math.max(me.reached, found.span.end.word);
          // نتجاهل التخمين الضعيف الذي قد ينتج عن ضجيج دون تلاوة
          if (!found || (found.confidence <= 0.5 && !found.support?.matched)) return;
          const span = found.span;
          for (let w = span.start.word; w <= span.end.word; w++)
            if (span.start.ayah === ayah && span.end.ayah === ayah) me.heard.add(w);
        })
      });
      if (current !== me) { drop(me); return false; }
      return true;
    } catch (e) {
      prepared?.release();
      if (current === me) current = null;
      throw e;
    }
  }

  async function stop() {
    const me = current;
    if (!me?.mic) return null;
    // مهلة قصيرة حتى لا يُقطع آخر الآية عند الضغط على إيقاف
    await new Promise(r => setTimeout(r, 350));
    if (current !== me) return null;
    current = null;
    await me.mic.stop();
    const latest = new Map();
    me.session.mistakes().forEach(m => latest.set(m.id, m));
    const mistakes = [...latest.values()].filter(m => m.state === 'confirmed');
    me.session.dispose();
    return { owner: me.owner, heard: me.heard, reached: me.reached, peak: me.peak, mistakes };
  }

  function drop(s) {
    const end = s.mic ? s.mic.stop() : Promise.resolve();
    end.catch(() => {}).then(() => s.session?.dispose());
  }

  function cancel(owner) {
    if (!current || (owner && current.owner !== owner)) return;
    const s = current;
    current = null;
    drop(s);
  }

  return { load, start, stop, cancel, isReady: () => !!engine };
})();
