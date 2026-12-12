// ConceptLens v0.4 — the structured-output loop, for any model.
//   1. Send the prompt and the schema.
//   2. Parse the reply as JSON.
//   3. Validate each field against the schema.
//   4. If it fails, send the error message back and ask again — ONCE (assignment rule).
//   5. If it still fails, hand the case to a person (panel shows "Needs your review").
// Uses CONCEPT_MAP_SCHEMA, RELATION_TYPES, parseReply, validateConceptMap from schema.js.

const MAX_TRIES = 2;      // first try + one retry with the error message
const MAX_CHARS = 6000;   // page excerpt size sent to the model

function pickPassages(blocks) {
  const out = []; let used = 0;
  for (const b of blocks) {
    const text = b.text.replace(/\s+/g, ' ').slice(0, 600);
    if (used + text.length > MAX_CHARS) break;
    out.push({ id: b.id, text }); used += text.length;
  }
  return out;
}

function buildPrompt(title, passages) {
  return [
    `Build a concept map of the web page titled "${title}".`,
    'Use ONLY the passages below. Each passage starts with its id in square brackets.',
    '',
    passages.map(p => `[${p.id}] ${p.text}`).join('\n'),
    '',
    'Rules:',
    '- Return ONLY a JSON object that matches the schema. No text before or after it, no markdown.',
    '- Shape: {"title": string, "concepts": [{"label": string, "source_block": "cl-<n>", "why": string}], "relations": [{"from": label, "to": label, "type": string}]}',
    '- 6 to 15 concepts. Each label is a short noun phrase (2–60 characters), no duplicates.',
    '- source_block must be the id of the passage where the concept appears, e.g. "cl-3".',
    '- why: one short sentence (5–200 characters) on why the concept matters on this page.',
    `- relations connect two concept labels exactly as written; type is one of: ${RELATION_TYPES.join(', ')}.`
  ].join('\n');
}

// callModel(messages, schema, onChunk) -> { text, usage, ttftMs }   (see providers.js)
// onStep(info): progress for the UI — phases: asking, streaming, rejected, accepted
// constrained = true: the schema is also sent to the model (structured-output mode), so it is forced to follow it.
// constrained = false: only the prompt asks for JSON — shows how often a model breaks the format on its own.
async function runValidatedLoop(callModel, prompt, blockIds, onStep, maxTries = MAX_TRIES, constrained = true) {
  const attempts = [];
  const messages = [{ role: 'user', content: prompt }];
  const t0 = Date.now();
  for (let attempt = 1; attempt <= maxTries; attempt++) {
    onStep && onStep({ attempt, phase: 'asking' });
    const ta = Date.now();
    let out;
    try {
      out = await callModel(messages, constrained ? CONCEPT_MAP_SCHEMA : null, text => onStep && onStep({ attempt, phase: 'streaming', text }));
    } catch (e) {
      attempts.push({ attempt, errors: ['Model error: ' + e.message], parsed: false, ms: Date.now() - ta, usage: { input: 0, output: 0 } });
      onStep && onStep({ attempt, phase: 'rejected', errors: attempts.at(-1).errors });
      break; // network/auth errors won't fix themselves on retry
    }
    const parsed = parseReply(out.text);
    const errors = parsed.ok ? validateConceptMap(parsed.value, blockIds) : [parsed.error];
    attempts.push({ attempt, reply: String(out.text).slice(0, 4000), errors, parsed: parsed.ok, ms: Date.now() - ta, ttftMs: out.ttftMs, usage: out.usage || { input: 0, output: 0 } });
    onStep && onStep({ attempt, phase: errors.length ? 'rejected' : 'accepted', errors });

    if (!errors.length) return { ok: true, value: parsed.value, attempts, totalMs: Date.now() - t0 };

    // Step 4: send the error back (keep the conversation so the model sees its own reply).
    messages.push({ role: 'assistant', content: String(out.text) });
    messages.push({ role: 'user', content: 'Your last reply was rejected:\n- ' + errors.slice(0, 8).join('\n- ') + '\nFix these problems and return ONLY the corrected JSON object.' });
  }
  return { ok: false, attempts, totalMs: Date.now() - t0 }; // Step 5: hand to a person
}

