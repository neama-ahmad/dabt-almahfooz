const DATA_URL = 'https://cdn.jsdelivr.net/npm/quran-json@3.1.2/dist/quran.json';
const $ = id => document.getElementById(id);
const ar = n => n.toLocaleString('ar-EG');
let surahs = [], shown = 0;
let startAyah = 1, starter = '';

// أنا أبدأ: أول آية مخفية لتقرأها. أنت تبدأ: أول آية ظاهرة ثم دورك.
function setHidden(card, hide) {
  card.classList.toggle('hide', hide);
  card.querySelector('.reveal-btn').textContent = hide ? 'إظهار الآية' : 'إخفاء الآية';
}
// التلاوة: ملف صوتي لكل آية باسم SSSAAA.mp3
const player = new Audio();
let playing = null;
const LISTEN = '<i class="fa-solid fa-volume-high"></i> استماع';
const pad = n => String(n).padStart(3, '0');

function stopAudio() {
  endReading();
  player.pause();
  if (playing) {
    playing.innerHTML = LISTEN;
    playing.classList.remove('playing');
  }
  playing = null;
}
function audioFailed() {
  stopAudio();
  $('status').textContent = 'تعذر تشغيل التلاوة هنا، تحقق من الاتصال بالإنترنت.';
}
function playAyah(btn) {
  if (playing === btn) return stopAudio();
  Voice.cancel();
  stopAudio();
  const ayah = Number(btn.closest('.verse').id.slice(1));
  playing = btn;
  btn.innerHTML = '<i class="fa-solid fa-stop"></i> إيقاف';
  btn.classList.add('playing');
  player.src = `https://everyayah.com/data/${$('reciterSelect').value}/${pad(shown)}${pad(ayah)}.mp3`;
  player.play().catch(err => { if (err.name !== 'AbortError') audioFailed(); });
}
player.onended = stopAudio;
player.onerror = () => { if (playing) audioFailed(); };

function showAudioButtons() {
  document.querySelectorAll('.audio-btn').forEach(b => { b.hidden = !$('reciterSelect').value; });
}
$('reciterSelect').onchange = () => { stopAudio(); showAudioButtons(); };

function applyTasmee() {
  updateReader();
  showAudioButtons();
  const method = $('methodSelect').value;
  const mode = method ? $('subSelect').value : '';
  const writeMode = method === 'write' || method === 'voice';
  $('subBox').hidden = !method;
  $('starter').hidden = mode !== 'alt';
  document.querySelectorAll('.verse').forEach(card => {
    const i = Number(card.id.slice(1)) - startAyah;
    const active = i >= 0 && (mode === 'all' || (mode === 'alt' && starter !== ''));
    const hide = active && (mode === 'all' || i % 2 === (starter === 'me' ? 0 : 1));
    closeEditor(card);
    card.querySelector('.pen-btn').innerHTML = method === 'voice'
      ? '<i class="fa-solid fa-microphone"></i> تلاوة' : '<i class="fa-solid fa-pen"></i> كتابة';
    // القلم يظهر في الآيات المخفية للتسميع فقط
    card.querySelector('.pen-btn').hidden = !(writeMode && hide);
    card.querySelector('.reveal-btn').hidden = !active;
    setHidden(card, hide);
  });
  document.querySelectorAll('[data-start]').forEach(b => {
    b.classList.toggle('on', b.dataset.start === starter);
    b.setAttribute('aria-pressed', b.dataset.start === starter);
  });
}
$('methodSelect').onchange = () => {
  $('subSelect').value = '';
  starter = '';
  if ($('methodSelect').value === 'write') loadSimple().catch(() => {});
  if ($('methodSelect').value === 'voice' && !Voice.isReady()) Voice.load()
    .catch(() => { $('status').textContent = 'تعذر تنزيل ملفات التلاوة، تحقق من الاتصال.'; });
  applyTasmee();
};
$('subSelect').onchange = () => { starter = ''; applyTasmee(); };

