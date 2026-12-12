// Benchmark page UI.
const $ = id => document.getElementById(id);
let last = null;

const store = {
  get: k => new Promise(r => (globalThis.chrome?.storage?.local ? chrome.storage.local.get(k, r) : r({})))
};

(async () => {
  const s = (await store.get('settings')).settings || {};
  if (s.apiKey) $('key').placeholder = 'using the key saved in the panel';
  if (s.ollamaUrl) $('ollama').value = s.ollamaUrl;
  window.savedKey = s.apiKey || '';
})();

function log(html, cls) {
  const p = $('progress');
  if (p.textContent === 'Not started.') p.textContent = '';
  const d = document.createElement('div'); if (cls) d.className = cls; d.textContent = html; p.append(d); p.scrollTop = p.scrollHeight;
}

function table(summary) {
  const h = ['Model', 'Success', 'First-try valid', 'Valid-JSON rate', 'Median latency', 'Median TTFT', 'Tokens in / out', 'Cost (paid tier)'];
  const money = x => x === 0 ? '$0.00' : x < 0.01 ? '$' + x.toFixed(5) : '$' + x.toFixed(4);
  const t = document.createElement('table');
  t.innerHTML = '<tr>' + h.map(x => `<th>${x}</th>`).join('') + '</tr>';
  for (const s of summary) {
    const tr = document.createElement('tr');
    [s.model, `${s.success}/${s.tasks} (${s.successPct}%)`, s.firstTryPct + '%', `${s.validJsonPct}% of ${s.replies}`,
     (s.medianLatencyMs / 1000).toFixed(2) + ' s', (s.medianTtftMs / 1000).toFixed(2) + ' s', `${s.inputTokens} / ${s.outputTokens}`, money(s.costUSD)]
      .forEach(v => { const td = document.createElement('td'); td.textContent = v; tr.append(td); });
    t.append(tr);
  }
  return t;
}

function save(data, type, name) {
  const u = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement('a'); a.href = u; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(u), 1000);
}

$('run').onclick = async () => {
  const apiKey = $('key').value.trim() || window.savedKey;
  const cfgs = ['A', 'B'].map(x => ({ provider: $('p' + x).value, model: $('m' + x).value.trim(), apiKey, ollamaUrl: $('ollama').value.trim() }));
  if (cfgs.some(c => c.provider === 'gemini') && !apiKey) { log('Add a Gemini API key first (here or in the panel settings).', 'bad'); return; }
  $('run').disabled = true; $('progress').textContent = ''; $('results').innerHTML = '<p class="note">Running…</p>';
  const pre = $('stream'); const rows = [];
  try {
    for (const cfg of cfgs) {
      log(`▶ ${providerLabel(cfg)}`);
      const call = makeProvider(cfg);
      const r = await runModel(cfg, call, BENCH_TASKS, {
        constrained: $('constrained').checked,
        gapMs: Number($('gap').value || 0) * 1000,
        onProgress: e => {
          if (e.phase === 'step' && e.step.phase === 'asking') { pre.hidden = false; pre.textContent = ''; }
          if (e.phase === 'step' && e.step.phase === 'streaming') { pre.textContent = e.step.text; pre.scrollTop = pre.scrollHeight; }
          if (e.phase === 'step' && e.step.phase === 'rejected') log(`   ${e.task.id}: try ${e.step.attempt} rejected — ${e.step.errors[0]}`, 'bad');
          if (e.phase === 'done') log(`   ${e.task.id}: ${e.row.success ? '✓ valid' : '✗ failed'} in ${(e.row.latencyMs / 1000).toFixed(2)} s (${e.row.tries} ${e.row.tries === 1 ? 'try' : 'tries'})`, e.row.success ? 'ok' : 'bad');
        }
      });
      rows.push(...r);
    }
    const summary = summarise(rows);
    last = { date: new Date().toISOString(), constrained: $('constrained').checked, tasks: BENCH_TASKS.map(t => t.id), summary, rows };
    $('results').replaceChildren(table(summary));
    ['dlMd', 'dlCsv', 'dlJson'].forEach(id => $(id).disabled = false);
    log('Done.', 'ok');
  } catch (e) { log('Stopped: ' + e.message, 'bad'); }
  pre.hidden = true; $('run').disabled = false;
};

$('dlMd').onclick = () => save(toMarkdown(last.summary, last.rows, { date: last.date.slice(0, 10), constrained: last.constrained }), 'text/markdown', 'RESULTS.md');
$('dlCsv').onclick = () => save(toCSV(last.rows), 'text/csv', 'results.csv');
$('dlJson').onclick = () => save(JSON.stringify(last, null, 2), 'application/json', 'results.json');
