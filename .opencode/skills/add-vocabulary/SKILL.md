---
name: add-vocabulary
description: Use when the user asks to add new Polish words, sentences, phrases, or vocabulary/cards to the flashcard deck (vocab.csv). Knows the CSV format, auto-generates the Russian translation and pronunciation, and always asks which group/topic to file the entries under.
---

# Add Vocabulary

Add new Polish words/sentences to `vocab.csv` in the project root.

## File format

`vocab.csv` is semicolon-delimited (`;`), UTF-8, with a header row that must
remain the first line:

```
topic;front;transcription;back
```

Columns:
- `topic` — group name (e.g. `czasownik`). Empty means uncategorized (shown under "All" in the app).
- `front` — the Polish word or sentence (displayed as the answer after tapping "Show answer").
- `transcription` — Russian transliteration of the Polish pronunciation (shown only when the transcription toggle is on).
- `back` — Russian translation (displayed as the question).

## Workflow

1. Read `vocab.csv` and collect the existing groups: the distinct non-empty
   values of the `topic` column. Parse the CSV properly (honor quoted fields —
   do NOT trust naive line splitting, because some `front` values contain
   embedded newlines inside quotes).
2. Ask the user which group to file the entries under. Use the `question` tool,
   presenting the existing groups as options plus a way to name a new group.
3. For every Polish word/sentence provided, produce:
   - `back`: a natural Russian translation.
   - `transcription`: a Russian transliteration of the Polish pronunciation.
4. Append one row per entry to the END of `vocab.csv`, preserving all existing
   content and the header row exactly.

## CSV escaping

Delimiter is `;`. Wrap a field in double quotes if it contains `;`, `"`, or a
newline, and double any internal `"` as `""`. Commas need no quoting.

## Transcription conventions

Match the existing style in `vocab.csv` (rough Russian transliteration of the
Polish pronunciation):
- ł → ў, w → в, ó → у, u → у, ż/rz → ж, sz → ш, cz → ч, ch/h → х, y → ы, j → й
- ę → э (word-final) or эн/эм (before consonants); ą → он/ом
- ci/ć → чь, si/ś → щь, c → ц

## Rules

- Only append; never rewrite, reorder, or delete existing rows.
- Keep the header row (`topic;front;transcription;back`) as the first line.
- Use an empty `topic` only when the user explicitly wants uncategorized entries.
