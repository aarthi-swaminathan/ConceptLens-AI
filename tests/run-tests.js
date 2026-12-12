// node tests/run-tests.js  — no network, fake models and fake HTTP streams.
const path = require('path');
const root = path.join(__dirname, '..');
Object.assign(global, require(path.join(root, 'schema.js')));
Object.assign(global, require(path.join(root, 'providers.js')));
Object.assign(global, require(path.join(root, 'ai.js')));
Object.assign(global, require(path.join(root, 'bench/tasks.js')));
Object.assign(global, require(path.join(root, 'bench/benchcore.js')));

let pass = 0, fail = 0;
const check = (name, cond, extra = '') => { if (cond) { pass++; console.log('  PASS', name); } else { fail++; console.log('  FAIL', name, extra); } };

const ids = ['cl-0', 'cl-1', 'cl-2', 'cl-3'];
const valid = {
  title: 'Structured outputs',
  concepts: [
    { label: 'JSON', source_block: 'cl-0', why: 'JSON is the format agents exchange.' },
    { label: 'Schema', source_block: 'cl-1', why: 'The schema defines the allowed fields.' },
    { label: 'Validation', source_block: 'cl-2', why: 'Every reply is checked before use.' }
  ],
  relations: [{ from: 'Schema', to: 'Validation', type: 'depends on' }]
};
const V = JSON.stringify(valid);
const clone = () => JSON.parse(V);

// A fake fetch Response whose body streams the given text in small pieces.
function streamResponse(text, status = 200) {
  const bytes = new TextEncoder().encode(text); let i = 0;
  return { ok: status < 400, status, statusText: 'x', json: async () => JSON.parse(text),
    body: { getReader: () => ({ read: async () => i >= bytes.length ? { done: true } : { done: false, value: bytes.slice(i, i += 7) } }) } };
}
const sse = (pieces, usage) => pieces.map((p, k) => 'data: ' + JSON.stringify({ candidates: [{ content: { parts: [{ text: p }] } }], ...(k === pieces.length - 1 ? { usageMetadata: usage } : {}) }) + '\r\n\r\n').join('');
const ndjson = (pieces, usage) => pieces.map(p => JSON.stringify({ message: { content: p }, done: false })).join('\n') + '\n' + JSON.stringify({ done: true, ...usage }) + '\n';
const chunks = (s, n = 3) => { const out = []; const k = Math.ceil(s.length / n); for (let i = 0; i < s.length; i += k) out.push(s.slice(i, i + k)); return out; };

