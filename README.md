# ConceptLens AI

A Chrome extension that turns any web page into an interactive concept map.
**v0.4** connects it to **Gemini Flash** (or **Ollama** / Chrome's built-in AI), **streams** the reply as it arrives, and makes the model return **JSON that follows a schema**. Every reply is validated, and a failed reply is retried **once** with the error message.

## Assignment checklist

| # | Requirement | Where |
|---|---|---|
| 1 | Session 1 Chrome extension | ConceptLens (local keyword concept maps) |
| 2 | Connect to Gemini Flash / free LLMs / Ollama | `providers.js`: Gemini API (`gemini-3.8-flash`, `gemini-3.5-flash-lite`), Ollama (`/api/chat`), Chrome built-in |
| 3 | Streaming | Gemini `streamGenerateContent?alt=sse`, Ollama NDJSON stream, Chrome `promptStreaming`; the panel shows the JSON arriving live |
| 4 | JSON that follows a schema, validate every reply, retry once | `schema.js` (schema + validator), `ai.js` (`runValidatedLoop`, `MAX_TRIES = 2`) |
| 5 | Baseline task set on two models, table of success, valid-JSON rate, latency, cost | `bench.html` → [RESULTS.md](RESULTS.md) |
| 6 | Video + results table in repo | YouTube link below · [RESULTS.md](RESULTS.md) |

**Demo video:** _add your YouTube link here_

## How the structured-output loop works

```
1. Send the prompt + JSON schema  ──►  model streams its reply (shown live)
2. Parse the reply as JSON         ──►  any text before/after the JSON = rejected
3. Validate every field            ──►  types, lengths, allowed relation types,
                                        no duplicate labels, source passage must exist,
                                        relations must join real concepts
4. Failed? send the error back and ask again — once
5. Still failed? hand it to a person: "⚠ Needs your review" + validation log,
   and the local keyword map is shown instead
```

The schema (`schema.js`):

```json
{
  "title": "string (2–120)",
  "concepts": [ { "label": "string (2–60)", "source_block": "cl-<n>", "why": "string (5–200)" } ],
  "relations": [ { "from": "<concept label>", "to": "<concept label>",
                   "type": "is part of | is a type of | causes | depends on | contrasts with | related to" } ]
}
```

## Install

1. `chrome://extensions` → turn on **Developer mode** → **Load unpacked** → choose this folder.
2. Pin ConceptLens, open any article, click the icon.
3. Open **Model settings**:
   - **Gemini**: get a free API key at [aistudio.google.com](https://aistudio.google.com/apikey), paste it, keep model `gemini-3.8-flash`, **Save**.
   - **Ollama** (optional): install from ollama.com, run `ollama pull llama3.2`, choose *Ollama*, model `llama3.2`.
4. Click **Generate concept map**.

The API key is stored only in `chrome.storage.local` and is sent only to Google's Gemini API.

## Benchmark (requirement 5)

Settings → **Open benchmark**. It runs the 5-task baseline set (`bench/tasks.js`: photosynthesis, Indian monsoon, neural networks, structured outputs, water cycle) on **Model A** and **Model B**, then lets you download `RESULTS.md`, `results.csv` and raw JSON. Commit `RESULTS.md` here.

Metrics:
- **Success**: the task ended with a schema-valid reply (first try or the one retry)
- **First-try valid**: valid on the first reply
- **Valid-JSON rate**: share of *all* replies (incl. retries) that parsed as pure JSON and passed the schema
- **Latency**: first prompt sent → final validated reply (incl. retry); TTFT = time to first streamed token
- **Cost**: tokens × paid-tier list price ([Gemini pricing](https://aistudio.google.com/docs/pricing), Dec 2026). Free tier and Ollama = $0.

## Tests

```
node tests/run-tests.js
```
37 tests, no network: the lesson's four cases (extra text, wrong type, bad value, valid), retry-once behaviour, Gemini SSE and Ollama NDJSON streaming parsers, cost maths, benchmark summary.

## Files

| File | Purpose |
|---|---|
| `schema.js` | JSON schema, `parseReply`, `validateConceptMap` |
| `ai.js` | Prompt, validated loop with one retry, reply → map |
| `providers.js` | Gemini / Ollama / Chrome built-in, all streaming; prices |
| `engine.js` | Original local keyword engine (Session 1) |
| `panel.html/js` | Side panel UI, settings, live stream view |
| `bench.html`, `bench/` | Two-model benchmark and results export |
| `tests/run-tests.js` | Offline tests |
