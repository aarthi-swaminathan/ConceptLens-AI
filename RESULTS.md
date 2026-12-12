# ConceptLens benchmark results

> **Note (added when committing):** the Ollama row failed with `403 Forbidden` because Ollama blocks requests from Chrome extensions. That is a setup bug, not a model result; it is fixed in v0.4.3. The two Gemini failures were Google-side errors ("high demand" and a dropped connection); from v0.4.3 these are re-sent once automatically. A re-run will replace this table.

Run on 2026-12-12 · 5 baseline tasks per model · schema validation with one retry · schema sent to model: yes.

| Model | Success | First-try valid | Valid-JSON rate | Median latency | Median time to first token | Tokens (in / out) | Cost (paid-tier price) |
|---|---|---|---|---|---|---|---|
| Gemini · gemini-3.8-flash | 3/5 (60%) | 60% | 100% of 3 replies | 31.75 s | 35.98 s | 1170 / 4907 | $0.0193 |
| Ollama · llama3.2 | 0/5 (0%) | 0% | 0% of 0 replies | 0.01 s | 0.00 s | 0 / 0 | $0.00 |

**Definitions.** *Success*: the task ended with a reply that passed the schema (first try or the one retry). *First-try valid*: passed on the first reply. *Valid-JSON rate*: share of all replies (including retries) that parsed as pure JSON **and** passed every schema check. *Latency*: from sending the first prompt to the final validated reply, including any retry. *Cost*: tokens × the model's paid-tier list price; on the Gemini free tier and with Ollama the actual cost is $0.

## Per task

| Model | Task | Result | Tries | Latency | Tokens in/out | Concepts | Error |
|---|---|---|---|---|---|---|---|
| Gemini · gemini-3.8-flash | photosynthesis | ❌ failed | 1 | 10.69 s | 0/0 | 0 | Model error: This model is currently experiencing high demand. Spikes in demand are usuall |
| Gemini · gemini-3.8-flash | monsoon | ✅ valid | 1 | 63.20 s | 400/1498 | 7 |  |
| Gemini · gemini-3.8-flash | neural-networks | ❌ failed | 1 | 10.16 s | 0/0 | 0 | Model error: network error |
| Gemini · gemini-3.8-flash | structured-outputs | ✅ valid | 1 | 31.75 s | 398/1511 | 7 |  |
| Gemini · gemini-3.8-flash | water-cycle | ✅ valid | 1 | 37.61 s | 372/1898 | 9 |  |
| Ollama · llama3.2 | photosynthesis | ❌ failed | 1 | 0.01 s | 0/0 | 0 | Model error: 403 Forbidden |
| Ollama · llama3.2 | monsoon | ❌ failed | 1 | 0.01 s | 0/0 | 0 | Model error: 403 Forbidden |
| Ollama · llama3.2 | neural-networks | ❌ failed | 1 | 0.00 s | 0/0 | 0 | Model error: 403 Forbidden |
| Ollama · llama3.2 | structured-outputs | ❌ failed | 1 | 0.01 s | 0/0 | 0 | Model error: 403 Forbidden |
| Ollama · llama3.2 | water-cycle | ❌ failed | 1 | 0.00 s | 0/0 | 0 | Model error: 403 Forbidden |
