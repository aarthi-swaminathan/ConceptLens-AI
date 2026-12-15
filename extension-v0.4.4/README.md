# ConceptLens v0.4.4: Ollama vs Gemini comparison

A self-contained copy of the extension with the model-comparison features. It sits in its own folder, so the root files of this repository are untouched.

Load it in Chrome: `chrome://extensions` > Developer mode > Load unpacked > pick this `extension-v0.4.4` folder.

[Live v0.4.6 comparison on the Sonnet article](../reports/model-comparison-2026-12-15/README.md) includes the setup, two exported reports, and a screen recording.

## What is in it
- Streaming for both models (Gemini over server-sent events, Ollama over NDJSON), shown live in the side panel.
- A strict JSON schema. Every reply is validated; if it fails, the model is asked once more and the exact error message is sent back.
- Benchmark section (default 3 tasks, light prompts for laptops, v0.4.5): 5 built-in course-topic articles (plus optional current page) run on both models. The table records success, valid-JSON rate (first try and after retry), latency, time to first token, tokens and cost. Export as Markdown.
- Quality is checked against the page text (concepts found, quotes copied word for word), not by an AI judge.
- Ollama requests have the browser `Origin` header removed (`rules.json`), which avoids the HTTP 403 without setting `OLLAMA_ORIGINS`.
- Gemini "busy" errors (HTTP 5xx) are retried with a short wait, then another Flash model is tried.

## Tests
`node tests/unit.js` runs 14 checks against stand-in Ollama and Gemini servers (schema, streaming, retry with error message, error handling, 503 fallback, benchmark). They test the extension logic, not the quality of the real models.

Put your own benchmark table (exported from the panel) next to this file as `results-table.md`.
