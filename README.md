# Drawing-Set-Summarizer

A browser-based first draft of a Drawing Set Summarizer UI.

## What this app includes

- Upload area and job metadata capture.
- **PDF text import** (client-side) for extracting part rows when PDFs contain selectable text.
- Manual entry of extracted part occurrences.
- Deduplication into BOM lines using a canonical key (part/rev/material/dimensions).
- Stock size inference from finished dimensions + configurable allowances.
- Confidence thresholding with an exceptions inbox.
- CSV export of deduplicated BOM lines.

## PDF import format

The importer works best when PDF lines follow a row-like pattern, for example:

- `P-101, A, A36, 120, 80, 10, 2`
- `P-222 B 4140 8 1.5 0.75 4 in`

Expected order is:

`partNumber, revision, material, length, width, thickness, qty`

If units are omitted, `mm` is assumed. If `in`, `inch`, or `in.` appears in the line, units are treated as inches.

## Run locally

No build tools are required.

```bash
python3 -m http.server 8080
```

Then open:

- `http://localhost:8080`