// ——— التسميع بالكتابة ———
const SIMPLE_URL = 'https://cdn.jsdelivr.net/npm/@muslims-community/quran@1.1.0/dist/quran.json';
let simpleData = null;

function loadSimple() {
  simpleData ||= (typeof SIMPLE !== 'undefined' ? Promise.resolve(SIMPLE) : fetch(SIMPLE_URL)
    .then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(d => d.surahs.map(s => s.ayat.map(a => a.text))))
    .catch(e => { simpleData = null; throw e; });
  return simpleData;
}

// كل آية تحتفظ بمحاولتها وملاحظاتها حتى تتغير طريقة التسميع أو السورة أو الجزء
function openEditor(card) {
  setHidden(card, true);
  closeEditor(card);
  card.querySelector('.write-area').hidden = false;
  card.querySelector('.pen-btn').hidden = true;
  if ($('methodSelect').value === 'voice') record(card);
  else card.querySelector('textarea').focus();
}
// الأعمدة تتحرك باستمرار، وترتفع أكثر كلما ارتفع صوت الطالب
function waveMeter(wave) {
  wave.style.transform = 'scaleY(.4)';
  return db => {
    const level = Math.min(1, Math.max(0, (db + 60) / 45));
    wave.style.transform = `scaleY(${.4 + .6 * level})`;
  };
}

// عبارة عدد الكلمات الناقصة
const missingText = n => n === 1 ? 'كلمة واحدة ناقصة' : n === 2 ? 'كلمتان ناقصتان'
  : n <= 10 ? `${ar(n)} كلمات ناقصة` : `${ar(n)} كلمة ناقصة`;

// أنواع أخطاء التجويد التي لا نحاسب عليها
// وصف دقيق لكل نوع خطأ
const ERRORS = {
  wrong_word: 'قرأت كلمة مختلفة', added_word: 'زدت كلمة بعدها',
  short_vowel: 'خطأ في التشكيل', long_vowel: 'خطأ في حرف المد', missing_shadda: 'خطأ في التشكيل: لم تُظهر الشدة',
  consonant_h_ha: 'التبس حرفا الحاء والهاء', consonant_ain_hamza: 'التبس حرفا العين والهمزة',
  consonant_sad_sin: 'التبس حرفا الصاد والسين', consonant_dad_dal: 'التبس حرفا الضاد والدال',
  consonant_ta_ta: 'التبس حرفا التاء والطاء', consonant_qaf_kaf: 'التبس حرفا القاف والكاف',
  consonant_dhal_zay: 'التبس حرفا الذال والزاي', consonant_tha_sin: 'التبس حرفا الثاء والسين',
  consonant_zha_dhal: 'التبس حرفا الظاء والذال', consonant_kha_ha: 'التبس حرفا الخاء والحاء',
  consonant_shin_sin: 'التبس حرفا الشين والسين', consonant_other: 'خطأ في نطق أحد الحروف'
};

// علامة صح خضراء ثم تظهر الآية الصحيحة مباشرة
function praise(card, out) {
  const p = document.createElement('p');
  p.className = 'good praise';
  p.innerHTML = '<i class="fa-solid fa-circle-check"></i> أحسنت';
  out.textContent = '';
  out.append(p);
  setHidden(card, false);
}

const TAJWEED = ['madd_natural', 'vowel_length', 'tafkheem', 'ghunna', 'qalqalah'];

// التسميع بالتلاوة: يسجل الطالب صوته ثم تُعرض نتيجة كل كلمة
async function record(card) {
  const box = card.querySelector('textarea'), heard = card.querySelector('.heard');
  const stop = card.querySelector('.stop-btn');
  box.hidden = true;
  card.querySelector('.check-btn').hidden = true;
  card.querySelector('.check-result').textContent = '';
  heard.hidden = false;
  stop.hidden = true;
  stopAudio();
  const wave = card.querySelector('.wave');
  heard.classList.remove('bad', 'checking');
  heard.textContent = '';
  heard.hidden = true;
  try {
    const started = await Voice.start(card, shown, Number(card.id.slice(1)),
      text => { heard.textContent = text; }, waveMeter(wave));
    if (!started) return;
    heard.hidden = true; // مباشرة إلى الذبذبات
    stop.hidden = false;
  } catch (e) {
    heard.hidden = false;
    heard.textContent = e.name === 'MicrophoneError' || e.name === 'NotAllowedError'
      ? 'اسمح للموقع باستخدام الميكروفون ثم اضغط إغلاق وأعد المحاولة.'
      : 'تعذر تشغيل التعرف على التلاوة. تحقق من الاتصال ثم اضغط إغلاق وأعد المحاولة.';
  }
}

