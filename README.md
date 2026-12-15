# ConceptLens AI

**Turn any web page into a concept map, and compare how a local model (Ollama) and a cloud model (Gemini Flash) do the job.**

EAG V4, Session 2 assignment. A Chrome extension (Manifest V3) that opens in the side panel.

## What it does

1. Reads the text of the current page.
2. Asks a model for 5 to 7 key concepts. Each concept has a label, a sentence quoted from the page, and links to related concepts.
3. Draws the result as an interactive concept map (drag, zoom, click a node to see its source sentence, export JSON or SVG).
4. Runs the same task on **Ollama** and **Gemini** side by side and scores both.

## Assignment checklist

| # | Requirement | Where it is |
|---|---|---|
| 1 | Open the Session 1 extension | This is the Session 1 ConceptLens extension (`engine.js` keeps the original keyword map as a baseline). |
| 2 | Connect to Gemini Flash | `compare.js`, `callGemini`. Picks a Flash model your API key can use. |
| 3 | Streaming | Gemini over server-sent events, Ollama over NDJSON. Both answers appear live in the panel (`compare-ui.js`). |
| 4 | JSON that follows a schema, validated, retry once with the error | `compare.js`: `SCHEMA`, `validateReply`, `runModel`. Every reply is checked. If it fails, the model is asked once more and the exact error text is sent back. |
| 5 | Baseline task set on two models, with a results table | The Benchmark section of the panel. Table of results: [RESULTS.md](RESULTS.md). |
| 6 | YouTube video and results table in the repo | Results table: [RESULTS.md](RESULTS.md). Video: see below. |
| 7 | Optional LinkedIn or X post | Not part of the code. |

## Demo video

_Add the YouTube link here._

## Install

1. Clone this repository.
2. Open Chrome, go to `chrome://extensions`, turn on **Developer mode**.
3. Click **Load unpacked** and select the repository folder (the one containing `manifest.json`).
4. Open any web page and click the ConceptLens icon to open the side panel.

## Set up the two models

**Ollama (local)**
1. Install Ollama from ollama.com and pull a small model, for example `ollama pull qwen2.5:1.5b` or `ollama pull llama3.2:1b`.
2. Nothing else is needed. The extension removes the browser `Origin` header on requests to `localhost:11434` (`rules.json`), so the usual HTTP 403 does not occur.

**Gemini (cloud)**
1. Create an API key at aistudio.google.com/apikey.
2. In the panel open **Model settings**, paste the key, and click **Detect models**. The key is stored only in this browser (`chrome.storage.local`).
3. Check the price boxes (USD per 1M tokens) if you want an accurate cost figure.

## How the comparison is scored

Both models get the same prompt and the same JSON schema. Nothing is judged by another AI. Each reply is checked against the page text itself:

- **Valid JSON on first try:** the reply parsed and passed every schema rule without a retry.
- **Valid JSON after one retry:** the same, after the error message was sent back once.
- **Concepts found on the page / quotes copied word for word:** share of labels and quotes that really appear in the page text. Their average is the **reliability** score.
- **Success:** the final reply is valid and reliability is at least 70.
- **Latency, time to first token, tokens, cost:** measured. Ollama runs locally, so its cost is $0. Gemini cost is tokens times the price per 1M tokens set in Model settings.

Gemini "busy" errors (HTTP 5xx) and dropped connections are retried with a short wait, then other Flash models are tried. These retries do not count as the validation retry.

## Results

Full table and notes: [RESULTS.md](RESULTS.md). Raw exports from the extension are in [`results/`](results/).

Latest benchmark (6 tasks: 5 built-in course-topic articles and one live page, "ConceptLens AI"), run on 15 December 2026:

| Measure | Ollama (qwen2.5:1.5b) | Gemini (gemini-3.1-flash-lite) |
|---|---|---|
| Success rate | 83% (5 of 6) | 50% (3 of 6) |
| Valid JSON on first try | 100% of replies | 100% of the 3 replies received |
| Average latency | 28.4 s | 2.3 s |
| Average time to first token | 3.2 s | 1.4 s |
| Average reliability (0-100) | 75 | 100 |
| Cost | $0 (local) | $0.0028 at $0.30 in / $2.50 out per 1M tokens |

The three Gemini failures were all "Cannot reach the Gemini API" (the connection dropped), not bad answers. Where Gemini answered, it was faster and more reliable than the small local model. From version 0.4.7 dropped connections are retried, so the table should be re-run to replace this one.

## Tests

```bash
node tests/unit.js
```

15 groups of checks run against stand-in Ollama and Gemini servers: strict schema validation, streaming, retry with the error message, error handling, Gemini busy/dropped-connection handling, model detection, and the benchmark table. They test the extension's logic, not the quality of the real models.

## Files

| File | Purpose |
|---|---|
| `manifest.json`, `rules.json`, `background.js` | Extension setup, Ollama header rule, side panel |
| `panel.html`, `panel.js`, `style.css` | Side panel and concept map drawing |
| `engine.js` | Original keyword-based concept map (the baseline) |
| `compare.js` | Model calls, streaming, schema, validation, retry, scoring, benchmark |
| `compare-ui.js` | Comparison and benchmark screens, live output, exports |
| `tests/unit.js` | Offline tests |
| `results/` | Exported results from real runs |

## Limits

- The task set is small (5 short articles plus the current page) and each task was run once, so results show a trend, not a statistical result.
- A tiny local model can produce invalid JSON or loop. That is why the schema has hard size limits.
- Page text is sent to Gemini. Ollama keeps it on your computer.

An earlier build of this project is kept on the branch `legacy-session2-build`.
