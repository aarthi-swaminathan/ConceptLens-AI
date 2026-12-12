// ConceptLens v0.4 — model providers, all with STREAMING.
// Each provider: async call(messages, schema, onChunk) -> { text, usage: {input, output}, ttftMs }
//   messages: [{ role: 'user' | 'assistant', content }]
//   onChunk(textSoFar): called as the reply arrives, so the panel can show it live.

// List prices per 1M tokens (USD), from https://aistudio.google.com/docs/pricing (checked Dec 2026).
// Gemini's free tier costs $0; these are what the same calls would cost on the paid tier.
const PRICES = {
  'gemini-3.8-flash':      { input: 0.75, output: 3.75 },
  'gemini-3.6-flash':      { input: 0.75, output: 3.75 },
  'gemini-3-flash-preview':{ input: 0.50, output: 3.00 },
  'gemini-3.5-flash-lite': { input: 0.30, output: 2.50 },
  'gemini-3.1-flash-lite': { input: 0.25, output: 1.50 },
  'gemini-2.5-flash-lite': { input: 0.10, output: 0.40 }
};
function costUSD(model, usage) {
  const p = PRICES[model];
  if (!p || !usage) return 0; // Ollama / built-in / unknown model: runs locally, $0
  return (usage.input * p.input + usage.output * p.output) / 1e6;
}

// Gemini's structured-output feature rejects schemas it finds too complex
// ("too many states for serving"), mainly because of array length limits.
// So we send Gemini a simpler copy. Our own validator (schema.js) still enforces
// every rule — lengths, item counts, patterns, enums — on the reply afterwards.
const GEMINI_DROP = ['minLength', 'maxLength', 'pattern', 'minItems', 'maxItems', 'additionalProperties'];
function geminiSchema(s, drop = GEMINI_DROP) {
  if (Array.isArray(s)) return s.map(x => geminiSchema(x, drop));
  if (!s || typeof s !== 'object') return s;
  const out = {};
  for (const [k, v] of Object.entries(s)) {
    if (drop.includes(k)) continue;
    out[k] = geminiSchema(v, drop);
  }
  return out;
}
// Last resort: field names and types only.
const geminiMinimalSchema = s => geminiSchema(s, [...GEMINI_DROP, 'enum']);

// Read a streamed HTTP body line by line.
async function* readLines(body) {
  const reader = body.getReader(); const dec = new TextDecoder(); let buf = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf('\n')) >= 0) { yield buf.slice(0, i).replace(/\r$/, ''); buf = buf.slice(i + 1); }
  }
  if (buf.trim()) yield buf;
}

async function httpError(res) {
  let msg = res.status + ' ' + res.statusText;
  try { const j = await res.json(); msg = j.error?.message || j.error || msg; } catch {}
  return new Error(msg);
}

let TRANSIENT_WAIT_MS = 5000;
const setTransientWait = ms => { TRANSIENT_WAIT_MS = ms; };