async function checkVoice(card) {
  const heard = card.querySelector('.heard'), out = card.querySelector('.check-result');
  card.querySelector('.stop-btn').hidden = true;
  heard.hidden = false;
  heard.textContent = 'جاري التحقق…';
  heard.classList.add('checking');
  let result;
  try { result = await Voice.stop(); }
  catch (e) { heard.textContent = 'تعذر التحقق. اضغط إغلاق وأعد المحاولة.'; return; }
  heard.classList.remove('checking');
  if (!result || result.owner !== card || card.querySelector('.write-area').hidden) return;

  // نحاسب على الكلمات والحركات فقط، لا على أحكام التجويد
  const mistakes = result.mistakes.filter(m => !TAJWEED.includes(m.errorClass));
  const ayah = Number(card.id.slice(1));
  const words = surahs[shown - 1].verses[ayah - 1].text.split(/\s+/).filter(w => /[\u0621-\u064A\u0671]/.test(w));
  const reached = Math.max(result.reached || 0, ...result.heard);
  const notes = [];
  let missing = 0, correct = 0;
  words.forEach((word, i) => {
    const found = mistakes.filter(m => m.location.ayah === ayah && m.location.word === i + 1)
      .map(m => m.errorClass);
    // الحرف والحركة بالضبط إن أمكن تحديدهما
    const exact = mistakes.filter(m => m.location.ayah === ayah && m.location.word === i + 1 && m.errorClass !== 'added_word')
      .flatMap(m => Explain(m.expected, m.observed));
    // ناقصة فقط إذا أكد المحرك تجاوزها، أو توقف الطالب قبلها
    if (found.includes('omitted_word') || found.includes('skipped_passage') || (!found.length && i + 1 > reached)) {
      missing++;
      return;
    }
    if (!found.some(c => c !== 'added_word')) correct++;
    if (found.length) {
      const general = found.map(c => ERRORS[c] || 'خطأ في النطق');
      const detail = exact.length ? [...new Set(exact)] : [...new Set(general)];
      if (exact.length && found.includes('added_word')) detail.push(ERRORS.added_word);
      notes.push([word, detail.join('، '), found.includes('added_word')]);
    }
  });

  heard.hidden = true;
  out.textContent = '';
  const say = (text, type) => {
    const p = document.createElement('p');
    p.className = type;
    p.textContent = text;
    out.append(p);
  };
  const quiet = result.peak < -38 ? ' صوتك منخفض، قرّب الجوال من فمك.' : '';
  // لم تُطابق أي كلمة: رسالة واضحة دون تفاصيل
  if (!correct && !notes.some(n => n[2])) {
    say('تلاوتك غير صحيحة. اضغط «إغلاق» ثم أعد المحاولة.' + quiet, 'bad');
    return;
  }
  if (!notes.length && !missing) return praise(card, out);
  notes.forEach(([word, text]) => say(`(${word}): ${text}`, 'bad'));
  if (missing) say(missingText(missing), 'bad');
  say('اضغط «إغلاق» ثم أعد المحاولة.' + quiet, 'bad');
}
// يمسح المحاولة ويعيد المربع كما كان
function closeEditor(card) {
  Voice.cancel(card);
  card.querySelector('.heard').hidden = true;
  card.querySelector('.stop-btn').hidden = true;
  const area = card.querySelector('.write-area');
  area.hidden = true;
  const box = area.querySelector('textarea');
  box.value = '';
  box.hidden = false;
  area.querySelector('.check-btn').hidden = false;
  area.querySelector('.check-result').textContent = '';
}