(async () => {
  console.log('Schema checks (lesson buttons)');
  check('Extra text rejected', /not pure JSON/.test(parseReply('Sure! Here is the data: ' + V).error));
  const wt = clone(); wt.concepts[0].label = 42;
  check('Wrong type rejected', validateConceptMap(wt, ids).some(e => e.startsWith('Wrong type')));
  const bv = clone(); bv.relations[0].type = 'loves';
  check('Bad value rejected', validateConceptMap(bv, ids).some(e => e.startsWith('Bad value')));
  check('Valid passes', parseReply(V).ok && validateConceptMap(valid, ids).length === 0);
  const inv = clone(); inv.concepts[0].source_block = 'cl-99';
  check('Invented source rejected', validateConceptMap(inv, ids).some(e => /not one of the passages/.test(e)));

  console.log('Loop: retry ONCE');
  check('MAX_TRIES is 2 (first try + one retry)', MAX_TRIES === 2);
  let sent = [];
  const fake = replies => async (messages, schema, onChunk) => { sent.push({ messages: messages.map(m => ({ ...m })), schema }); const t = replies.shift(); for (const c of chunks(t)) onChunk && onChunk(c); return { text: t, usage: { input: 100, output: 50 }, ttftMs: 5 }; };
  let r = await runValidatedLoop(fake(['Sure! ' + V, V]), 'P', ids);
  check('Retry with error then accept', r.ok && r.attempts.length === 2);
  check('Retry conversation includes model reply and error', sent[1].messages.length === 3 && sent[1].messages[1].role === 'assistant' && /not pure JSON/.test(sent[1].messages[2].content));
  check('Schema sent on every call', sent.every(x => x.schema === CONCEPT_MAP_SCHEMA));
  sent = [];
  r = await runValidatedLoop(fake(['bad', 'still bad', V]), 'P', ids);
  check('Stops after one retry (2 calls) and hands to person', !r.ok && r.attempts.length === 2 && sent.length === 2);
  r = await runValidatedLoop(async () => { throw new Error('401 API key not valid'); }, 'P', ids);
  check('Auth error not retried', !r.ok && r.attempts.length === 1 && /401/.test(r.attempts[0].errors[0]));
  const streamed = [];
  await runValidatedLoop(fake([V]), 'P', ids, s => s.phase === 'streaming' && streamed.push(s.text));
  check('Streaming chunks reach the UI', streamed.length >= 3);

  console.log('Gemini provider (SSE streaming)');
  let calls = [];
  const gemFetch = async (url, opts) => { calls.push({ url, body: JSON.parse(opts.body), headers: opts.headers }); return streamResponse(sse(chunks(V, 4), { promptTokenCount: 812, candidatesTokenCount: 140, thoughtsTokenCount: 60 })); };
  const gem = makeProvider({ provider: 'gemini', model: 'gemini-3.8-flash', apiKey: 'TEST' }, { fetchFn: gemFetch });
  const pieces = [];
  let out = await gem([{ role: 'user', content: 'hi' }, { role: 'assistant', content: 'x' }, { role: 'user', content: 'fix' }], CONCEPT_MAP_SCHEMA, t => pieces.push(t));
  check('Gemini streamed text reassembled', out.text === V);
  check('Gemini onChunk fired several times', pieces.length >= 3);
  check('Gemini tokens incl. thinking', out.usage.input === 812 && out.usage.output === 200);
  check('Gemini uses streamGenerateContent?alt=sse', /gemini-3\.8-flash:streamGenerateContent\?alt=sse$/.test(calls[0].url));
  check('Gemini key in header, not URL', calls[0].headers['x-goog-api-key'] === 'TEST' && !/key=/.test(calls[0].url));
  check('Gemini sends JSON schema', calls[0].body.generationConfig.responseFormat.text.mimeType === 'APPLICATION_JSON' && calls[0].body.generationConfig.responseFormat.text.schema.required.includes('concepts'));
  check('Gemini roles mapped (assistant->model)', calls[0].body.contents[1].role === 'model');
  check('Complex keywords stripped for Gemini', !/minLength|maxItems|minItems|additionalProperties/.test(JSON.stringify(calls[0].body)));
  check('Simple Gemini schema keeps enum', JSON.stringify(calls[0].body).includes('contrasts with'));
  calls = [];
  const tooComplex = async (url, opts) => { const b = JSON.parse(opts.body); calls.push(b); const sch = JSON.stringify(b.generationConfig); return sch.includes('"enum"') ? streamResponse('{"error":{"message":"The specified schema produces a constraint that has too many states for serving."}}', 400) : streamResponse(sse([V], { promptTokenCount: 1, candidatesTokenCount: 1 })); };
  const tc = makeProvider({ provider: 'gemini', model: 'm', apiKey: 'k' }, { fetchFn: tooComplex });
  out = await tc([{ role: 'user', content: 'x' }], CONCEPT_MAP_SCHEMA);
  check('"Too many states" -> falls back to minimal schema', out.text === V && calls.length === 3 && !JSON.stringify(calls[2]).includes('"enum"'));
  calls = [];
  await tc([{ role: 'user', content: 'x' }], CONCEPT_MAP_SCHEMA);
  check('Remembers working schema on next call (1 request)', calls.length === 1);
  calls = [];
  let n = 0;
  const gemFallback = async (url, opts) => { calls.push(JSON.parse(opts.body)); return n++ === 0 ? streamResponse('{"error":{"message":"Unknown name responseFormat"}}', 400) : streamResponse(sse([V], { promptTokenCount: 1, candidatesTokenCount: 1 })); };
  out = await makeProvider({ provider: 'gemini', model: 'm', apiKey: 'k' }, { fetchFn: gemFallback })([{ role: 'user', content: 'x' }], CONCEPT_MAP_SCHEMA);
  check('Falls back to responseJsonSchema on 400', out.text === V && calls[1].generationConfig.responseMimeType === 'application/json');
  const gemErr = async () => streamResponse('{"error":{"message":"API key not valid"}}', 403);
  let msg = ''; try { await makeProvider({ provider: 'gemini', model: 'm', apiKey: 'k' }, { fetchFn: gemErr })([{ role: 'user', content: 'x' }], {}); } catch (e) { msg = e.message; }
  check('Gemini API error message surfaced', msg === 'API key not valid');
  msg = ''; try { await makeProvider({ provider: 'gemini', model: 'm', apiKey: '' })([], {}); } catch (e) { msg = e.message; }
  check('Missing key gives clear message', /Add your Gemini API key/.test(msg));

  console.log('Transient errors');
  setTransientWait(1);
  calls = []; let k503 = 0;
  const busy = async (url, opts) => { calls.push(1); return k503++ === 0 ? streamResponse('{"error":{"message":"This model is currently experiencing high demand."}}', 503) : streamResponse(sse([V], { promptTokenCount: 1, candidatesTokenCount: 1 })); };
  out = await makeProvider({ provider: 'gemini', model: 'm', apiKey: 'k' }, { fetchFn: busy })([{ role: 'user', content: 'x' }], CONCEPT_MAP_SCHEMA);
  check('503 high demand -> waits and resends once', out.text === V && calls.length === 2);
  let kn = 0;
  out = await makeProvider({ provider: 'gemini', model: 'm', apiKey: 'k' }, { fetchFn: async () => { if (kn++ === 0) throw new TypeError('network error'); return streamResponse(sse([V], { promptTokenCount: 1, candidatesTokenCount: 1 })); } })([{ role: 'user', content: 'x' }], CONCEPT_MAP_SCHEMA);
  check('Network drop -> resends once', out.text === V);
  msg = ''; try { await makeProvider({ provider: 'gemini', model: 'm', apiKey: 'k' }, { fetchFn: async () => streamResponse('{"error":{"message":"still busy"}}', 503) })([{ role: 'user', content: 'x' }], CONCEPT_MAP_SCHEMA); } catch (e) { msg = e.message; }
  check('Still busy after resend -> clear error', msg === 'still busy');

  console.log('Ollama provider (NDJSON streaming)');
  calls = [];
  const olFetch = async (url, opts) => { calls.push({ url, body: JSON.parse(opts.body) }); return streamResponse(ndjson(chunks(V, 5), { prompt_eval_count: 700, eval_count: 180 })); };
  out = await makeProvider({ provider: 'ollama', model: 'llama3.2', ollamaUrl: 'http://localhost:11434/' }, { fetchFn: olFetch })([{ role: 'user', content: 'x' }], CONCEPT_MAP_SCHEMA);
  check('Ollama streamed text reassembled', out.text === V);
  check('Ollama tokens counted', out.usage.input === 700 && out.usage.output === 180);
  check('Ollama /api/chat with format schema + stream', calls[0].url === 'http://localhost:11434/api/chat' && calls[0].body.stream === true && calls[0].body.format.type === 'object');
  msg = ''; try { await makeProvider({ provider: 'ollama', model: 'x' }, { fetchFn: async () => { throw new TypeError('Failed to fetch'); } })([{ role: 'user', content: 'x' }], {}); } catch (e) { msg = e.message; }
  check('Ollama not running -> clear message', /Is it running/.test(msg));
  msg = ''; try { await makeProvider({ provider: 'ollama', model: 'x' }, { fetchFn: async () => streamResponse('', 403) })([{ role: 'user', content: 'x' }], {}); } catch (e) { msg = e.message; }
  check('Ollama 403 -> explains the fix', /OLLAMA_ORIGINS/.test(msg));
  const rules = require(path.join(root, 'ollama_rules.json')); const man = require(path.join(root, 'manifest.json'));
  check('Origin-removal rule matches localhost:11434', new RegExp(rules[0].condition.regexFilter).test('http://localhost:11434/api/chat') && rules[0].action.requestHeaders[0].header === 'origin');
  check('Manifest registers the rule', man.permissions.includes('declarativeNetRequest') && man.declarative_net_request.rule_resources[0].path === 'ollama_rules.json');

  console.log('Chrome built-in provider');
  const LM = { availability: async () => 'available', create: async () => ({ async *promptStreaming() { for (const c of chunks(V)) yield c; }, destroy() {} }) };
  out = await makeProvider({ provider: 'chrome' }, { LM })([{ role: 'user', content: 'x' }], CONCEPT_MAP_SCHEMA);
  check('Built-in promptStreaming reassembled', out.text === V);


  console.log('Unconstrained mode + run report');
  calls = [];
  const gemFree = async (url, opts) => { calls.push(JSON.parse(opts.body)); return streamResponse(sse(['```json\n' + V + '\n```'], { promptTokenCount: 10, candidatesTokenCount: 10 })); };
  const freeCall = makeProvider({ provider: 'gemini', model: 'gemini-3.5-flash-lite', apiKey: 'k' }, { fetchFn: gemFree });
  const data = { url: 'https://x', title: 'T', blocks: ids.map((id, i) => ({ id, text: 'Passage ' + i + ' about schemas and validation loops.' })) };
  let fr = await aiConceptMap(data, freeCall, null, { constrained: false });
  check('Unconstrained: no schema sent to Gemini', calls.every(b => !b.generationConfig));
  check('Unconstrained fenced reply -> real failure after 2 tries', !fr.ok && fr.attempts.length === 2 && /not pure JSON/.test(fr.attempts[1].errors[0]));
  const failRep = runReport(fr, { engine: 'Gemini · gemini-3.5-flash-lite (prompt only)', page: 'T', url: 'https://x' });
  check('Failure report says FAILURE and lists both tries', /FAILURE/.test(failRep) && /Try 1 — ❌ rejected/.test(failRep) && /Try 2 — ❌ rejected/.test(failRep) && /prompt only/.test(failRep));
  calls = [];
  const okCall = makeProvider({ provider: 'gemini', model: 'gemini-3.8-flash', apiKey: 'k' }, { fetchFn: async (u, o) => { calls.push(JSON.parse(o.body)); return streamResponse(sse([V], { promptTokenCount: 5, candidatesTokenCount: 5 })); } });
  const sr = await aiConceptMap(data, okCall, null);
  const okRep = runReport(sr, { engine: 'Gemini · gemini-3.8-flash', page: 'T' });
  check('Constrained: schema sent', !!calls[0].generationConfig.responseFormat);
  check('Success report says SUCCESS with accepted try', sr.ok && /SUCCESS/.test(okRep) && /Try 1 — ✅ accepted/.test(okRep));

  console.log('Cost');
  check('Flash cost from list price', Math.abs(costUSD('gemini-3.8-flash', { input: 1e6, output: 1e6 }) - 4.5) < 1e-9);
  check('Ollama/unknown cost is $0', costUSD('llama3.2', { input: 5000, output: 5000 }) === 0);

  console.log('Benchmark');
  check('Baseline set has 5 tasks with ids', BENCH_TASKS.length === 5 && BENCH_TASKS.every(t => t.blocks[0].id === 'cl-0'));
  const goodModel = async () => ({ text: V, usage: { input: 900, output: 200 }, ttftMs: 300 });
  let k = 0; const flakyModel = async () => ({ text: (k++ % 2 === 0) ? 'Sure! ' + V : V, usage: { input: 900, output: 200 }, ttftMs: 400 });
  // tasks use different passage ids? all start cl-0..cl-5, valid uses cl-0..cl-2 -> ok
  const rowsA = await runModel({ provider: 'gemini', model: 'gemini-3.8-flash' }, goodModel, BENCH_TASKS);
  const rowsB = await runModel({ provider: 'gemini', model: 'gemini-3.5-flash-lite' }, flakyModel, BENCH_TASKS);
  const sum = summarise([...rowsA, ...rowsB]);
  check('Two models summarised', sum.length === 2);
  check('Model A: 100% success, 100% valid JSON', sum[0].successPct === 100 && sum[0].validJsonPct === 100 && sum[0].firstTryPct === 100);
  check('Model B: success after retry, 50% valid-JSON rate', sum[1].successPct === 100 && sum[1].firstTryPct === 0 && sum[1].validJsonPct === 50 && sum[1].replies === 10);
  check('Cost summed', Math.abs(sum[0].costUSD - 5 * (900 * 0.75 + 200 * 3.75) / 1e6) < 1e-12);
  const md = toMarkdown(sum, [...rowsA, ...rowsB], { date: '2026-12-12' });
  check('Markdown table has header + 2 rows', md.includes('| Model | Success |') && md.includes('gemini-3.8-flash') && md.includes('gemini-3.5-flash-lite'));
  const csv = toCSV([...rowsA, ...rowsB]);
  check('CSV has 11 lines (header + 10)', csv.trim().split('\n').length === 11);

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
