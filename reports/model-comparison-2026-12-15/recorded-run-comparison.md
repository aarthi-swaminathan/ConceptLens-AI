# ConceptLens model comparison

Page: Sonnet (https://simple.wikipedia.org/wiki/Sonnet)

Date: 2026-12-15T14:08:18.586Z

| Measure | Keyword baseline | Ollama (qwen2.5:1.5b) | Gemini (gemini-3.1-flash-lite) |
| --- | --- | --- | --- |
| Time | <0.1 s | 51.1 s | 2.8 s |
| Concepts | 24 | 5 | 5 |
| Concepts found on the page | 92% | 40% | 100% |
| Quotes copied word for word | n/a | 0% | 100% |
| Links between concepts | 0 | 3 | 4 |
| Reliability score | 92 | 20 | 100 |

## Agreement

2 shared concepts, overlap 25%.

- Shared: Sonnet, Italian Sonnet (Petrarchan)
- Only Ollama: English Sonnet, Rhythm and Meter, Poetry
- Only Gemini: Sonnet sequences, Rhyme scheme, Volta

## Verdict

Gemini (gemini-3.1-flash-lite) was more reliable (100 vs 20, the share of concepts and quotes that really appear on the page). Gemini (gemini-3.1-flash-lite) was faster (2.8 s vs 51.1 s). This is one page and one run, so run it again to check the result is consistent.

How the scores work: "found on the page" is the share of concept labels that appear in the page text; "quotes copied word for word" is the share of quotes that appear in the page text exactly; the reliability score is the average of those two.