async function checkAyah(card) {
  const out = card.querySelector('.check-result');
  const box = card.querySelector('textarea');
  const input = box.value.trim();
  const surah = shown, ayah = Number(card.id.slice(1));
  const voice = $('methodSelect').value === 'voice';
  if (!input) { out.textContent = voice ? 'سجّل تلاوتك أولاً.' : 'اكتب الآية أولاً.'; return; }
  let all;
  try { all = await loadSimple(); }
  catch (e) { out.textContent = 'تعذر تحميل نص التصحيح، تحقق من الاتصال.'; return; }

  // أُغلق المربع أو تغيّرت المحاولة أثناء التحميل
  if (card.querySelector('.write-area').hidden || box.value.trim() !== input) return;

  const uthmani = surahs[surah - 1].verses[ayah - 1].text;
  let simple = all[surah - 1][ayah - 1], typed = input;
  // البسملة في أول السورة ليست من الآية (عدا الفاتحة)
  if (ayah === 1 && surah !== 1 && surah !== 9) {
    const words = simple.split(' ');
    if (words.length > 4 && words[0].replace(/[^\u0621-\u064A]/g, '') === 'بسم') simple = words.slice(4).join(' ');
    const mine = typed.replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g, '').split(/\s+/);
    if (mine[0] === 'بسم') typed = mine.slice(4).join(' ');
  }
  const { errors, parts } = Checker(uthmani, simple, typed);
  out.textContent = '';
  // بعد التحقق تُعرض كتابة الطالب نفسها مؤشَّرة ولا تقبل التعديل
  box.hidden = true;
  card.querySelector('.heard').hidden = true;
  card.querySelector('.check-btn').hidden = true;
  const line = document.createElement('div');
  line.className = 'typed';
  const missing = parts.filter(p => p.type === 'missing').length;
  // لم يكتب أي كلمة من الآية
  if (!parts.some(p => p.type === 'ok')) {
    const wrong = document.createElement('p');
    wrong.className = 'bad';
    wrong.textContent = 'إجابتك خاطئة. اضغط «إغلاق» ثم أعد المحاولة.';
    out.append(wrong);
    return;
  }
  parts.filter(p => p.type !== 'missing').forEach(p => {
    const span = document.createElement('span');
    span.className = p.type;
    span.textContent = p.text;
    line.append(span, ' ');
  });
  const wrongCount = errors - missing;
  const report = [];
  if (wrongCount) report.push(`عدد الأخطاء: ${ar(wrongCount)}`);
  if (missing) report.push(missingText(missing));
  if (!errors) { box.hidden = true; return praise(card, out); }
  const title = document.createElement('p');
  title.className = errors ? 'bad' : 'good';
  title.textContent = errors ? report.join(' • ')
    : voice ? 'أحسنت، الكلمات مطابقة (دون فحص التشكيل والتجويد).' : 'أحسنت، كتابتك مطابقة (دون فحص التشكيل).';
  out.append(line, title);
}
$('starter').onclick = e => {
  const btn = e.target.closest('[data-start]');
  if (btn) { starter = btn.dataset.start; applyTasmee(); }
};

function setTheme(dark) {
  document.body.classList.toggle('dark', dark);
  $('themeText').textContent = dark ? 'الوضع النهاري' : 'الوضع الليلي';
  $('themeIcon').innerHTML = `<i class="fa-solid fa-${dark ? 'sun' : 'moon'}"></i>`;
}
try { setTheme(localStorage.getItem('theme') === 'dark'); } catch (e) {}
$('themeToggle').onclick = () => {
  const dark = !document.body.classList.contains('dark');
  setTheme(dark);
  try { localStorage.setItem('theme', dark ? 'dark' : 'light'); } catch (e) {}
};

