# ConceptLens model comparison

Page: Sonnet (https://simple.wikipedia.org/wiki/Sonnet)

Date: 2026-12-15T13:58:49.720Z

| Measure | Keyword baseline | Ollama (qwen2.5:1.5b) | Gemini (gemini-flash-lite-latest) |
| --- | --- | --- | --- |
| Time | <0.1 s | 63.7 s | 2.3 s |
| Concepts | 24 | 6 | 6 |
| Concepts found on the page | 92% | 67% | 100% |
| Quotes copied word for word | n/a | 0% | 100% |
| Links between concepts | 0 | 5 | 8 |
| Reliability score | 92 | 34 | 100 |

## Agreement

3 shared concepts, overlap 33%.

- Shared: Sonnet, Volta (Turn), Rhyme Scheme
- Only Ollama: Italian Sonnet (Petrarchan), English Sonnet, Rhythm
- Only Gemini: Petrarch, Sonnet sequences, William Shakespeare

## Verdict

Gemini (gemini-flash-lite-latest) was more reliable (100 vs 34, the share of concepts and quotes that really appear on the page). Gemini (gemini-flash-lite-latest) was faster (2.3 s vs 63.7 s). This is one page and one run, so run it again to check the result is consistent.

How the scores work: "found on the page" is the share of concept labels that appear in the page text; "quotes copied word for word" is the share of quotes that appear in the page text exactly; the reliability score is the average of those two.