// ---------- Gemini (Google AI Studio API key) ----------
function geminiProvider({ apiKey, model, fetchFn }) {
  const f = fetchFn || fetch;
  const state = {}; // remembers which request shape worked, so later calls skip the failing ones
  return async function call(messages, schema, onChunk) {
    if (!apiKey) throw new Error('Add your Gemini API key in Settings.');
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`;
    const contents = messages.map(m => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] }));
    // Try: simple schema (new field names, then older ones), then the minimal schema.
    // A 400 means "this request shape or schema was not accepted", so we try the next one.
    const bodies = !schema ? [{ contents }] : [geminiSchema(schema), geminiMinimalSchema(schema)].flatMap(s => [
      { contents, generationConfig: { responseFormat: { text: { mimeType: 'APPLICATION_JSON', schema: s } } } },
      { contents, generationConfig: { responseMimeType: 'application/json', responseJsonSchema: s } }
    ]);
    const t0 = Date.now(); let res;
    // Google sometimes answers "high demand" (503/429/500) or the connection drops.
    // That is not the model's fault, so we wait and send the SAME request once more.
    // (This is separate from the validation retry, which only happens for bad JSON.)
    const send = async body => {
      const opts = { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey }, body: JSON.stringify(body) };
      let r;
      try { r = await f(url, opts); } catch (e) { r = null; }
      if (!r || [429, 500, 503].includes(r.status)) {
        await new Promise(ok => setTimeout(ok, TRANSIENT_WAIT_MS));
        r = await f(url, opts);
      }
      return r;
    };
    for (let i = state.good ?? 0; i < bodies.length; i++) {
      res = await send(bodies[i]);
      if (res.status !== 400) { if (schema && res.ok) state.good = i; break; }
    }
    if (!res.ok) throw await httpError(res);
    let text = '', ttftMs = null; const usage = { input: 0, output: 0 };
    for await (const line of readLines(res.body)) {
      if (!line.startsWith('data:')) continue;
      const data = line.slice(5).trim(); if (!data || data === '[DONE]') continue;
      const j = JSON.parse(data);
      const piece = (j.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('');
      if (piece) { if (ttftMs === null) ttftMs = Date.now() - t0; text += piece; onChunk && onChunk(text); }
      if (j.usageMetadata) {
        usage.input = j.usageMetadata.promptTokenCount || usage.input;
        usage.output = (j.usageMetadata.candidatesTokenCount || 0) + (j.usageMetadata.thoughtsTokenCount || 0) || usage.output;
      }
    }
    return { text, usage, ttftMs };
  };
}

// ---------- Ollama (free, runs on your computer) ----------
function ollamaProvider({ baseUrl, model, fetchFn }) {
  const f = fetchFn || fetch;
  return async function call(messages, schema, onChunk) {
    const t0 = Date.now();
    const res = await f((baseUrl || 'http://localhost:11434').replace(/\/$/, '') + '/api/chat', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, messages, stream: true, ...(schema ? { format: schema } : {}), options: { temperature: 0 } })
    }).catch(() => { throw new Error('Could not reach Ollama. Is it running? (ollama serve)'); });
    if (res.status === 403) throw new Error('403 Forbidden: Ollama refused the request. Reload the extension (v0.4.3+ fixes this), or set OLLAMA_ORIGINS=chrome-extension://* and restart Ollama.');
    if (res.status === 404) throw new Error(`Ollama has no model "${model}". Download it first (ollama pull ${model}).`);
    if (!res.ok) throw await httpError(res);
    let text = '', ttftMs = null; const usage = { input: 0, output: 0 };
    for await (const line of readLines(res.body)) {
      if (!line.trim()) continue;
      const j = JSON.parse(line);
      if (j.error) throw new Error(j.error);
      const piece = j.message?.content || '';
      if (piece) { if (ttftMs === null) ttftMs = Date.now() - t0; text += piece; onChunk && onChunk(text); }
      if (j.done) { usage.input = j.prompt_eval_count || 0; usage.output = j.eval_count || 0; }
    }
    return { text, usage, ttftMs };
  };
}

// ---------- Chrome built-in AI (Gemini Nano, on-device) ----------
function chromeProvider({ LM }) {
  return async function call(messages, schema, onChunk) {
    LM = LM || (typeof LanguageModel !== 'undefined' ? LanguageModel : null);
    if (!LM || ['unavailable', 'unsupported'].includes(await LM.availability().catch(() => 'unsupported')))
      throw new Error("Chrome's built-in AI isn't available on this computer.");
    const session = await LM.create({ initialPrompts: messages.slice(0, -1).map(m => ({ role: m.role, content: m.content })) });
    try {
      const t0 = Date.now(); let text = '', ttftMs = null;
      const last = messages[messages.length - 1].content;
      if (session.promptStreaming) {
        for await (const piece of session.promptStreaming(last, schema ? { responseConstraint: schema } : {})) {
          if (ttftMs === null) ttftMs = Date.now() - t0; text += piece; onChunk && onChunk(text);
        }
      } else { text = await session.prompt(last, schema ? { responseConstraint: schema } : {}); ttftMs = Date.now() - t0; onChunk && onChunk(text); }
      return { text, usage: { input: 0, output: 0 }, ttftMs };
    } finally { session.destroy && session.destroy(); }
  };
}

// cfg: { provider: 'gemini' | 'ollama' | 'chrome', model, apiKey, ollamaUrl }
function makeProvider(cfg, deps = {}) {
  if (cfg.provider === 'gemini') return geminiProvider({ apiKey: cfg.apiKey, model: cfg.model, fetchFn: deps.fetchFn });
  if (cfg.provider === 'ollama') return ollamaProvider({ baseUrl: cfg.ollamaUrl, model: cfg.model, fetchFn: deps.fetchFn });
  return chromeProvider({ LM: deps.LM });
}
function providerLabel(cfg) {
  return cfg.provider === 'chrome' ? 'Chrome built-in (Gemini Nano)' : `${cfg.provider === 'gemini' ? 'Gemini' : 'Ollama'} · ${cfg.model}`;
}

if (typeof module !== 'undefined') module.exports = { setTransientWait, PRICES, costUSD, geminiSchema, geminiMinimalSchema, makeProvider, providerLabel, geminiProvider, ollamaProvider, chromeProvider };