function showSurah(number) {
  if (shown === number) return;
  const s = surahs[number - 1];
  const basmala = number !== 1 && number !== 9
    ? `<p class="txt basmala">${surahs[0].verses[0].text}</p>` : '';
  $('results').innerHTML = `<h2 class="surah-title">سورة ${s.name}</h2>${basmala}` +
    s.verses.map(v => `
      <div class="verse" id="a${v.id}" tabindex="0">
        <div class="write-area" hidden>
          <div class="input-box">
          <textarea rows="3" lang="ar" dir="rtl" spellcheck="false" autocomplete="off" autocorrect="off" aria-label="اكتب الآية ${v.id}" placeholder="اكتب الآية هنا"></textarea>
          <div class="heard" hidden aria-live="polite"></div>
          <div class="wave" aria-hidden="true">${'<i></i>'.repeat(28)}</div>
          <button class="copy-btn stop-btn verify-btn" hidden><i class="fa-solid fa-check"></i> تحقق</button>
          <button class="copy-btn check-btn verify-btn"><i class="fa-solid fa-check"></i> تحقق</button>
          </div>
          <div class="check-result" aria-live="polite"></div>
          <button class="copy-btn close-btn"><i class="fa-solid fa-xmark"></i> إغلاق</button>
        </div>
        <div class="txt">${v.text}</div>
        <div class="verse-footer">
          <span class="ref">${s.name} - آية ${ar(v.id)}</span>
          <button class="copy-btn pen-btn" hidden><i class="fa-solid fa-pen"></i> كتابة</button>
          <button class="copy-btn audio-btn" hidden>${LISTEN}</button>
          <button class="copy-btn reveal-btn" hidden></button>
        </div>
      </div>`).join('');
  shown = number;
}

async function goTo(surah, ayah) {
  stopAudio();
  showSurah(surah);
  document.querySelector('.verse.target')?.classList.remove('target');
  startAyah = ayah;
  applyTasmee();
  const el = $('a' + ayah);
  el.classList.add('target');
  $('status').textContent = `سورة ${surahs[surah - 1].name}، الآية ${ar(ayah)}`;
  await document.fonts.ready;
  el.scrollIntoView({ behavior: 'smooth', block: ayah === 1 ? 'end' : 'start' });
  if (ayah === 1) $('status').scrollIntoView({ behavior: 'smooth' });
}

$('surahSelect').onchange = e => {
  if (!e.target.value) return;
  goTo(Number(e.target.value), 1);
};

// كل جزء = حزبان، وكل حزب = أربعة أرباع (مجموعها 240 ربعاً)
// لمس أي مربع ينقل إليه التظليل الذهبي
function highlight(card) {
  document.querySelector('.verse.target')?.classList.remove('target');
  card.classList.add('target');
  $('status').textContent = `سورة ${surahs[shown - 1].name}، الآية ${ar(Number(card.id.slice(1)))}`;
}

$('results').onclick = e => {
  const card = e.target.closest('.verse');
  if (!card) return;
  highlight(card);
  const sound = e.target.closest('.audio-btn');
  if (sound) playAyah(sound);
  if (e.target.closest('.pen-btn')) openEditor(card);
  if (e.target.closest('.stop-btn')) checkVoice(card);
  if (e.target.closest('.check-btn')) checkAyah(card);
  if (e.target.closest('.close-btn')) {
    closeEditor(card);
    card.querySelector('.pen-btn').hidden = false;
    setHidden(card, true);
  }
  if (e.target.closest('.reveal-btn')) setHidden(card, !card.classList.contains('hide'));
};
$('results').onkeydown = e => {
  if (e.key === 'Enter' && e.target.matches('.verse')) highlight(e.target);
};

(async function init() {
  try {
    const res = await fetch(DATA_URL);
    if (!res.ok) throw new Error(res.status);
    surahs = await res.json();
    surahs.forEach(s => $('surahSelect').add(new Option(`${ar(s.id)}. ${s.name}`, s.id)));
    $('surahSelect').disabled = false;
    // الافتراضي عند الفتح: وضع القراءة وسورة الفاتحة (دون تحريك الصفحة)
    $('methodSelect').value = '';
    $('surahSelect').value = '1';
    showSurah(1);
    startAyah = 1;
    applyTasmee();
    $('a1').classList.add('target');
    $('status').textContent = `سورة ${surahs[0].name}`;
  } catch (e) {
    $('status').textContent = 'تعذر تحميل المصحف، تحقق من الاتصال ثم أعد تحميل الصفحة.';
  }
})();

