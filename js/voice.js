// التعرف على التلاوة بمكتبة Tilawa (tilawa.dev): يعمل على جهاز الطالب
const Voice = (() => {
  let engine = null, loading = null, current = null, listener = null;

  // أول مرة تُنزَّل ملفات التعرف (نحو 42 م.ب) ثم تُحفظ على الجهاز
  function load(onProgress) {
    listener = onProgress || listener;
    loading ||= import('./vendor/tilawa.js').then(async lib => {
      engine = await lib.createTilawa({
        onProgress: p => listener?.(p.stage === 'model'
          ? `جاري تنزيل ملفات التعرف… ${Math.round(100 * p.loaded / p.total)}%`
          : 'جاري تجهيز التعرف على التلاوة…')
      });
      return lib;
    }).catch(e => { loading = null; throw e; });
    return loading;
  }

  async function start(owner, surah, ayah, onStatus) {
    cancel();
    const me = current = { owner, heard: new Set() };
    let prepared = null;
    try {
      // يُطلب الميكروفون مباشرة من ضغطة الطالب إن كانت المكتبة جاهزة
      const ready = loading && engine ? await loading : await load(onStatus);
      if (current !== me) return false;
      prepared = ready.prepareMicrophone();
      me.session = engine.startMemorization({ surah, fromAyah: ayah, toAyah: ayah });
      me.mic = await engine.listen(me.session, {
        prepared,
        onEvents: events => events.forEach(e => {
          const span = e.type === 'position' && e.observed[0]?.span;
          if (!span) return;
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
    current = null;
    await me.mic.stop();
    const latest = new Map();
    me.session.mistakes().forEach(m => latest.set(m.id, m));
    const mistakes = [...latest.values()].filter(m => m.state === 'confirmed');
    me.session.dispose();
    return { owner: me.owner, heard: me.heard, mistakes };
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

  return { load, start, stop, cancel };
})();
