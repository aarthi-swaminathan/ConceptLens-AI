(function () {
  'use strict';
  const C = self.Compare, $ = id => document.getElementById(id);
  const KEY = 'conceptlens-compare-settings';
  let last = null, busy = false;

  const store = {
    get: () => new Promise(r => { try { chrome.storage.local.get(KEY, o => r((o && o[KEY]) || {})); } catch (e) { r({}); } }),
    set: v => new Promise(r => { try { chrome.storage.local.set({ [KEY]: v }, () => r()); } catch (e) { r(); } })
  };
  const cfg = () => ({ ollamaBase: $('oBase').value.trim() || C.DEFAULTS.ollamaBase, ollamaModel: $('oModel').value,
    geminiKey: $('gKey').value.trim(), geminiModel: $('gModel').value || C.DEFAULTS.geminiModel,
    priceIn: parseFloat($('pIn').value) || 0, priceOut: parseFloat($('pOut').value) || 0 });
  const save = () => store.set(cfg());
  function fill(sel, names, keep) {
    sel.replaceChildren();
    names.forEach(n => { const o = document.createElement('option'); o.value = o.textContent = n; sel.append(o); });
    if (keep && names.includes(keep)) sel.value = keep;
  }
  const say = (id, t) => { $(id).textContent = t; };

  async function init() {
    const s = await store.get();
    if (s.ollamaBase) $('oBase').value = s.ollamaBase;
    if (s.geminiKey) $('gKey').value = s.geminiKey;
    if (s.priceIn !== undefined) $('pIn').value = s.priceIn;
    if (s.priceOut !== undefined) $('pOut').value = s.priceOut;
    if (s.ollamaModel) fill($('oModel'), [s.ollamaModel], s.ollamaModel);
    if (s.geminiModel) fill($('gModel'), [s.geminiModel], s.geminiModel);
    ['oBase', 'oModel', 'gKey', 'gModel', 'pIn', 'pOut'].forEach(i => $(i).addEventListener('change', save));
  }

  $('detect').onclick = async () => {
    const c = cfg(); say('cfgStatus', 'Looking for models…');
    const msgs = [];
    const [o, g] = await Promise.allSettled([C.listModels('ollama', c), C.listModels('gemini', c)]);
    if (o.status === 'fulfilled') {
      const pref = o.value.find(n => n === c.ollamaModel) || o.value.find(n => /[:-]1b\b/.test(n)) || o.value[0]; // smallest model first: fastest on a laptop
      fill($('oModel'), o.value, pref); msgs.push('Ollama: ' + o.value.length + ' model(s) found.');
    } else msgs.push('Ollama: ' + o.reason.message);
    if (g.status === 'fulfilled' && g.value.length) {
      const pref = C.pickGemini(g.value, c.geminiModel);
      fill($('gModel'), g.value, pref); msgs.push('Gemini: ' + g.value.length + ' model(s) found.');
    } else msgs.push('Gemini: ' + (g.status === 'rejected' ? g.reason.message : 'no usable models for this key.'));
    say('cfgStatus', msgs.join(' ')); save();
  };

  async function ensurePage() {
    if (window.lastPage) { // reuse the page already read by "Generate concept map" if the tab is still the same
      const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
      if (tab && tab.url === window.lastPage.url) return window.lastPage;
    }
    await $('analyze').onclick();            // reads the page and builds the baseline map
    if (!window.lastPage) throw new Error($('status').textContent || 'Could not read the page.');
    return window.lastPage;
  }

  $('compare').onclick = async () => {
    if (busy) return; busy = true; $('compare').disabled = true;
    try {
      const c = cfg(); await save();
      say('cmpStatus', 'Reading the page…');
      const page = await ensurePage();
      const text = C.pageText(page.blocks);
      if (text.length < 80) throw new Error('This page has too little text to compare the models.');
      const prompt = C.buildPrompt(text);
      say('cmpStatus', 'Asking Ollama and Gemini at the same time (the first Ollama run loads the model and can take a few minutes)…');
      $('live').hidden = false; $('liveO').textContent = ''; $('liveG').textContent = '';
      const hooks = liveHooks();
      say('cmpStatus', 'Both models are answering now. Watch the live boxes below. The first Ollama run loads the model and can take a few minutes.');
      const [o, g] = await Promise.all([C.runModel('ollama', c, prompt, hooks), C.runModel('gemini', c, prompt, hooks)]);
      if (g.model && g.model !== c.geminiModel && g.ok) { fill($('gModel'), [g.model], g.model); save(); }
      last = C.evaluateAll(page, window.lastLocal, o, g);
      render(last);
      say('cmpStatus', (o.ok ? 'Ollama done' + (o.retried ? ' (after one retry).' : '.') : 'Ollama failed.') + ' ' + (g.ok ? 'Gemini done' + (g.retried ? ' (after one retry).' : '.') : 'Gemini failed.'));
    } catch (e) { say('cmpStatus', e.message); }
    busy = false; $('compare').disabled = false;
  };

  function liveHooks(extra) {
    return Object.assign({
      onText: (kind, t, n) => { const e = $(kind === 'ollama' ? 'liveO' : 'liveG'); e.textContent = (kind === 'ollama' ? 'Ollama' : 'Gemini') + (n > 1 ? ' (retry)' : '') + ': ' + t; e.scrollTop = e.scrollHeight; },
      onWait: (kind, msg) => { const e = $(kind === 'ollama' ? 'liveO' : 'liveG'); e.textContent = msg; },
      onAttempt: (kind, n) => { if (n > 1) { const e = $(kind === 'ollama' ? 'liveO' : 'liveG'); e.textContent = (kind === 'ollama' ? 'Ollama' : 'Gemini') + ': reply was invalid, retrying once with the error message…'; } }
    }, extra || {});
  }

  function cell(tr, text, cls) { const td = document.createElement('td'); td.textContent = text; if (cls) td.className = cls; tr.append(td); }
  function render(r) {
    const t = $('cmpTable'); t.replaceChildren();
    const head = document.createElement('tr');
    ['Measure', 'Keyword baseline', 'Ollama ' + r.results.ollama.model, 'Gemini ' + r.results.gemini.model].forEach(x => { const th = document.createElement('th'); th.textContent = x; head.append(th); });
    t.append(head);
    const R = r.results, list = [R.local, R.ollama, R.gemini];
    const row = (name, get, better) => {
      const tr = document.createElement('tr'); cell(tr, name);
      const vals = list.map(x => x.ok ? get(x) : null);
      const nums = vals.slice(1).filter(v => typeof v === 'number');
      const best = nums.length > 1 && better ? (better === 'high' ? Math.max(...nums) : Math.min(...nums)) : null;
      vals.forEach((v, i) => {
        if (!list[i].ok) return cell(tr, 'failed', 'bad');
        cell(tr, v === null ? 'n/a' : (typeof v === 'number' ? String(v) : v) + (list[i].suffix || ''), i > 0 && best !== null && v === best && new Set(nums).size > 1 ? 'best' : '');
      });
      t.append(tr);
    };
    const pct = k => x => x.metrics[k] === null ? null : x.metrics[k];
    row('Time (seconds)', x => x.kind === 'local' ? '<0.1' : +(x.ms / 1000).toFixed(1), 'low');
    row('Concepts', x => x.metrics.count);
    row('Concepts found on page (%)', pct('groundedPct'), 'high');
    row('Quotes copied exactly (%)', pct('quotePct'), 'high');
    row('Links between concepts', x => x.metrics.links, 'high');
    row('Reliability score (0-100)', x => x.metrics.reliability, 'high');
    const errs = [R.ollama, R.gemini].filter(x => !x.ok).map(x => (x.kind === 'ollama' ? 'Ollama: ' : 'Gemini: ') + x.error);
    $('verdict').textContent = r.verdict + (errs.length ? '\n' + errs.join('\n') : '');
    $('verdict').style.whiteSpace = 'pre-wrap';
    if (r.agreement) {
      const a = r.agreement, f = l => l.map(x => x.label || x.a.label).join(', ') || 'none';
      $('agree').textContent = 'Agreement: ' + a.shared.length + ' shared concepts (' + Math.round(100 * a.jaccard) + '% overlap).\nShared: ' + f(a.shared) + '\nOnly Ollama: ' + f(a.onlyA) + '\nOnly Gemini: ' + f(a.onlyB);
      $('agree').style.whiteSpace = 'pre-wrap';
    } else $('agree').textContent = 'Agreement needs both models to succeed.';
    $('showO').disabled = !r.maps.ollama; $('showG').disabled = !r.maps.gemini;
    $('cmpOut').hidden = false;
  }

  function show(m, label) {
    map = m; positions = {}; selected = null; limit = 24; zoom = 1; pan = [0, 0];
    $('expand').textContent = 'Fewer concepts'; draw();
    $('label').textContent = 'Explore a concept'; $('detail').textContent = 'Select a node to read the sentence the model quoted.';
    $('highlight').disabled = true; $('export').disabled = $('image').disabled = false;
    $('status').textContent = label;
  }
  $('showO').onclick = () => last && last.maps.ollama && show(last.maps.ollama, 'Showing the Ollama map. Red nodes quote a sentence that is not on the page.');
  $('showG').onclick = () => last && last.maps.gemini && show(last.maps.gemini, 'Showing the Gemini map. Red nodes quote a sentence that is not on the page.');
  $('showL').onclick = () => window.lastLocal && show(window.lastLocal, 'Showing the keyword baseline map.');
  const save2 = (d, t, n) => { const u = URL.createObjectURL(new Blob([d], { type: t })); const a = document.createElement('a'); a.href = u; a.download = n; a.click(); setTimeout(() => URL.revokeObjectURL(u), 1000); };
  $('exportCmp').onclick = () => last && save2(C.toMarkdown(last), 'text/markdown', 'model-comparison.md');
  $('exportCmpJson').onclick = () => { if (!last) return; const c = JSON.parse(JSON.stringify(last)); ['ollama', 'gemini'].forEach(k => delete c.results[k].raw); save2(JSON.stringify(c, null, 2), 'application/json', 'model-comparison.json'); };

  // ---------- benchmark ----------
  let bench = null, stop = false;
  const f1 = x => x === null || x === undefined ? 'n/a' : x.toFixed(1);
  const money = (x, kind) => x === 0 ? (kind === 'ollama' ? '$0 (local)' : '$0') : (x < 0.0001 ? '<$0.0001' : '$' + x.toFixed(4));
  function renderBench(b, cfgNow) {
    const S = b.summary, O = S.ollama, G = S.gemini, t = $('benchTable'); t.replaceChildren();
    const head = document.createElement('tr');
    ['Measure', 'Ollama ' + O.model, 'Gemini ' + G.model].forEach(x => { const th = document.createElement('th'); th.textContent = x; head.append(th); }); t.append(head);
    const row = (n, a, g, hi) => { const tr = document.createElement('tr'); cell(tr, n); cell(tr, String(a), hi === 'o' ? 'best' : ''); cell(tr, String(g), hi === 'g' ? 'best' : ''); t.append(tr); };
    const better = (a, g, dir) => a === null || g === null || a === g ? '' : ((dir === 'high' ? a > g : a < g) ? 'o' : 'g');
    row('Tasks run', O.runs, G.runs);
    row('Success rate', O.success + '%', G.success + '%', better(O.success, G.success, 'high'));
    row('Valid JSON, first try', O.validFirst + '%', G.validFirst + '%', better(O.validFirst, G.validFirst, 'high'));
    row('Valid JSON after retry', O.validFinal + '%', G.validFinal + '%', better(O.validFinal, G.validFinal, 'high'));
    row('Replies needing retry', O.retried, G.retried);
    row('Avg latency (s)', f1(O.latencyS), f1(G.latencyS), better(O.latencyS, G.latencyS, 'low'));
    row('Avg time to first token (s)', f1(O.ttftS), f1(G.ttftS), better(O.ttftS, G.ttftS, 'low'));
    row('Avg reliability', O.reliability === null ? 'n/a' : Math.round(O.reliability), G.reliability === null ? 'n/a' : Math.round(G.reliability), better(O.reliability, G.reliability, 'high'));
    row('Tokens in / out', O.inTok + ' / ' + O.outTok, G.inTok + ' / ' + G.outTok);
    row('Cost', money(O.cost, 'ollama'), money(G.cost, 'gemini'));
    const t2 = $('taskTable'); t2.replaceChildren();
    const h2 = document.createElement('tr'); ['Task', 'Model', 'OK', '1st try', 'Time s'].forEach(x => { const th = document.createElement('th'); th.textContent = x; h2.append(th); }); t2.append(h2);
    b.rows.forEach(({ task, result: r }) => { const tr = document.createElement('tr'); cell(tr, task); cell(tr, r.kind === 'ollama' ? 'Ollama' : 'Gemini'); cell(tr, r.success ? 'yes' : 'no', r.success ? '' : 'bad'); cell(tr, r.firstValid ? 'yes' : (r.retried ? 'retry' : 'no')); cell(tr, r.ok ? (r.ms / 1000).toFixed(1) : 'failed'); t2.append(tr); });
    $('benchOut').hidden = false;
  }
  $('stopBench').onclick = () => { stop = true; $('benchStatus').textContent = 'Stopping after the current task…'; };
  $('runBench').onclick = async () => {
    if (busy) return; busy = true; stop = false; $('runBench').disabled = true; $('stopBench').disabled = false;
    try {
      const c = cfg(); await save();
      const n = Math.max(1, Math.min(5, parseInt($('bN').value, 10) || 3));
      const tasks = C.SAMPLE_TASKS.slice(0, n);
      if ($('bPage').checked) {
        $('benchStatus').textContent = 'Reading the current page…';
        const page = await ensurePage(); tasks.push({ title: 'Current page: ' + (page.title || 'page').slice(0, 40), url: page.url, blocks: page.blocks });
      }
      $('live').hidden = false;
      const partial = [];
      bench = await C.runBenchmark(c, tasks, liveHooks({
        cancelled: () => stop,
        onTask: (i, total, title) => { $('benchStatus').textContent = 'Task ' + (i + 1) + ' of ' + total + ': ' + title + '. Both models are answering…'; $('liveO').textContent = ''; $('liveG').textContent = ''; },
        onRow: (i, o, g) => { partial.push({ task: tasks[i].title, result: o }, { task: tasks[i].title, result: g }); renderBench({ rows: partial, summary: C.summarize(partial, c) }, c); }
      }));
      renderBench(bench, c);
      $('benchStatus').textContent = 'Done. ' + (bench.rows.length / 2) + ' task(s) run on both models. Export the table with the buttons below.';
    } catch (e) { $('benchStatus').textContent = e.message; }
    busy = false; $('runBench').disabled = false; $('stopBench').disabled = true;
  };
  $('exportBench').onclick = () => bench && save2(C.benchmarkMarkdown(bench, cfg()), 'text/markdown', 'results-table.md');
  $('exportBenchJson').onclick = () => { if (!bench) return; const b = JSON.parse(JSON.stringify(bench)); b.rows.forEach(r => { delete r.result.raw; }); save2(JSON.stringify(b, null, 2), 'application/json', 'benchmark-results.json'); };
  init();
})();
