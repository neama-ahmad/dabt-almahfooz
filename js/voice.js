// التسميع بالتلاوة: الميكروفون هنا، والتعرف (Tilawa) في عامل بالخلفية
const Voice = (() => {
  let worker = null, loading = null, ready = false, current = null, listener = null, count = 0;
  let loaded, failed, threads = 0;

  function onMessage({ data }) {
    if (data.type === 'progress') return listener?.(data.text);
    if (data.type === 'ready') { ready = true; threads = data.threads; return loaded?.(); }
    if (data.type === 'result') current?.id === data.id && current.resolve?.(data);
    if (data.type === 'error') {
      if (!ready) { failed?.(new Error('load')); loading = null; }
      if (current && (data.id === current.id || !ready)) current.reject?.(new Error('engine'));
    }
  }

  function load(onProgress) {
    if (onProgress) listener = onProgress;
    if (!worker) {
      worker = new Worker('js/engine-worker.js', { type: 'module' });
      worker.onmessage = onMessage;
      worker.onerror = () => { failed?.(new Error('worker')); current?.reject?.(new Error('worker')); worker = loading = null; };
    }
    loading ||= new Promise((resolve, reject) => {
      loaded = resolve; failed = reject;
      worker.postMessage({ type: 'load' });
      navigator.storage?.persist?.();
    });
    return loading;
  }

  async function start(owner, surah, ayah, onStatus, onLevel) {
    cancel();
    const me = current = { id: ++count, owner, peak: -100 };
    load(onStatus).catch(() => {});
    // يُنشأ سياق الصوت من ضغطة الطالب مباشرة (مطلوب في آيفون)
    const context = me.context = new AudioContext();
    try {
      me.stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: true }
      });
      await context.audioWorklet.addModule('js/mic-worklet.js');
      await context.resume();
      if (current !== me) { close(me); return false; }
      worker.postMessage({ type: 'start', id: me.id, surah, ayah });
      const node = new AudioWorkletNode(context, 'mic');
      node.port.onmessage = ({ data: pcm }) => {
        if (current !== me) return;
        const rms = Math.sqrt(pcm.reduce((sum, v) => sum + v * v, 0) / pcm.length);
        const db = 20 * Math.log10(rms || 1e-5);
        me.peak = Math.max(me.peak, db);
        onLevel?.(db);
        worker.postMessage({ type: 'audio', id: me.id, pcm, rate: context.sampleRate }, [pcm.buffer]);
      };
      context.createMediaStreamSource(me.stream).connect(node);
      node.connect(context.destination); // العقدة لا تُخرج صوتاً
      me.recording = true;
      return true;
    } catch (e) {
      close(me);
      if (current === me) current = null;
      throw e;
    }
  }

  function close(me) {
    me.stream?.getTracks().forEach(t => t.stop());
    if (me.context && me.context.state !== 'closed') me.context.close();
  }

  async function stop() {
    const me = current;
    if (!me?.recording) return null;
    // مهلة قصيرة حتى لا يُقطع آخر الآية
    await new Promise(r => setTimeout(r, 200));
    if (current !== me) return null;
    close(me);
    const began = performance.now();
    const data = await new Promise((resolve, reject) => {
      me.resolve = resolve; me.reject = reject;
      worker.postMessage({ type: 'stop', id: me.id });
    });
    if (current !== me) return null;
    current = null;
    return { owner: me.owner, heard: new Set(data.heard), reached: data.reached, mistakes: data.mistakes, peak: me.peak,
      seconds: (performance.now() - began) / 1000, threads };
  }

  function cancel(owner) {
    if (!current || (owner && current.owner !== owner)) return;
    close(current);
    current.resolve?.({ heard: [], mistakes: [] });
    current = null;
    worker?.postMessage({ type: 'cancel' });
  }

  return { load, start, stop, cancel, isReady: () => ready };
})();
