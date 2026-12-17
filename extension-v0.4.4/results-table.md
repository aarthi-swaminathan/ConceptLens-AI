# ConceptLens model benchmark

Date: 2026-12-15T14:34:27.208Z

Task set: 6 short articles (same prompt and same JSON schema for both models). Every reply is streamed, checked against the schema, and retried once with the error message if invalid.

## Summary

| Measure | Ollama (qwen2.5:1.5b) | Gemini (gemini-3.1-flash-lite) |
| --- | --- | --- |
| Tasks run | 6 | 6 |
| Success rate (valid JSON and at least 70 reliability) | 83% | 50% |
| Valid JSON on first try | 100% | 50% |
| Valid JSON after one retry | 100% | 50% |
| Replies that needed the retry | 0 | 0 |
| Average latency (s, whole answer) | 28.4 | 2.3 |
| Average time to first token (s) | 3.2 | 1.4 |
| Average reliability (0-100) | 75 | 100 |
| Tokens in / out | 2142 / 1455 | 1227 / 957 |
| Cost | $0 (local) | $0.0028 at $0.3 in / $2.5 out per 1M tokens |

## Per task

| Task | Model | Success | Valid 1st try | Retry used | Latency (s) | Reliability | Cost |
| --- | --- | --- | --- | --- | --- | --- | --- |
| How LLM streaming works | Ollama | yes | yes | no | 34.4 | 80 | $0 (local) |
| How LLM streaming works | Gemini | no | no | no | failed | - | $0 (local) |
| Structured output and JSON schemas | Ollama | yes | yes | no | 27.6 | 80 | $0 (local) |
| Structured output and JSON schemas | Gemini | yes | yes | no | 3.0 | 100 | $0.0008 |
| Tokens and context windows | Ollama | yes | yes | no | 25.9 | 90 | $0 (local) |
| Tokens and context windows | Gemini | no | no | no | failed | - | $0 (local) |
| How AI agents use tools | Ollama | yes | yes | no | 26.6 | 70 | $0 (local) |
| How AI agents use tools | Gemini | no | no | no | failed | - | $0 (local) |
| Running models locally with Ollama | Ollama | yes | yes | no | 26.0 | 80 | $0 (local) |
| Running models locally with Ollama | Gemini | yes | yes | no | 2.0 | 100 | $0.0008 |
| Current page: ConceptLens AI | Ollama | no | yes | no | 29.9 | 50 | $0 (local) |
| Current page: ConceptLens AI | Gemini | yes | yes | no | 1.9 | 100 | $0.0011 |

## Errors seen

- Gemini: Cannot reach the Gemini API. Check your internet connection.

## How to read this

- Reliability = average of "concept found on the page" % and "quote copied word for word" % (checked against the article text, no AI judge).
- Success = the final reply passed the schema and reliability was at least 70.
- Cost for Gemini = tokens used x the price per 1M tokens shown above (check the current price on the Gemini pricing page; the free tier costs nothing). Ollama runs on this computer, so it has no per-token cost.
