# ConceptLens benchmark results

Run on 15 December 2026 with ConceptLens v0.4.6 (exported from the extension). Raw file: [results/benchmark-2026-12-15-qwen2.5-1.5b-vs-gemini-3.1-flash-lite.md](results/benchmark-2026-12-15-qwen2.5-1.5b-vs-gemini-3.1-flash-lite.md).

Models: **Ollama qwen2.5:1.5b** (local, on a laptop CPU) and **Gemini gemini-3.1-flash-lite** (cloud).
Tasks: 5 built-in articles on course topics (streaming, JSON schemas, tokens, agents, Ollama) plus the live page "ConceptLens AI". Each task was run once per model.

| Measure | Ollama (qwen2.5:1.5b) | Gemini (gemini-3.1-flash-lite) |
|---|---|---|
| Tasks run | 6 | 6 |
| Success rate (valid JSON and reliability of at least 70) | 83% (5/6) | 50% (3/6) |
| Valid JSON on first try | 100% (6/6) | 50% (3/6): the other 3 got no reply |
| Valid JSON after one retry | 100% | 50% |
| Replies that needed the retry | 0 | 0 |
| Average latency | 28.4 s | 2.3 s |
| Average time to first token | 3.2 s | 1.4 s |
| Average reliability (0-100) | 75 | 100 |
| Tokens in / out | 2142 / 1455 | 1227 / 957 |
| Cost | $0 (local) | $0.0028 at $0.30 in / $2.50 out per 1M tokens |

## Per task

| Task | Model | Success | Valid 1st try | Latency (s) | Reliability |
|---|---|---|---|---|---|
| How LLM streaming works | Ollama | yes | yes | 34.4 | 80 |
| How LLM streaming works | Gemini | no | no | failed | - |
| Structured output and JSON schemas | Ollama | yes | yes | 27.6 | 80 |
| Structured output and JSON schemas | Gemini | yes | yes | 3.0 | 100 |
| Tokens and context windows | Ollama | yes | yes | 25.9 | 90 |
| Tokens and context windows | Gemini | no | no | failed | - |
| How AI agents use tools | Ollama | yes | yes | 26.6 | 70 |
| How AI agents use tools | Gemini | no | no | failed | - |
| Running models locally with Ollama | Ollama | yes | yes | 26.0 | 80 |
| Running models locally with Ollama | Gemini | yes | yes | 2.0 | 100 |
| Current page: ConceptLens AI | Ollama | no | yes | 29.9 | 50 |
| Current page: ConceptLens AI | Gemini | yes | yes | 1.9 | 100 |

## What the results show

- **Gemini is much faster** (about 2 s against about 28 s) and **more reliable** where it answered: every concept and quote it gave was found on the page (reliability 100).
- **Ollama is free and private** and returned valid JSON every time, but its concepts and quotes matched the page less well (reliability 75). One task fell below the success threshold.
- **The 50% Gemini success rate is a connection problem, not a quality problem.** All three Gemini failures were "Cannot reach the Gemini API. Check your internet connection." No Gemini reply was invalid. Version 0.4.7 retries dropped connections, so this table should be replaced by a fresh run.
- Retry-with-error was never needed in this run, so it was exercised only by the offline tests (`tests/unit.js`).

## One-page comparisons (same extension, single page)

Page: Simple English Wikipedia, "Sonnet".

| Measure | Ollama (qwen2.5:1.5b) | Gemini (gemini-3.1-flash-lite) |
|---|---|---|
| Time | 51.1 s | 2.8 s |
| Concepts found on the page | 40% | 100% |
| Quotes copied word for word | 0% | 100% |
| Reliability | 20 | 100 |

Raw exports: [results/page-comparison-sonnet-2026-12-15.md](results/page-comparison-sonnet-2026-12-15.md) and [results/page-comparison-sonnet-earlier-run.md](results/page-comparison-sonnet-earlier-run.md).

## How to read the scores

Reliability is the average of "concepts found on the page" and "quotes copied word for word", checked against the page text (no AI judge). Success needs a valid final reply and reliability of at least 70. Cost uses the price boxes in Model settings; check the current Gemini price for your model.