// القائمة المصغرة الثابتة: تظهر بعد تجاوز صندوق الخيارات أثناء النزول
let isOpen = false;

function setPanel(open) {
  isOpen = open;
  $('panel').classList.toggle('floating', open);
  document.body.classList.toggle('menu-open', open);
  $('miniBar').setAttribute('aria-expanded', open);
}

function updateMini() {
  const past = $('panelSlot').getBoundingClientRect().bottom < 0;
  $('miniBar').hidden = !past;
  const s = surahs[shown - 1];
  $('miniText').textContent = s ? `سورة ${s.name}` : '';
  if (!past && isOpen) closePanel();
}

function closePanel() {
  setPanel(false);
  $('panelSlot').style.minHeight = '';
}

$('miniBar').onclick = () => {
  if (isOpen) return closePanel();
  // نحجز مكان الصندوق حتى لا تقفز الصفحة
  $('panelSlot').style.minHeight = $('panelSlot').offsetHeight + 'px';
  setPanel(true);
};

window.addEventListener('scroll', updateMini, { passive: true });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && isOpen) closePanel(); });
document.addEventListener('click', e => {
  if (isOpen && !e.target.closest('#panel, #miniBar')) closePanel();
});
// إغلاق القائمة بعد اكتمال الاختيار
$('panel').addEventListener('change', e => {
  const t = e.target;
  const done = t.id === 'surahSelect' || (t.id === 'subSelect' && t.value === 'all') || (t.id === 'methodSelect' && !t.value);
  if (done && isOpen) closePanel();
});
$('starter').addEventListener('click', e => {
  if (e.target.closest('[data-start]') && isOpen) closePanel();
});

// ——— تثبيت التطبيق ———
let installEvent = null;
const installed = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
// الزر يظهر فقط إن لم يكن التطبيق مثبّتاً:
// أندرويد لا يتيح التثبيت (beforeinstallprompt) إلا لغير المثبّت، فننتظره
$('installBtn').hidden = !isIOS || installed();

async function install() {
  if (!installEvent) return false;
  const event = installEvent;
  installEvent = null;
  await event.prompt();
  return true;
}

// رسالة قصيرة أسفل الشاشة (خطوات آيفون أو تعذر التثبيت)
let hideTimer = null;
function installStatus(text, state = '', hideAfter = 0) {
  const bar = $('installHelp');
  clearTimeout(hideTimer);
  bar.textContent = text;
  bar.hidden = false;
  if (hideAfter) hideTimer = setTimeout(() => { bar.hidden = true; }, hideAfter);
}

// آيفون لا يملك نافذة تثبيت، فنكتب الخطوات
function iosHelp() {
  installStatus('للتثبيت: اضغط زر المشاركة في المتصفح، ثم «إضافة إلى الشاشة الرئيسية»، ثم «إضافة».');
}

window.addEventListener('beforeinstallprompt', e => {
  e.preventDefault();
  installEvent = e;
  $('installBtn').hidden = installed();
});
window.addEventListener('appinstalled', () => {
  $('installBtn').hidden = true;
  $('installHelp').hidden = true;
});

$('installBtn').onclick = async () => {
  if (isIOS) return iosHelp();
  if (await install()) return;
  installStatus('التثبيت غير متاح الآن. قد يكون التطبيق مثبّتاً، أو افتح الرابط في Chrome.', '', 8000);
};

// ——— تجهيز التلاوة عند فتح التطبيق حتى لا ينتظر الطالب ———
window.addEventListener('load', () => {
  if (!window.Worker) return;
  if (!navigator.mediaDevices?.getUserMedia) return;
  const note = $('voiceStatus');
  // الرسالة تظهر فقط أثناء التنزيل الأول، وبعدها يتم التجهيز بصمت
  Voice.load(text => { note.textContent = text; note.hidden = !text; })
    .then(() => { note.hidden = true; })
    .catch(() => { note.hidden = true; });
});