// Validated reply -> the {title,url,nodes,edges} shape the panel draws.
function toMap(value, data) {
  const byId = new Map(data.blocks.map(b => [b.id, b]));
  const nodes = [{ id: 'root', label: value.title, source: data.blocks[0]?.text || '', block: data.blocks[0]?.id }];
  const idOf = new Map();
  value.concepts.forEach((c, i) => {
    const id = 'n' + i; idOf.set(c.label.trim().toLowerCase(), id);
    const b = byId.get(c.source_block);
    nodes.push({ id, label: c.label.trim(), source: c.why + '\n\n— Source passage —\n' + (b ? b.text : ''), block: c.source_block });
  });
  const edges = nodes.slice(1).map(n => ({ from: 'root', to: n.id, label: 'mentions' }));
  for (const r of value.relations) {
    const a = idOf.get(r.from.trim().toLowerCase()), b = idOf.get(r.to.trim().toLowerCase());
    if (a && b && a !== b) edges.push({ from: a, to: b, label: r.type });
  }
  return { title: value.title, url: data.url, nodes, edges, mode: 'ai' };
}

// One full run on one page with one model.
async function aiConceptMap(data, callModel, onStep, { constrained = true } = {}) {
  const passages = pickPassages(data.blocks);
  const prompt = buildPrompt(data.title || 'Webpage', passages);
  const result = await runValidatedLoop(callModel, prompt, passages.map(p => p.id), onStep, MAX_TRIES, constrained);
  result.prompt = prompt; result.constrained = constrained;
  if (result.ok) result.map = toMap(result.value, data);
  return result;
}

// A readable Markdown report of one run — for your assignment write-up.
function runReport(result, { engine, page, url, date } = {}) {
  const L = [];
  const ok = result.ok;
  L.push(`# ConceptLens run report — ${ok ? 'SUCCESS' : 'FAILURE (handed to a person)'}`, '');
  L.push(`- **Date:** ${date || new Date().toISOString()}`);
  L.push(`- **Page:** ${page || ''}${url ? ' (' + url + ')' : ''}`);
  L.push(`- **Model:** ${engine || ''}`);
  L.push(`- **Schema sent to the model:** ${result.constrained === false ? 'No — prompt only (unconstrained)' : 'Yes — structured-output mode'}`);
  L.push(`- **Outcome:** ${ok ? `valid reply on try ${result.attempts.length} of ${MAX_TRIES}` : `no valid reply after ${result.attempts.length} ${result.attempts.length === 1 ? 'try' : 'tries'} — shown to the user as "Needs your review"`}`);
  L.push(`- **Total time:** ${((result.totalMs || 0) / 1000).toFixed(2)} s`, '');
  L.push('## The loop', '', '1. Send the prompt and the schema', '2. Parse the reply as JSON', '3. Validate each field against the schema', '4. If it fails, send the error back and ask again (once)', '5. If it still fails, hand the case to a person', '');
  for (const a of result.attempts) {
    L.push(`## Try ${a.attempt} — ${a.errors.length ? '❌ rejected' : '✅ accepted'}`, '');
    L.push(`Time: ${((a.ms || 0) / 1000).toFixed(2)} s · tokens in/out: ${a.usage?.input || 0}/${a.usage?.output || 0}`, '');
    if (a.reply !== undefined) L.push('Model reply:', '', '~~~~', a.reply, '~~~~', '');
    L.push(a.errors.length ? 'Validation errors:' : 'Validation: every field matched the schema.', '');
    for (const e of a.errors) L.push('- ' + e);
    if (a.errors.length && a.attempt < result.attempts.length) L.push('', '→ These errors were sent back to the model with a request to fix them.');
    L.push('');
  }
  L.push('## Prompt sent on try 1', '', '~~~~', result.prompt || '', '~~~~', '');
  return L.join('\n');
}

if (typeof module !== 'undefined') module.exports = { runReport, MAX_TRIES, runValidatedLoop, toMap, aiConceptMap, buildPrompt, pickPassages };
