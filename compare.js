// ConceptLens model comparison: Ollama (local) vs Gemini (cloud).
// Both models get the same prompt. Their answers are then scored against the page itself,
// so the comparison does not depend on another AI acting as judge.
(function (root) {
  'use strict';

  const DEFAULTS = {
    ollamaBase: 'http://localhost:11434',
    ollamaModel: '',
    geminiKey: '',
    geminiModel: 'gemini-2.5-flash',
    geminiBase: 'https://generativelanguage.googleapis.com/v1beta',
    priceIn: 0.30, priceOut: 2.50 // USD per 1M tokens, edit in settings to match your model
  };
    const MAX_PROMPT_CHARS = 3000;

  // ---------- text helpers ----------
  const STOP = new Set('the and for with from that this are was were its into of to in on at by or an as is'.split(' '));
  const norm = s => String(s == null ? '' : s).toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const pad = s => ' ' + s + ' ';
  const tokens = s => norm(s).split(' ').filter(w => w.length > 2 && !STOP.has(w));

  function inText(normText, phrase) { // normText must be padded with spaces
    const n = norm(phrase);
    if (!n) return false;
    const variants = [n, n.endsWith('s') ? n.slice(0, -1) : n + 's'];
    return variants.some(v => normText.includes(pad(v)));
  }
  function quoteInText(normText, quote) {
    const q = norm(String(quote || '').replace(/(\.\.\.|…)\s*$/, ''));
    return q.length >= 15 && normText.includes(pad(q));
  }
  function labelMatch(a, b) {
    const na = norm(a), nb = norm(b);
    if (!na || !nb) return false;
    if (na === nb) return true;
    const [s, l] = na.length < nb.length ? [na, nb] : [nb, na];
    if (s.length >= 4 && pad(l).includes(pad(s))) return true;
    const ta = new Set(tokens(a)), tb = new Set(tokens(b));
    if (!ta.size || !tb.size) return false;
    let inter = 0;
    ta.forEach(w => { if (tb.has(w)) inter++; });
    return inter / (ta.size + tb.size - inter) >= 0.5;
  }

  // ---------- prompt ----------
  function pageText(blocks, max = MAX_PROMPT_CHARS) {
    const out = [];
    let n = 0;
    for (const b of blocks) {
      const t = b.text.replace(/\s+/g, ' ').trim();
      if (n + t.length > max) { if (!out.length) out.push(t.slice(0, max)); break; }
      out.push(t);
      n += t.length + 1;
    }
    return out.join('\n');
  }
  function buildPrompt(text) {
    return 'You are building a concept map of a web article.\n' +
      'Reply with ONLY JSON in this shape: {"concepts":[{"label":"...","quote":"...","related":["..."]}]}\n' +
      'Rules:\n' +
      '- Give 5 to 7 concepts: the main ideas, people, places or terms of the article.\n' +
      '- label: 1 to 4 words, using wording found in the article.\n' +
      '- quote: ONE short sentence (under 120 characters) copied word for word from the article that explains the concept. Never paraphrase or invent it.\n' +
      '- related: labels of up to 2 OTHER concepts from your own list that it is most closely related to.\n\n' +
      'ARTICLE:\n' + text;
  }

  // Limits are part of the schema sent to the model. Ollama turns them into a grammar, so a small model
  // cannot run on forever (for example by repeating "Italy" in the related list until it is cut off).
  const SCHEMA = {
    type: 'object',
    properties: { concepts: { type: 'array', minItems: 5, maxItems: 7, items: { type: 'object', properties: {
      label: { type: 'string', maxLength: 60 }, quote: { type: 'string', maxLength: 200 },
      related: { type: 'array', maxItems: 2, items: { type: 'string', maxLength: 60 } } },
      required: ['label', 'quote', 'related'], additionalProperties: false } } },
    required: ['concepts'], additionalProperties: false
  };
  const GEMINI_SCHEMA = { // Gemini's REST schema uses upper-case type names
    type: 'OBJECT',
    properties: { concepts: { type: 'ARRAY', minItems: 5, maxItems: 7, items: { type: 'OBJECT', properties: {
      label: { type: 'STRING', maxLength: 60 }, quote: { type: 'STRING', maxLength: 200 },
      related: { type: 'ARRAY', maxItems: 2, items: { type: 'STRING', maxLength: 60 } } },
      required: ['label', 'quote'] } } },
    required: ['concepts']
  };

  // ---------- parsing ----------
  function parseConcepts(raw) {
    const t = String(raw || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();
    let data;
    try { data = JSON.parse(t); } catch (e) {
      const i = t.indexOf('{'), j = t.lastIndexOf('}');
      if (i >= 0 && j > i) { try { data = JSON.parse(t.slice(i, j + 1)); } catch (_) { /* try array */ } }
      if (data === undefined) {
        const a = t.indexOf('['), b = t.lastIndexOf(']');
        if (a >= 0 && b > a) { try { data = JSON.parse(t.slice(a, b + 1)); } catch (_) { /* give up */ } }
      }
    }
    if (data === undefined || data === null) return { ok: false, error: 'The model did not return valid JSON.', concepts: [] };
    const list = Array.isArray(data) ? data : (Array.isArray(data.concepts) ? data.concepts : null);
    if (!list) return { ok: false, error: 'The JSON had no "concepts" list.', concepts: [] };
    const seen = new Set(), concepts = [];
    for (const c of list) {
      const label = String(typeof c === 'string' ? c : (c && c.label) || '').trim().slice(0, 60);
      const k = norm(label);
      if (!k || seen.has(k)) continue;
      seen.add(k);
      concepts.push({
        label,
        quote: String((c && c.quote) || '').trim().slice(0, 400),
        related: Array.isArray(c && c.related) ? c.related.map(x => String(x).trim()).filter(Boolean).slice(0, 3) : []
      });
      if (concepts.length >= 24) break;
    }
    return concepts.length ? { ok: true, concepts } : { ok: false, error: 'The model returned no concepts.', concepts: [] };
  }

  // ---------- strict schema validation ----------
  // The model must return exactly this shape. Every reply is checked; one failure triggers one retry
  // that sends the exact error messages back to the model.
  const RULES = { minConcepts: 5, maxConcepts: 10, maxLabel: 60, minQuote: 15, maxQuote: 400, maxRelated: 3 };
  function validateReply(raw) {
    const errors = [];
    const t = String(raw == null ? '' : raw).trim();
    if (!t) return { ok: false, errors: ['The reply was empty.'] };
    let data;
    try { data = JSON.parse(t); } catch (e) {
      return { ok: false, errors: ['The reply is not valid JSON (' + String(e.message).slice(0, 80) + '). Return only the JSON object, with no text or code fences around it.'] };
    }
    if (!data || typeof data !== 'object' || Array.isArray(data)) return { ok: false, errors: ['The top level must be an object like {"concepts": [...]}.'] };
    if (!Array.isArray(data.concepts)) return { ok: false, errors: ['The object must have a "concepts" array.'] };
    const list = data.concepts;
    if (list.length < RULES.minConcepts || list.length > RULES.maxConcepts)
      errors.push('"concepts" must have ' + RULES.minConcepts + ' to ' + RULES.maxConcepts + ' items but has ' + list.length + '.');
    const seen = new Set();
    list.slice(0, 40).forEach((c, i) => {
      const p = 'concepts[' + i + ']';
      if (!c || typeof c !== 'object' || Array.isArray(c)) { errors.push(p + ' must be an object.'); return; }
      Object.keys(c).forEach(k => { if (!['label', 'quote', 'related'].includes(k)) errors.push(p + ' has an unknown field "' + k + '".'); });
      if (typeof c.label !== 'string' || !c.label.trim() || c.label.length > RULES.maxLabel) errors.push(p + '.label must be a string of 1 to ' + RULES.maxLabel + ' characters.');
      else { const k = norm(c.label); if (seen.has(k)) errors.push(p + '.label "' + c.label + '" is a duplicate.'); seen.add(k); }
      if (typeof c.quote !== 'string' || c.quote.trim().length < RULES.minQuote || c.quote.length > RULES.maxQuote) errors.push(p + '.quote must be a string of ' + RULES.minQuote + ' to ' + RULES.maxQuote + ' characters copied from the article.');
      if (c.related !== undefined && (!Array.isArray(c.related) || c.related.length > RULES.maxRelated || c.related.some(x => typeof x !== 'string')))
        errors.push(p + '.related must be an array of at most ' + RULES.maxRelated + ' strings.');
    });
    return errors.length ? { ok: false, errors: errors.slice(0, 6) } : { ok: true, errors: [], data };
  }
  function conceptsFrom(data) {
    return data.concepts.map(c => ({ label: c.label.trim().slice(0, 60), quote: c.quote.trim(), related: (c.related || []).map(x => x.trim()).filter(Boolean) }));
  }
  const retryMessage = errors => 'Your reply was not valid. Problems: ' + errors.join(' ') + '\nReply again with ONLY the corrected JSON object.';

  // ---------- network (both models stream) ----------
  const errMessage = text => { try { const j = JSON.parse(text); return (j.error && (j.error.message || j.error)) || ''; } catch (_) { return String(text || '').slice(0, 160); } };
  async function http(url, opts, timeoutMs, who) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeoutMs);
    try {
      const res = await fetch(url, Object.assign({}, opts, { signal: ctl.signal }));
      return { status: res.status, ok: res.ok, text: await res.text() };
    } catch (e) {
      if (e && e.name === 'AbortError') throw new Error(who + ' did not answer within ' + Math.round(timeoutMs / 1000) + ' seconds.');
      const err = new Error('network'); err.network = true; throw err;
    } finally { clearTimeout(timer); }
  }

  // Reads a streaming HTTP body line by line. Gives up only if the model is silent for too long:
  // firstMs for the first piece (the model may still be loading), idleMs after that.
  async function streamLines(url, opts, firstMs, idleMs, onLine) {
    const ctl = new AbortController();
    let timer, limit = firstMs;
    const arm = () => { clearTimeout(timer); timer = setTimeout(() => ctl.abort(), limit); };
    arm();
    try {
      const res = await fetch(url, Object.assign({}, opts, { signal: ctl.signal }));
      if (!res.ok) return { status: res.status, ok: false, text: await res.text() };
      const reader = res.body.getReader(), dec = new TextDecoder();
      let buf = '';
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        limit = idleMs; arm();
        buf += dec.decode(value, { stream: true });
        const lines = buf.split('\n'); buf = lines.pop();
        lines.forEach(onLine);
      }
      onLine(buf);
      return { status: 200, ok: true };
    } finally { clearTimeout(timer); }
  }

  async function callOllama(cfg, messages, onText) {
    const base = String(cfg.ollamaBase || DEFAULTS.ollamaBase).replace(/\/+$/, '');
    const model = String(cfg.ollamaModel || '').trim();
    if (!model) throw new Error('Choose an Ollama model first (Model settings, then Detect models).');
    const t0 = Date.now();
    const attempt = async format => {
      let text = '', first = null, inTok = null, outTok = null, why = '';
      const r = await streamLines(base + '/api/chat', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model, stream: true, format, keep_alive: '10m', messages, options: { temperature: 0.1, repeat_penalty: 1.15, num_ctx: 4096, num_predict: 900 } })
      }, 300000, 90000, line => {
        if (!line.trim()) return;
        let j; try { j = JSON.parse(line); } catch (_) { return; }
        if (j.error) throw new Error('Ollama error: ' + j.error);
        if (j.message && j.message.content) { if (first === null) first = Date.now() - t0; text += j.message.content; if (onText) onText(text); }
        if (j.done_reason) why = j.done_reason;
        if (j.prompt_eval_count) inTok = j.prompt_eval_count;
        if (j.eval_count) outTok = j.eval_count;
      });
      return Object.assign(r, { raw: text, ttft: first, inTok, outTok, why });
    };
    let r;
    try {
      r = await attempt(SCHEMA);
      if (r.status === 400) r = await attempt('json'); // older Ollama versions do not accept a schema
    } catch (e) {
      if (e && e.name === 'AbortError') throw new Error('Ollama stopped answering. The model is probably too big or slow for this computer: try a smaller one, for example run "ollama pull llama3.2:1b", then Detect models.');
      if (e instanceof TypeError) throw new Error('Cannot reach Ollama at ' + base + '. Start the Ollama app (or run "ollama serve") and try again.');
      throw e;
    }
    if (r.status === 403) throw new Error('Ollama refused the request (HTTP 403). Reload the ConceptLens extension in chrome://extensions. If it still fails, quit Ollama, set OLLAMA_ORIGINS=chrome-extension://* and start it again.');
    if (r.status === 404) throw new Error('Model "' + model + '" is not installed. Run: ollama pull ' + model);
    if (!r.ok) throw new Error('Ollama error ' + r.status + ': ' + errMessage(r.text));
    return { raw: r.raw, ttft: r.ttft, inTok: r.inTok, outTok: r.outTok, cut: r.why === 'length' };
  }

  async function callGemini(cfg, messages, onText) {
    const key = String(cfg.geminiKey || '').trim();
    const model = String(cfg.geminiModel || '').trim();
    if (!key) throw new Error('Add your Gemini API key in Model settings.');
    if (!model) throw new Error('Choose a Gemini model first (Model settings, then Detect models).');
    const base = String(cfg.geminiBase || DEFAULTS.geminiBase).replace(/\/+$/, '');
    const t0 = Date.now();
    let text = '', first = null, inTok = null, outTok = null, blocked = '';
    let r;
    try {
      r = await streamLines(base + '/models/' + encodeURIComponent(model) + ':streamGenerateContent?alt=sse', {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({ contents: messages.map(m => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })),
          generationConfig: { temperature: 0.2, responseMimeType: 'application/json', responseSchema: GEMINI_SCHEMA } })
      }, 90000, 60000, line => {
        if (!line.startsWith('data:')) return;
        let j; try { j = JSON.parse(line.slice(5)); } catch (_) { return; }
        if (j.promptFeedback && j.promptFeedback.blockReason) blocked = j.promptFeedback.blockReason;
        const parts = (j.candidates && j.candidates[0] && j.candidates[0].content && j.candidates[0].content.parts) || [];
        const piece = parts.filter(p => !p.thought).map(p => p.text || '').join('');
        if (piece) { if (first === null) first = Date.now() - t0; text += piece; if (onText) onText(text); }
        if (j.usageMetadata) { inTok = j.usageMetadata.promptTokenCount || inTok; outTok = (j.usageMetadata.candidatesTokenCount || 0) + (j.usageMetadata.thoughtsTokenCount || 0); }
      });
    } catch (e) {
      if (e && e.name === 'AbortError') throw new Error('Gemini did not answer in time.');
      if (e instanceof TypeError) { const ne = new Error('Cannot reach the Gemini API. Check your internet connection.'); ne.transient = true; throw ne; } // dropped connection: retried like a busy server
      throw e;
    }
    if (r.status === 429) throw new Error('Gemini quota or rate limit reached (HTTP 429). Wait a minute or pick another model.');
    if (r.status === 404) throw new Error('Gemini model "' + model + '" was not found. Use Detect models to see what your key can use.');
    if (r.status === 400 || r.status === 403) throw new Error('Gemini rejected the request (HTTP ' + r.status + '): ' + errMessage(r.text));
    if (!r.ok) { const e = new Error('Gemini error ' + r.status + ': ' + errMessage(r.text)); e.transient = r.status >= 500; throw e; }
    if (!text && blocked) throw new Error('Gemini blocked the prompt (' + blocked + ').');
    return { raw: text, ttft: first, inTok, outTok };
  }

  async function listModels(kind, cfg) {
    if (kind === 'ollama') {
      const base = String(cfg.ollamaBase || DEFAULTS.ollamaBase).replace(/\/+$/, '');
      let r;
      try { r = await http(base + '/api/tags', {}, 8000, 'Ollama'); } catch (e) {
        if (e.network) throw new Error('Cannot reach Ollama at ' + base + '. Is it running?');
        throw e;
      }
      if (r.status === 403) throw new Error('Ollama refused the request (HTTP 403). Reload the ConceptLens extension.');
      if (!r.ok) throw new Error('Ollama error ' + r.status + '.');
      const names = ((JSON.parse(r.text).models) || []).map(m => m.name).sort();
      if (!names.length) throw new Error('Ollama is running but has no models. Run: ollama pull llama3.2');
      return names;
    }
    if (!String(cfg.geminiKey || '').trim()) throw new Error('Paste your Gemini API key first.');
    const base = String(cfg.geminiBase || DEFAULTS.geminiBase).replace(/\/+$/, '');
    let r;
    try { r = await http(base + '/models?pageSize=200', { headers: { 'x-goog-api-key': cfg.geminiKey.trim() } }, 15000, 'Gemini'); } catch (e) {
      if (e.network) throw new Error('Cannot reach the Gemini API. Check your internet connection.');
      throw e;
    }
    if (!r.ok) throw new Error('Gemini error ' + r.status + ': ' + errMessage(r.text));
    return ((JSON.parse(r.text).models) || [])
      .filter(m => (m.supportedGenerationMethods || []).includes('generateContent'))
      .map(m => String(m.name).replace(/^models\//, ''))
      .filter(n => /^gemini/.test(n) && !/embed|tts|image|live/.test(n)).sort();
  }

  function pickGemini(names, want) {
    if (want && names.includes(want)) return want;
    if (names.includes('gemini-flash-latest')) return 'gemini-flash-latest';
    const ver = n => { const m = /^gemini-(\d+(?:\.\d+)?)-flash$/.exec(n); return m ? parseFloat(m[1]) : -1; };
    const flash = names.filter(n => ver(n) > 0).sort((a, b) => ver(b) - ver(a));
    return flash[0] || names.find(n => /flash/.test(n) && !/lite/.test(n)) || names[0] || '';
  }

  // One model, one task: stream the answer, validate it, retry once with the error message if it fails.
  async function runModel(kind, cfg, prompt, hooks) {
    hooks = hooks || {};
    const model = kind === 'ollama' ? cfg.ollamaModel : cfg.geminiModel;
    const res = { kind, model: model || '(none)', ok: false, error: '', ms: 0, ttft: null, tokens: null, inTok: 0, outTok: 0, cost: 0,
      attempts: 0, firstValid: false, retried: false, firstErrors: [], concepts: [], raw: '' };
    const started = Date.now();
    const messages = [{ role: 'user', content: prompt }];
    let c = cfg;
    const call = (m, onText) => kind === 'ollama' ? callOllama(c, m, onText) : callGemini(c, m, onText);
    try {
      for (let n = 1; n <= 2; n++) {
        res.attempts = n;
        if (hooks.onAttempt) hooks.onAttempt(kind, n);
        const onText = t => { if (hooks.onText) hooks.onText(kind, t, n); };
        let out;
        try { out = await call(messages, onText); } catch (e) {
          if (kind !== 'gemini' || n > 1 || res.retried) throw e;
          if (/was not found/.test(e.message)) {
            const names = await listModels('gemini', c); // saved model is gone: use one this key can really use
            const alt = pickGemini(names.filter(x => x !== c.geminiModel), '');
            if (!alt) throw e;
            c = Object.assign({}, cfg, { geminiModel: alt }); res.model = alt;
            out = await call(messages, onText);
          } else if (e.transient) {
            // Google says the model is busy (HTTP 5xx). Wait and try again, then try other Flash models.
            const tried = [c.geminiModel];
            const waits = (cfg.transientWaits || [3000, 8000]);
            let lastErr = e; out = null;
            for (const w of waits) {
              if (hooks.onWait) hooks.onWait(kind, 'Gemini is busy (' + e.message.slice(0, 40) + '). Retrying in ' + Math.round(w / 1000) + ' s…');
              await new Promise(r => setTimeout(r, w));
              try { out = await call(messages, onText); break; } catch (e2) { if (!e2.transient) throw e2; lastErr = e2; }
            }
            if (!out) {
              let names = [];
              try { names = await listModels('gemini', c); } catch (_) { /* keep going */ }
              const alts = names.filter(x => /flash/.test(x) && !tried.includes(x) && !/lite|preview|exp/.test(x)).slice(0, 2)
                .concat(names.filter(x => /flash-lite/.test(x) && !tried.includes(x)).slice(0, 1));
              for (const alt of alts) {
                if (hooks.onWait) hooks.onWait(kind, 'Gemini model ' + c.geminiModel + ' is busy. Trying ' + alt + '…');
                c = Object.assign({}, cfg, { geminiModel: alt }); res.model = alt; tried.push(alt);
                try { out = await call(messages, onText); break; } catch (e3) { if (!e3.transient) throw e3; lastErr = e3; }
              }
            }
            if (!out) throw new Error(lastErr.message + ' (Tried ' + tried.join(', ') + '. This is Google\'s servers being busy, not a bug in the extension. Wait a few minutes and run again.)');
          } else throw e;
        }
        if (n === 1) res.ttft = out.ttft;
        res.inTok += out.inTok || 0; res.outTok += out.outTok || 0;
        res.raw = out.raw; res.cut = !!out.cut;
        const v = validateReply(out.raw);
        if (v.ok) { res.ok = true; res.firstValid = n === 1; res.retried = n === 2; res.concepts = conceptsFrom(v.data); break; }
        if (n === 1) { res.firstErrors = v.errors; messages.push({ role: 'assistant', content: out.raw }, { role: 'user', content: retryMessage(v.errors) }); res.retried = true; }
        else res.error = 'Still invalid after one retry: ' + v.errors.join(' ') + (res.cut ? ' (The reply was cut off because it hit the length limit.)' : '') + ' What the model sent: "' + String(out.raw).replace(/\s+/g, ' ').slice(0, 160) + '"';
      }
    } catch (e) { res.error = e.message || String(e); }
    res.ms = Date.now() - started;
    res.tokens = res.outTok || null;
    if (kind === 'gemini') res.cost = (res.inTok * (+cfg.priceIn || 0) + res.outTok * (+cfg.priceOut || 0)) / 1e6;
    return res;
  }

  // ---------- scoring ----------
  function metricsFor(res, normText, isLocal) {
    const list = res.concepts, n = list.length;
    const grounded = list.filter(c => inText(normText, c.label)).length;
    const quotes = isLocal ? null : list.filter(c => quoteInText(normText, c.quote)).length;
    let links = 0;
    const seen = new Set();
    list.forEach(c => c.related.forEach(r => {
      const m = list.find(o => o !== c && labelMatch(o.label, r));
      if (m) { const k = [norm(c.label), norm(m.label)].sort().join('|'); if (!seen.has(k)) { seen.add(k); links++; } }
    }));
    const groundedPct = n ? Math.round(100 * grounded / n) : 0;
    const quotePct = quotes === null ? null : (n ? Math.round(100 * quotes / n) : 0);
    const parts = [groundedPct, quotePct].filter(x => x !== null);
    return { count: n, groundedPct, quotePct, links, ms: res.ms, tokens: res.tokens,
      reliability: Math.round(parts.reduce((a, b) => a + b, 0) / parts.length) };
  }

  function agree(A, B) {
    const used = new Set(), shared = [], onlyA = [];
    A.forEach(a => {
      const j = B.findIndex((b, i) => !used.has(i) && labelMatch(a.label, b.label));
      if (j >= 0) { used.add(j); shared.push({ a, b: B[j] }); } else onlyA.push(a);
    });
    const onlyB = B.filter((_, i) => !used.has(i));
    return { shared, onlyA, onlyB, jaccard: shared.length / ((A.length + B.length - shared.length) || 1) };
  }

  function findBlock(blocks, c) {
    return blocks.find(b => quoteInText(pad(norm(b.text)), c.quote)) || blocks.find(b => inText(pad(norm(b.text)), c.label)) || null;
  }

  function toMap(res, pageData, normText) {
    const blocks = pageData.blocks.filter(b => b.text.length > 35);
    const first = blocks[0] || pageData.blocks[0] || { text: '', id: null };
    const nodes = [{ id: 'root', label: pageData.title || 'Webpage', source: first.text, block: first.id, verified: true }];
    res.concepts.forEach((c, i) => {
      const block = findBlock(blocks, c);
      const verified = quoteInText(normText, c.quote);
      let source = c.quote || (block ? block.text : '(the model gave no source sentence)');
      if (c.quote && !verified) source += '\n\nWarning: this sentence was not found word for word on the page.';
      nodes.push({ id: 'n' + i, label: c.label, source, block: block ? block.id : null, verified, grounded: inText(normText, c.label) });
    });
    const edges = nodes.slice(1).map(n => ({ from: 'root', to: n.id, label: 'mentions' }));
    const seen = new Set();
    res.concepts.forEach((c, i) => c.related.forEach(r => {
      const j = res.concepts.findIndex((o, k) => k !== i && labelMatch(o.label, r));
      if (j < 0) return;
      const k = [Math.min(i, j), Math.max(i, j)].join('-');
      if (seen.has(k)) return;
      seen.add(k);
      edges.push({ from: 'n' + i, to: 'n' + j, label: 'related' });
    }));
    return { title: pageData.title, url: pageData.url, nodes, edges };
  }

  const niceName = r => (r.kind === 'ollama' ? 'Ollama' : 'Gemini') + ' (' + r.model + ')';
  const secs = ms => (ms / 1000).toFixed(1);

  function verdict(o, g) {
    if (!o.ok && !g.ok) return 'Neither model returned a usable concept map. Check the errors above.';
    if (o.ok !== g.ok) { const w = o.ok ? o : g, l = o.ok ? g : o; return niceName(w) + ' returned a usable map; ' + niceName(l) + ' failed: ' + l.error; }
    const a = o.metrics.reliability, b = g.metrics.reliability;
    let s;
    if (Math.abs(a - b) >= 3) {
      const w = a > b ? o : g;
      s = niceName(w) + ' was more reliable (' + Math.max(a, b) + ' vs ' + Math.min(a, b) + ', the share of concepts and quotes that really appear on the page).';
    } else s = 'Both models were about equally reliable (' + a + ' vs ' + b + ').';
    s += ' ' + niceName(o.ms <= g.ms ? o : g) + ' was faster (' + secs(Math.min(o.ms, g.ms)) + ' s vs ' + secs(Math.max(o.ms, g.ms)) + ' s).';
    return s + ' This is one page and one run, so run it again to check the result is consistent.';
  }

  function evaluateAll(pageData, localMap, ollama, gemini) {
    const normText = pad(norm(pageData.blocks.map(b => b.text).join(' ')));
    const local = { kind: 'local', model: 'keyword heuristic', ok: true, error: '', ms: 0, tokens: null, raw: '',
      concepts: localMap.nodes.slice(1).map(n => ({ label: n.label, quote: '', related: [] })) };
    const all = { local, ollama, gemini };
    Object.values(all).forEach(r => { r.metrics = r.ok ? metricsFor(r, normText, r.kind === 'local') : null; });
    const maps = {};
    ['ollama', 'gemini'].forEach(k => { if (all[k].ok) maps[k] = toMap(all[k], pageData, normText); });
    return { results: all, maps, title: pageData.title, url: pageData.url, when: new Date().toISOString(),
      agreement: ollama.ok && gemini.ok ? agree(ollama.concepts, gemini.concepts) : null,
      verdict: verdict(ollama, gemini) };
  }

  function toMarkdown(c) {
    const { local, ollama, gemini } = c.results;
    const f = (r, k, suffix = '') => (!r.ok ? 'failed' : r.metrics[k] === null ? 'n/a' : r.metrics[k] + suffix);
    const t = r => (!r.ok ? 'failed' : r.kind === 'local' ? '<0.1 s' : secs(r.ms) + ' s');
    const rows = [
      ['Time', t(local), t(ollama), t(gemini)],
      ['Concepts', f(local, 'count'), f(ollama, 'count'), f(gemini, 'count')],
      ['Concepts found on the page', f(local, 'groundedPct', '%'), f(ollama, 'groundedPct', '%'), f(gemini, 'groundedPct', '%')],
      ['Quotes copied word for word', f(local, 'quotePct', '%'), f(ollama, 'quotePct', '%'), f(gemini, 'quotePct', '%')],
      ['Links between concepts', f(local, 'links'), f(ollama, 'links'), f(gemini, 'links')],
      ['Reliability score', f(local, 'reliability'), f(ollama, 'reliability'), f(gemini, 'reliability')]
    ];
    let md = '# ConceptLens model comparison\n\nPage: ' + c.title + ' (' + c.url + ')\n\nDate: ' + c.when + '\n\n';
    md += '| Measure | Keyword baseline | ' + niceName(ollama) + ' | ' + niceName(gemini) + ' |\n| --- | --- | --- | --- |\n';
    rows.forEach(r => { md += '| ' + r.join(' | ') + ' |\n'; });
    if (!ollama.ok) md += '\nOllama error: ' + ollama.error + '\n';
    if (!gemini.ok) md += '\nGemini error: ' + gemini.error + '\n';
    if (c.agreement) {
      const a = c.agreement;
      md += '\n## Agreement\n\n' + a.shared.length + ' shared concepts, overlap ' + Math.round(100 * a.jaccard) + '%.\n\n';
      md += '- Shared: ' + (a.shared.map(s => s.a.label).join(', ') || 'none') + '\n';
      md += '- Only Ollama: ' + (a.onlyA.map(x => x.label).join(', ') || 'none') + '\n';
      md += '- Only Gemini: ' + (a.onlyB.map(x => x.label).join(', ') || 'none') + '\n';
    }
    md += '\n## Verdict\n\n' + c.verdict + '\n\nHow the scores work: "found on the page" is the share of concept labels that appear in the page text; "quotes copied word for word" is the share of quotes that appear in the page text exactly; the reliability score is the average of those two.\n';
    return md;
  }


  // ---------- baseline task set + benchmark ----------
  const mk = (title, paras) => ({ title, url: 'sample://' + norm(title).replace(/ /g, '-'),
    blocks: paras.map((t, i) => ({ id: 'cl-' + i, text: t, heading: '' })) });
  const SAMPLE_TASKS = [
    mk('How LLM streaming works', [
      'Streaming lets a language model send its reply piece by piece, so the user sees the first words while the rest is still being generated.',
      'Most APIs stream over server-sent events, where the server keeps one HTTP connection open and pushes small chunks of text as they are produced.',
      'The time to first token measures how long the user waits before anything appears, and it matters more for a chat window than the total time.',
      'A client must join the chunks in order, because a single chunk may contain only part of a word or part of a JSON object.',
      'If the connection drops halfway, the client keeps the text it already has and can decide whether to show it or ask the model again.']),
    mk('Structured output and JSON schemas', [
      'Structured output asks a language model to answer in a fixed format, such as JSON, so that a program can read the reply without guessing.',
      'A JSON schema describes the allowed fields, their types and any limits, for example that a list must have between five and fifteen items.',
      'Even when a model is told to follow a schema, it can still return text around the JSON, miss a field or cut the answer off.',
      'For this reason every reply should be validated, and when validation fails the program can retry once and include the error message in the new request.',
      'The valid-JSON rate counts how often a model passes validation on its first try, and it is a useful measure of how dependable a model is.']),
    mk('Tokens and context windows', [
      'A language model reads and writes tokens, which are small pieces of text such as a whole short word or part of a longer word.',
      'The context window is the maximum number of tokens the model can handle at once, and it includes both the prompt and the reply.',
      'If the prompt is too long the model forgets the beginning, so a long web page must be shortened before it is sent.',
      'Cloud providers charge by the number of input and output tokens, while a model running on your own computer has no per-token price.',
      'Output tokens usually cost more than input tokens because the model must generate them one at a time.']),
    mk('How AI agents use tools', [
      'An AI agent is a program that lets a language model decide which action to take next instead of only answering a question.',
      'The agent gives the model a list of tools, such as a web search, a calculator or a file reader, each with a short description.',
      'When the model asks to call a tool, the program runs it and sends the result back so the model can continue reasoning.',
      'This loop of thinking, acting and observing repeats until the model decides it has enough information to give a final answer.',
      'Careful agents limit what each tool can do and ask the user before any action that cannot be undone.']),
    mk('Running models locally with Ollama', [
      'Ollama is a program that downloads open language models and runs them on your own computer, with no data sent to a cloud service.',
      'A small model with one billion parameters fits in a few gigabytes of memory, while larger models need more memory and run more slowly.',
      'The first request after starting is slower because Ollama has to load the model into memory before it can answer.',
      'Local models are private and free to use, but they are usually less accurate and less consistent than large cloud models such as Gemini.',
      'Ollama offers a local web API, so browser extensions and other programs can send prompts to the model and read the streamed reply.'])
  ];

  const mean = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
  const pct = (n, d) => d ? Math.round(100 * n / d) : 0;
  const money = (x, kind) => x === 0 ? (kind === 'ollama' ? '$0 (local)' : '$0') : (x < 0.0001 ? '<$0.0001' : '$' + x.toFixed(4));
  const SUCCESS_MIN = 70;

  // Runs every task on both models (the two models run side by side, tasks one after another).
  async function runBenchmark(cfg, tasks, hooks) {
    hooks = hooks || {};
    const rows = [];
    for (let i = 0; i < tasks.length; i++) {
      if (hooks.cancelled && hooks.cancelled()) break;
      const task = tasks[i];
      const prompt = buildPrompt(pageText(task.blocks));
      const normText = pad(norm(task.blocks.map(b => b.text).join(' ')));
      if (hooks.onTask) hooks.onTask(i, tasks.length, task.title);
      const [o, g] = await Promise.all([runModel('ollama', cfg, prompt, hooks), runModel('gemini', cfg, prompt, hooks)]);
      [o, g].forEach(r => {
        r.metrics = r.ok ? metricsFor(r, normText, false) : null;
        r.success = !!(r.ok && r.metrics.reliability >= SUCCESS_MIN);
        rows.push({ task: task.title, result: r });
      });
      if (hooks.onRow) hooks.onRow(i, o, g);
    }
    return { rows, summary: summarize(rows, cfg), when: new Date().toISOString(), tasks: tasks.length };
  }

  function summarize(rows, cfg) {
    const out = {};
    ['ollama', 'gemini'].forEach(kind => {
      const rs = rows.filter(r => r.result.kind === kind).map(r => r.result);
      const okRs = rs.filter(r => r.ok);
      out[kind] = {
        model: (rs[rs.length - 1] || {}).model || (kind === 'ollama' ? cfg.ollamaModel : cfg.geminiModel), runs: rs.length,
        success: pct(rs.filter(r => r.success).length, rs.length),
        validFirst: pct(rs.filter(r => r.firstValid).length, rs.length),
        validFinal: pct(okRs.length, rs.length),
        retried: rs.filter(r => r.retried).length,
        latencyS: mean(okRs.map(r => r.ms / 1000)), ttftS: mean(rs.filter(r => r.ttft != null).map(r => r.ttft / 1000)),
        reliability: mean(okRs.map(r => r.metrics.reliability)),
        inTok: rs.reduce((a, r) => a + r.inTok, 0), outTok: rs.reduce((a, r) => a + r.outTok, 0),
        cost: rs.reduce((a, r) => a + r.cost, 0), errors: [...new Set(rs.filter(r => !r.ok).map(r => r.error))]
      };
    });
    return out;
  }

  function benchmarkMarkdown(b, cfg) {
    const s = b.summary, O = s.ollama, G = s.gemini;
    const f1 = x => x === null ? 'n/a' : x.toFixed(1);
    let md = '# ConceptLens model benchmark\n\nDate: ' + b.when + '\n\nTask set: ' + b.tasks + ' short articles (same prompt and same JSON schema for both models). Every reply is streamed, checked against the schema, and retried once with the error message if invalid.\n\n';
    md += '## Summary\n\n| Measure | Ollama (' + O.model + ') | Gemini (' + G.model + ') |\n| --- | --- | --- |\n';
    const rowS = (n, a, g) => { md += '| ' + n + ' | ' + a + ' | ' + g + ' |\n'; };
    rowS('Tasks run', O.runs, G.runs);
    rowS('Success rate (valid JSON and at least ' + SUCCESS_MIN + ' reliability)', O.success + '%', G.success + '%');
    rowS('Valid JSON on first try', O.validFirst + '%', G.validFirst + '%');
    rowS('Valid JSON after one retry', O.validFinal + '%', G.validFinal + '%');
    rowS('Replies that needed the retry', O.retried, G.retried);
    rowS('Average latency (s, whole answer)', f1(O.latencyS), f1(G.latencyS));
    rowS('Average time to first token (s)', f1(O.ttftS), f1(G.ttftS));
    rowS('Average reliability (0-100)', O.reliability === null ? 'n/a' : Math.round(O.reliability), G.reliability === null ? 'n/a' : Math.round(G.reliability));
    rowS('Tokens in / out', O.inTok + ' / ' + O.outTok, G.inTok + ' / ' + G.outTok);
    rowS('Cost', money(O.cost, 'ollama'), money(G.cost, 'gemini') + ' at $' + (cfg.priceIn || 0) + ' in / $' + (cfg.priceOut || 0) + ' out per 1M tokens');
    md += '\n## Per task\n\n| Task | Model | Success | Valid 1st try | Retry used | Latency (s) | Reliability | Cost |\n| --- | --- | --- | --- | --- | --- | --- | --- |\n';
    b.rows.forEach(({ task, result: r }) => {
      md += '| ' + task + ' | ' + (r.kind === 'ollama' ? 'Ollama' : 'Gemini') + ' | ' + (r.success ? 'yes' : 'no') + ' | ' + (r.firstValid ? 'yes' : 'no') + ' | ' + (r.retried ? 'yes' : 'no') +
        ' | ' + (r.ok ? (r.ms / 1000).toFixed(1) : 'failed') + ' | ' + (r.ok ? r.metrics.reliability : '-') + ' | ' + money(r.cost, r.kind) + ' |\n';
    });
    const errs = [].concat(O.errors.map(e => 'Ollama: ' + e), G.errors.map(e => 'Gemini: ' + e));
    if (errs.length) md += '\n## Errors seen\n\n' + errs.map(e => '- ' + e).join('\n') + '\n';
    md += '\n## How to read this\n\n- Reliability = average of "concept found on the page" % and "quote copied word for word" % (checked against the article text, no AI judge).\n- Success = the final reply passed the schema and reliability was at least ' + SUCCESS_MIN + '.\n- Cost for Gemini = tokens used x the price per 1M tokens shown above (check the current price on the Gemini pricing page; the free tier costs nothing). Ollama runs on this computer, so it has no per-token cost.\n';
    return md;
  }

  const api = { SAMPLE_TASKS, runBenchmark, benchmarkMarkdown, summarize, validateReply, DEFAULTS, norm, labelMatch, parseConcepts, pageText, buildPrompt, callOllama, callGemini, listModels, runModel,
    pickGemini, metricsFor, agree, toMap, evaluateAll, verdict, toMarkdown, niceName, inText, quoteInText };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.Compare = api;
})(typeof self !== 'undefined' ? self : globalThis);