// ——— الاستماع المتواصل للسورة (في وضع القراءة) ———
let reading = null, wakeLock = null;
const audioUrl = ayah => `https://everyayah.com/data/${$('reciterSelect').value}/${pad(shown)}${pad(ayah)}.mp3`;

function updateReader() {
  const readMode = !$('methodSelect').value;
  if (!readMode && reading) stopAudio();
  $('readBtn').hidden = !readMode || !shown || !!reading;
}

// تبقى الشاشة مضاءة أثناء المتابعة إن دعم الجهاز ذلك
async function keepAwake(on) {
  try {
    if (on && !wakeLock) wakeLock = await navigator.wakeLock?.request('screen');
    if (!on || !reading) { await wakeLock?.release(); wakeLock = null; }
  } catch (e) { wakeLock = null; }
}

function showState(playingNow) {
  $('readToggle').innerHTML = `<i class="fa-solid fa-${playingNow ? 'pause' : 'play'}"></i>`;
  $('readToggle').setAttribute('aria-label', playingNow ? 'إيقاف مؤقت' : 'متابعة');
  const times = Number($('repeatSelect').value);
  $('readInfo').textContent = `آية ${ar(reading.ayah)} من ${ar(surahs[shown - 1].verses.length)}` +
    (times > 1 ? `\nالمرة ${ar(Math.min(reading.turn, times))} من ${ar(times)}` : '');
  keepAwake(playingNow);
}

function readAyah(ayah) {
  reading = { ayah, turn: 1 };
  const card = $('a' + ayah);
  highlight(card);
  card.scrollIntoView({ behavior: 'smooth', block: 'center' });
  player.src = audioUrl(ayah);
  showState(true);
  resume();
}

function resume() {
  player.play().then(() => reading && showState(true))
    .catch(err => { if (err.name !== 'AbortError') audioFailed(); });
}

function endReading() {
  if (!reading) return;
  reading = null;
  player.pause();
  keepAwake(false);
  $('readerBar').hidden = true;
  document.body.classList.remove('reading');
  $('readBtn').hidden = !!$('methodSelect').value;
}

$('readBtn').onclick = () => {
  // يبدأ من الآية المظللة، فيختار الطالب موضع البداية بلمسها
  const start = Number(document.querySelector('.verse.target')?.id.slice(1)) || 1;
  stopAudio();
  $('readBtn').hidden = true;
  $('readerBar').hidden = false;
  document.body.classList.add('reading');
  readAyah(start);
};
$('readToggle').onclick = () => {
  if (!reading) return;
  if (player.paused) return resume();
  player.pause();
  showState(false);
};
$('readEnd').onclick = stopAudio;

// لمس آية أخرى أثناء التلاوة ينقلها إليها
$('results').addEventListener('click', e => {
  const card = e.target.closest('.verse');
  if (!reading || !card || e.target.closest('button, textarea')) return;
  const ayah = Number(card.id.slice(1));
  if (ayah !== reading.ayah) readAyah(ayah);
});

// عند انتهاء آية ننتقل إلى التالية حتى آخر السورة
player.onended = () => {
  if (!reading) return stopAudio();
  // نعيد الآية نفسها حتى يكتمل عدد التكرار
  if (reading.turn < Number($('repeatSelect').value)) {
    reading.turn++;
    player.currentTime = 0;
    return resume();
  }
  if (reading.ayah < surahs[shown - 1].verses.length) return readAyah(reading.ayah + 1);
  stopAudio();
  $('status').textContent = `تمت تلاوة سورة ${surahs[shown - 1].name}`;
};

for (let n = 1; n <= 10; n++) $('repeatSelect').add(new Option(n === 1 ? 'مرة' : `${ar(n)} مرات`, n));
$('repeatSelect').onchange = () => { if (reading) showState(!player.paused); };
