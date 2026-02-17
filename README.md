# Drawing-Set-Summarizer

A browser-based first draft of a Drawing Set Summarizer UI.

## What this draft includes

- Upload area and job metadata capture (PDF upload placeholder).
- Manual entry of extracted part occurrences.
- Deduplication into BOM lines using a canonical key (part/rev/material/dimensions).
- Stock size inference from finished dimensions + configurable allowances.
- Confidence thresholding with an exceptions inbox.
- CSV export of deduplicated BOM lines.

## Run locally

No build tools are required.

```bash
python3 -m http.server 8080
```

Then open:

- `http://localhost:8080`

## Notes

- This is an MVP UI prototype and does not parse PDF content yet.
- OCR, PDF parsing, and database persistence are intended for a backend phase.
