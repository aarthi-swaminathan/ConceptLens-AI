// Benchmark logic (no UI): run the baseline task set on a model and summarise.
// Uses aiConceptMap (ai.js), costUSD/providerLabel (providers.js).

const sleep = ms => new Promise(r => setTimeout(r, ms));

// Run every task on one model. Returns one row per task.
async function runModel(cfg, callModel, tasks, { gapMs = 0, onProgress, constrained = true } = {}) {
  const rows = [];
  for (let i = 0; i < tasks.length; i++) {
    const t = tasks[i];
    onProgress && onProgress({ cfg, task: t, index: i, phase: 'start' });
    const r = await aiConceptMap(t, callModel, step => onProgress && onProgress({ cfg, task: t, index: i, phase: 'step', step }), { constrained });
    const usage = r.attempts.reduce((u, a) => ({ input: u.input + (a.usage?.input || 0), output: u.output + (a.usage?.output || 0) }), { input: 0, output: 0 });
    rows.push({
      model: providerLabel(cfg), modelId: cfg.provider === 'chrome' ? 'chrome-built-in' : cfg.model,
      task: t.id, success: r.ok, tries: r.attempts.length,
      firstTryValid: !!(r.attempts[0] && !r.attempts[0].errors.length),
      replies: r.attempts.filter(a => a.reply !== undefined).length,
      parsedReplies: r.attempts.filter(a => a.parsed).length,
      validReplies: r.attempts.filter(a => a.reply !== undefined && !a.errors.length).length,
      latencyMs: r.totalMs, ttftMs: r.attempts[0]?.ttftMs ?? null,
      inputTokens: usage.input, outputTokens: usage.output,
      costUSD: costUSD(cfg.model, usage),
      concepts: r.ok ? r.value.concepts.length : 0,
      error: r.ok ? '' : (r.attempts.at(-1)?.errors[0] || 'unknown')
    });
    onProgress && onProgress({ cfg, task: t, index: i, phase: 'done', row: rows.at(-1) });
    if (gapMs && i < tasks.length - 1) await sleep(gapMs); // stay under free-tier rate limits
  }
  return rows;
}

const median = a => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const pct = (n, d) => d ? Math.round(100 * n / d) : 0;

function summarise(rows) {
  const by = new Map();
  for (const r of rows) { if (!by.has(r.model)) by.set(r.model, []); by.get(r.model).push(r); }
  return [...by.entries()].map(([model, rs]) => {
    const replies = rs.reduce((n, r) => n + r.replies, 0);
    const ttfts = rs.map(r => r.ttftMs).filter(x => x != null);
    return {
      model, tasks: rs.length,
      success: rs.filter(r => r.success).length,
      successPct: pct(rs.filter(r => r.success).length, rs.length),
      firstTryPct: pct(rs.filter(r => r.firstTryValid).length, rs.length),
      replies,
      parsedPct: pct(rs.reduce((n, r) => n + r.parsedReplies, 0), replies),
      validJsonPct: pct(rs.reduce((n, r) => n + r.validReplies, 0), replies),
      retries: rs.filter(r => r.tries > 1).length,
      medianLatencyMs: Math.round(median(rs.map(r => r.latencyMs))),
      avgLatencyMs: Math.round(rs.reduce((n, r) => n + r.latencyMs, 0) / rs.length),
      medianTtftMs: Math.round(median(ttfts)),
      inputTokens: rs.reduce((n, r) => n + r.inputTokens, 0),
      outputTokens: rs.reduce((n, r) => n + r.outputTokens, 0),
      costUSD: rs.reduce((n, r) => n + r.costUSD, 0)
    };
  });
}

const money = x => x === 0 ? '$0.00' : x < 0.01 ? '$' + x.toFixed(5) : '$' + x.toFixed(4);

function toMarkdown(summary, rows, meta = {}) {
  const L = [];
  L.push('# ConceptLens benchmark results', '');
  L.push(`Run on ${meta.date || new Date().toISOString().slice(0, 10)} · ${rows.length ? summary[0].tasks : 0} baseline tasks per model · schema validation with one retry · schema sent to model: ${meta.constrained === false ? 'no (prompt only)' : 'yes'}.`, '');
  L.push('| Model | Success | First-try valid | Valid-JSON rate | Median latency | Median time to first token | Tokens (in / out) | Cost (paid-tier price) |');
  L.push('|---|---|---|---|---|---|---|---|');
  for (const s of summary) {
    L.push(`| ${s.model} | ${s.success}/${s.tasks} (${s.successPct}%) | ${s.firstTryPct}% | ${s.validJsonPct}% of ${s.replies} replies | ${(s.medianLatencyMs / 1000).toFixed(2)} s | ${(s.medianTtftMs / 1000).toFixed(2)} s | ${s.inputTokens} / ${s.outputTokens} | ${money(s.costUSD)} |`);
  }
  L.push('', '**Definitions.** *Success*: the task ended with a reply that passed the schema (first try or the one retry). *First-try valid*: passed on the first reply. *Valid-JSON rate*: share of all replies (including retries) that parsed as pure JSON **and** passed every schema check. *Latency*: from sending the first prompt to the final validated reply, including any retry. *Cost*: tokens × the model\'s paid-tier list price; on the Gemini free tier and with Ollama the actual cost is $0.', '');
  L.push('## Per task', '', '| Model | Task | Result | Tries | Latency | Tokens in/out | Concepts | Error |', '|---|---|---|---|---|---|---|---|');
  for (const r of rows) L.push(`| ${r.model} | ${r.task} | ${r.success ? '✅ valid' : '❌ failed'} | ${r.tries} | ${(r.latencyMs / 1000).toFixed(2)} s | ${r.inputTokens}/${r.outputTokens} | ${r.concepts} | ${(r.error || '').replace(/\|/g, '/').slice(0, 90)} |`);
  return L.join('\n') + '\n';
}

function toCSV(rows) {
  const cols = ['model', 'modelId', 'task', 'success', 'tries', 'firstTryValid', 'replies', 'parsedReplies', 'validReplies', 'latencyMs', 'ttftMs', 'inputTokens', 'outputTokens', 'costUSD', 'concepts', 'error'];
  const esc = v => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  return [cols.join(','), ...rows.map(r => cols.map(c => esc(r[c])).join(','))].join('\n') + '\n';
}

if (typeof module !== 'undefined') module.exports = { runModel, summarise, toMarkdown, toCSV, median };
