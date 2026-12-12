# ConceptLens AI

### Transform Webpages into Interactive Knowledge Maps

**EAG V4 | Session 2 Assignment | AI-Powered Chrome Extension**

## Overview

ConceptLens AI is a Chrome extension that transforms webpage content into interactive concept maps, helping users identify key ideas, understand relationships and navigate complex information more effectively.

The project goes beyond conventional AI summarization by integrating structured outputs, schema validation, real-time streaming, automatic retry mechanisms and multi-model benchmarking.

## Demo Video

[Watch ConceptLens AI – EAG V4 Session 2](https://youtu.be/RUyDFTY68W0)

## Problem Statement

Webpages often contain large amounts of information, making it difficult for readers to identify important concepts and understand how they are connected.

ConceptLens AI addresses this challenge by transforming unstructured webpage content into organized, interactive knowledge maps.

## Key Features

- Interactive concept map generation
- Automatic extraction of key concepts
- Relationship identification
- Source passage mapping
- Real-time LLM response streaming
- Structured JSON output
- Schema-based validation
- Automatic retry with validation feedback
- Human-in-the-loop review
- Local keyword-based fallback
- Multi-model performance benchmarking
- Downloadable validation reports

## Supported AI Providers

| Provider | Model |
|---|---|
| Google Gemini | Gemini 3.8 Flash |
| Google Gemini | Gemini 3.5 Flash-Lite |
| Ollama | Llama 3.2 |
| Chrome Built-in AI | Subject to browser availability |

## System Architecture

```mermaid
flowchart TD
    A[Webpage Content] --> B[Content Extraction]
    B --> C[Prompt and JSON Schema]
    C --> D[LLM Streaming Response]
    D --> E[JSON Parsing]
    E --> F[Schema Validation]
    F --> G{Valid Response?}
    G -->|Yes| H[Interactive Concept Map]
    G -->|No| I[Retry Once with Error Feedback]
    I --> J{Valid Response?}
    J -->|Yes| H
    J -->|No| K[Human Review]
    K --> L[Local Keyword Map]
```

## Structured Output and Validation

Every AI-generated response is expected to follow a predefined JSON schema containing:

- Title
- Concepts
- Source passage identifiers
- Concept explanations
- Relationships between concepts

The validation mechanism checks:

- JSON syntax
- Required fields
- Correct data types
- Permitted field lengths
- Duplicate concept labels
- Valid source passage identifiers
- Supported relationship types
- Valid relationship endpoints

If validation fails, the error is returned to the model for one automatic retry.

If the second attempt fails, the application requests human review and displays a local keyword-based concept map.

Schema validation ensures structural consistency but does not independently guarantee factual or semantic accuracy.

## EAG V4 Assignment Checklist

| Requirement | Implementation |
|---|---|
| Extend Session 1 application | Original ConceptLens extension |
| Connect real LLMs | Gemini, Ollama and Chrome AI |
| Streaming responses | SSE, NDJSON and promptStreaming |
| Structured JSON output | Predefined JSON schema |
| Response validation | Custom validation engine |
| Automatic retry | Maximum of two attempts |
| Human intervention | Validation log and fallback |
| Model benchmarking | Five baseline tasks |
| Results documentation | RESULTS.md |
| Video demonstration | YouTube demo |

## Benchmark Evaluation

The benchmark evaluates model integration using five baseline tasks:

1. Photosynthesis
2. Indian Monsoon
3. Neural Networks
4. Structured Outputs
5. Water Cycle

### Recorded Baseline Results

Date: 12 December 2026

| Metric | Gemini 3.8 Flash | Ollama Llama 3.2 |
|---|---|---|
| Tasks attempted | 5 | 5 |
| Successful tasks | 3 | 0 |
| Task success rate | 60% | 0% |
| Valid received replies | 100% (3/3) | N/A |
| Median successful latency | 31.75 seconds | N/A |
| Estimated paid-tier cost | $0.0193 | $0 |

### Benchmark Observations

- All three received Gemini responses passed validation.
- Two Gemini tasks encountered service or network errors.
- Ollama encountered HTTP 403 integration errors.
- The Ollama failure does not establish poor model performance.
- Integration fixes are documented in v0.4.3 and require a fresh benchmark to verify their effectiveness.

Detailed results are available in [RESULTS.md](RESULTS.md).

## Evaluation Metrics

- Task success rate
- First-attempt validation rate
- Valid JSON response rate
- End-to-end latency
- Time to first token
- Token consumption
- Estimated API cost

## Testing

Run the offline test suite using:

```bash
node tests/run-tests.js
```

The documented test suite contains 37 offline tests covering:

- JSON parsing
- Schema validation
- Incorrect data types
- Invalid field values
- Unexpected response text
- Automatic retry behaviour
- Gemini SSE streaming
- Ollama NDJSON streaming
- Cost calculations
- Benchmark summaries

## Installation

1. Clone or download this repository.

```bash
git clone https://github.com/aarthi-swaminathan/ConceptLens-AI.git
```

2. Open Google Chrome.
3. Navigate to `chrome://extensions`.
4. Enable Developer Mode.
5. Click Load Unpacked.
6. Select the ConceptLens AI folder.
7. Pin the extension to the Chrome toolbar.
8. Open a webpage and launch ConceptLens AI.

## Model Configuration

### Google Gemini

1. Obtain an API key from [Google AI Studio](https://aistudio.google.com/apikey).
2. Open ConceptLens Model Settings.
3. Select Gemini.
4. Enter the API key.
5. Select the model and save.

### Ollama

1. Install Ollama from [ollama.com](https://ollama.com).
2. Download the model:

```bash
ollama pull llama3.2
```

3. Keep Ollama running.
4. Select Ollama in Model Settings.
5. Configure the model and generate the concept map.

## Project Structure

| File / Directory | Purpose |
|---|---|
| schema.js | JSON schema and validation |
| ai.js | AI orchestration and retry logic |
| providers.js | LLM provider integrations |
| engine.js | Local keyword extraction |
| panel.html / panel.js | Extension user interface |
| bench.html | Benchmark interface |
| bench/ | Benchmark tasks and evaluation |
| tests/ | Automated offline tests |
| reports/ | Validation and execution reports |
| RESULTS.md | Recorded benchmark results |

## Privacy and Data Handling

- Gemini API keys are stored in Chrome local storage.
- API keys are sent to the corresponding Gemini API.
- Extracted webpage content may be transmitted to the selected AI provider for processing.
- Local keyword extraction provides an alternative when AI generation fails.

## Real-World Applications

- Educational content exploration
- Research and literature review
- Technical documentation
- Independent learning
- Knowledge organization
- Professional training
- Understanding complex articles

## Limitations and Future Enhancements

- Expand the benchmark with more diverse tasks.
- Verify integration fixes through fresh benchmark runs.
- Introduce semantic accuracy evaluation.
- Improve concept relationship accuracy.
- Optimize response latency and reliability.
- Introduce automated testing through GitHub Actions.
- Explore multimodal webpage understanding.
- Improve accessibility and concept map visualization.

## Key Learning Outcomes

This project demonstrates the practical application of:

- LLM integration
- Prompt engineering
- Structured outputs
- Schema validation
- Streaming responses
- Error handling
- Human-in-the-loop workflows
- AI performance evaluation
- Reliability engineering

## Project Vision

ConceptLens AI aims to bridge the gap between information
and understanding by making digital content more structured,
interactive and meaningful.

The objective is not simply to generate AI responses, but
to build AI-powered applications whose outputs can be
validated, evaluated and improved.

## Developed By

**Aarthi Swaminathan**

Mathematics Educator | AI Learner

**EAG V4 – School of AI**

---

*Turning information into understanding, one concept at a time.*
