// تصحيح الكتابة: يقبل الرسم العثماني والإملائي. التشكيل لا يُفحص.
// النص الإملائي من مشروع تنزيل https://tanzil.net (CC BY 3.0)
const Checker = (() => {
  const MARKS = /[\u0610-\u061A\u064B-\u065F\u06D6-\u06ED\u08D3-\u08FF\u0640\u200C-\u200F]/g;
  const plain = w => w.replace(MARKS, '').replace(/[ٱأإآ]/g, 'ا').replace(/ى/g, 'ي');
  // الألف الخنجرية تُقبل مثبتة أو محذوفة
  const forms = w => [...new Set([plain(w.replace(/\u0670/g, '')), plain(w.replace(/\u0670/g, 'ا'))])];
  const split = t => t.split(/\s+/).filter(w => plain(w.replace(/\u0670/g, '')).replace(/[^\u0621-\u064A]/g, ''));
  const clean = w => plain(w.replace(/\u0670/g, '')).replace(/[^\u0621-\u064A]/g, '');

  function tokens(uthmani, simple) {
    const u = split(uthmani), s = [];
    let prefix = '';
    split(simple).forEach(w => {
      if (['يا', 'ويا', 'فيا', 'ها'].includes(clean(w))) prefix += w;
      else { s.push(prefix + w); prefix = ''; }
    });
    const simpleOnly = s.map(forms);
    if (u.length === s.length) return [s.map((w, i) => [...new Set([...forms(w), ...forms(u[i])])])];
    return [simpleOnly, u.map(forms)];
  }

  function align(exp, typed) {
    const n = exp.length, m = typed.length;
    const cost = Array.from({ length: n + 1 }, () => Array(m + 1).fill(Infinity));
    const from = Array.from({ length: n + 1 }, () => Array(m + 1));
    cost[0][0] = 0;
    const step = (i, j, a, b, c, type) => {
      if (i + a > n || j + b > m || cost[i][j] + c >= cost[i + a][j + b]) return;
      cost[i + a][j + b] = cost[i][j] + c;
      from[i + a][j + b] = { i, j, a, b, type };
    };
    const join = (i, a) => a === 1 ? exp[i] : exp[i].flatMap(x => exp[i + 1].map(y => x + y));
    for (let i = 0; i <= n; i++) {
      for (let j = 0; j <= m; j++) {
        for (const [a, b] of [[1, 1], [1, 2], [2, 1]]) {
          if (i + a <= n && j + b <= m && join(i, a).includes(typed.slice(j, j + b).map(clean).join('')))
            step(i, j, a, b, 0, 'ok');
        }
        step(i, j, 1, 1, 1, 'wrong');
        step(i, j, 1, 0, 1, 'missing');
        step(i, j, 0, 1, 1, 'extra');
      }
    }
    const parts = [];
    for (let i = n, j = m; i || j;) {
      const f = from[i][j];
      parts.unshift({ type: f.type, text: typed.slice(f.j, f.j + f.b).join(' ') });
      i = f.i; j = f.j;
    }
    return { errors: cost[n][m], parts };
  }

  return (uthmani, simple, input) => tokens(uthmani, simple)
    .map(exp => align(exp, split(input)))
    .sort((a, b) => a.errors - b.errors)[0];
})();
