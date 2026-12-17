ConceptLens AI v0.4.0 - Ollama vs Gemini (assignment version)

Install: chrome://extensions > Developer mode > Load unpacked > this folder.
Setup: run Ollama with a model (ollama pull llama3.2). In the side panel open Model settings, paste your Gemini key,
click Detect models.

What it does (maps to the assignment):
- Connected to Gemini Flash and to a local Ollama model.
- Streaming: both answers appear live while they arrive.
- Structured output: both models are given a JSON schema. Every reply is validated against it. If validation
  fails, the model is asked once more and the exact error message is included. A second failure is reported as failed.
- Benchmark: a built-in task set of 5 short articles on this course's topics (streaming, JSON schemas, tokens, agents, Ollama) (plus optional current page) is run on both models.
  The table records success, valid-JSON rate (first try and after retry), latency, time to first token, tokens and cost.
  Export results table (Markdown) goes into your repository.
- Quality checks need no AI judge: concepts and quotes are checked against the page text.
