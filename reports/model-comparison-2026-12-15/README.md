# ConceptLens v0.4.6 model comparison

Both successful runs used the [Sonnet article on Simple English Wikipedia](https://simple.wikipedia.org/wiki/Sonnet). Chrome ran the extension from the [v0.4.6 source](../../extension-v0.4.4/manifest.json) and Ollama served Qwen2.5 1.5B locally.

| Run | Ollama | Gemini | Reliability, Ollama / Gemini | Total time, Ollama / Gemini |
| --- | --- | --- | --- | --- |
| [Initial successful comparison](sonnet-model-comparison.md) | `qwen2.5:1.5b` | `gemini-flash-lite-latest` | 34 / 100 | 63.7 s / 2.3 s |
| [Recorded comparison](recorded-run-comparison.md) | `qwen2.5:1.5b` | `gemini-3.1-flash-lite` | 20 / 100 | 51.1 s / 2.8 s |

Both models passed JSON validation in each reported run. The reliability score averages the percentage of concept labels found in the article and the percentage of quotes matched to its text. These results describe two runs on one article.

[Watch or download the screen recording](conceptlens-demo.mp4). It shows model detection, the live comparison, the Gemini retry, and the results export.

The [v0.4.6 benchmark export](../../extension-v0.4.4/results-table.md) covers the five built-in articles and an optional project-page task using the same model pair as the recorded Sonnet run.

## Reproduce the recorded run

1. Start Ollama and run `ollama pull qwen2.5:1.5b` in a terminal.
2. Open `chrome://extensions`, turn on **Developer mode**, and use **Load unpacked** to select `extension-v0.4.4`. Its manifest version is 0.4.6.
3. Open the Sonnet article and click **ConceptLens**. In **Model settings**, use `http://localhost:11434` for Ollama, enter your Gemini API key, and click **Detect models**.
4. Select `qwen2.5:1.5b` and `gemini-3.1-flash-lite`. Click **Compare both models on this page**, then choose **Export comparison (Markdown)** after both finish.

## What changed during troubleshooting

The earlier Gemini selection returned a service error or fell back to a model that returned HTTP 404. Gemini Flash-Lite Latest completed the first successful comparison. It later returned HTTP 503 during recording, so the recorded successful run used Gemini 3.1 Flash-Lite.

The tested Llama 3.2 responses sometimes left required quotes empty or too short. The installed Qwen 3.5 4B was slow to respond on this machine. Installing Qwen2.5 1.5B gave a valid response on both successful runs.
