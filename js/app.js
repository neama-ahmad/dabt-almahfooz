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
  if ($('methodSelect').value === 'voice') Voice.load(text => { $('status').textContent = text; })
    .then(() => { $('status').textContent = 'التعرف على التلاوة جاهز.'; })
    .catch(() => { $('status').textContent = 'تعذر تنزيل ملفات التعرف، تحقق من الاتصال.'; });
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
// ذبذبات تتحرك بحسب مستوى صوت الطالب (بالديسيبل)
function waveMeter(wave) {
  const bars = [...wave.children];
  const levels = bars.map(() => 0);
  bars.forEach(b => { b.style.transform = 'scaleY(.08)'; });
  return db => {
    levels.push(Math.min(1, Math.max(0, (db + 60) / 45)));
    levels.shift();
    bars.forEach((b, i) => { b.style.transform = `scaleY(${Math.max(.08, levels[i])})`; });
  };
}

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
  heard.textContent = 'جاري التجهيز…';
  try {
    const started = await Voice.start(card, shown, Number(card.id.slice(1)),
      text => { heard.textContent = text; }, waveMeter(card.querySelector('.wave')));
    if (!started) return;
    heard.textContent = 'ابدأ التلاوة الآن…';
    stop.hidden = false;
  } catch (e) {
    heard.textContent = e.name === 'MicrophoneError' || e.name === 'NotAllowedError'
      ? 'اسمح للموقع باستخدام الميكروفون ثم اضغط إغلاق وأعد المحاولة.'
      : 'تعذر تشغيل التعرف على التلاوة. تحقق من الاتصال ثم اضغط إغلاق وأعد المحاولة.';
  }
}

async function checkVoice(card) {
  const heard = card.querySelector('.heard'), out = card.querySelector('.check-result');
  card.querySelector('.stop-btn').hidden = true;
  heard.textContent = 'جاري التحقق…';
  let result;
  try { result = await Voice.stop(); }
  catch (e) { heard.textContent = 'تعذر التحقق. اضغط إغلاق وأعد المحاولة.'; return; }
  if (!result || result.owner !== card || card.querySelector('.write-area').hidden) return;

  const { mistakes } = result;
  if (!result.heard.size && !mistakes.length) {
    heard.textContent = 'لم أتعرف على تلاوتك. اضغط إغلاق وأعد المحاولة.';
    return;
  }
  const ayah = Number(card.id.slice(1));
  const words = surahs[shown - 1].verses[ayah - 1].text.split(/\s+/).filter(w => /[\u0621-\u064A\u0671]/.test(w));
  const line = document.createElement('div');
  line.className = 'typed';
  let unheard = 0;
  words.forEach((word, i) => {
    const found = mistakes.filter(m => m.location.ayah === ayah && m.location.word === i + 1);
    const span = document.createElement('span');
    span.textContent = word;
    if (found.some(m => m.errorClass === 'wrong_word')) span.className = 'wrong';
    else if (found.some(m => m.errorClass !== 'added_word')) span.className = 'missing';
    else if (!result.heard.has(i + 1)) { span.textContent = '…'; unheard++; }
    line.append(span, ' ');
    if (found.some(m => m.errorClass === 'added_word')) {
      const extra = document.createElement('span');
      extra.className = 'missing';
      extra.textContent = '[زيادة] ';
      line.append(extra);
    }
  });
  const title = document.createElement('p');
  title.className = mistakes.length || unheard ? 'bad' : 'good';
  title.textContent = mistakes.length ? `مواضع تحتاج مراجعة: ${ar(mistakes.length)}`
    : unheard ? 'لم أسمع الآية كاملة.' : 'أحسنت، لم يُرصد خطأ في الكلمات.';
  heard.hidden = true;
  out.textContent = '';
  out.append(line, title);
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
  parts.forEach(p => {
    const span = document.createElement('span');
    span.className = p.type;
    span.textContent = p.type === 'missing' ? '[كلمة ناقصة]' : p.text;
    line.append(span, ' ');
  });
  const title = document.createElement('p');
  title.className = errors ? 'bad' : 'good';
  title.textContent = errors ? `عدد الأخطاء: ${ar(errors)}` : voice ? 'أحسنت، الكلمات مطابقة (دون فحص التشكيل والتجويد).' : 'أحسنت، كتابتك مطابقة (دون فحص التشكيل).';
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
          <button class="copy-btn stop-btn verify-btn" hidden><i class="fa-solid fa-stop"></i> إيقاف وتحقق</button>
          <button class="copy-btn check-btn verify-btn"><i class="fa-solid fa-check"></i> تحقق</button>
          </div>
          <div class="check-result" aria-live="polite"></div>
          <button class="copy-btn close-btn"><i class="fa-solid fa-xmark"></i> إغلاق</button>
        </div>
        <div class="txt">${v.text}</div>
        <div class="verse-footer">
          <span class="ref">${s.name} - آية ${ar(v.id)}</span>
          <button class="copy-btn audio-btn" hidden>${LISTEN}</button>
          <button class="copy-btn pen-btn" hidden><i class="fa-solid fa-pen"></i> كتابة</button>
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
$('installBtn').hidden = installed();

window.addEventListener('beforeinstallprompt', e => {
  e.preventDefault();
  installEvent = e;
});
window.addEventListener('appinstalled', () => {
  $('installBtn').hidden = true;
  $('installHelp').hidden = true;
});

$('installBtn').onclick = async () => {
  if (installEvent) {
    const event = installEvent;
    installEvent = null;
    await event.prompt();
    return;
  }
  // متصفحات لا توفر نافذة التثبيت (مثل Safari): نعرض الخطوات
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  $('installHelp').textContent = ios
    ? 'اضغط زر المشاركة في المتصفح، ثم اختر «إضافة إلى الشاشة الرئيسية».'
    : 'افتح قائمة المتصفح، ثم اختر «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».';
  $('installHelp').hidden = !$('installHelp').hidden;
};
