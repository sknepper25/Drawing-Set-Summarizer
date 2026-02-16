# Drawing-Set-Summarizer

A production-ready design for a utility that ingests engineering PDF drawing sets and produces a deduplicated BOM-style spreadsheet for stock and part ordering, with status tracking for office staff and stock/pick visibility for shop personnel.

---

## 1) Goals and constraints

### Primary goals
- Automatically extract components from drawing sets (single PDF or multiple PDFs).
- Deduplicate components that appear on multiple pages/sheets.
- Determine **required stock size** for machined parts, even when explicit stock callouts are missing.
- Support drawings in **inches**, **millimeters**, or mixed units.
- Output a BOM/order sheet where each line can be status-tracked (Requested, Ordered, Received, Picked, etc.).
- Provide a stock/parts pick list to shop personnel with real-time on-hand vs needed quantities.

### Non-goals (v1)
- Full CAD-native feature recognition (we rely on drawing text and dimensions, not 3D model extraction).
- Fully autonomous purchasing actions (humans still approve purchase actions).

---

## 2) End-to-end solution architecture

```text
[PDF Upload UI/API]
      |
      v
[Ingestion Service]
  - PDF split/render
  - OCR + text extraction
  - table/callout detection
      |
      v
[Document Understanding Pipeline]
  - drawing metadata parse
  - part and stock extraction
  - unit normalization
  - confidence scoring
      |
      v
[Entity Resolution + Dedup Engine]
  - identify duplicate parts across sheets
  - aggregate quantities
      |
      v
[Rules Engine]
  - infer stock size from finished dims + allowances
  - material normalization
  - missing-data flags
      |
      v
[Relational DB]
  - jobs, drawing pages, parts, stock_items,
    bom_lines, inventory, purchase_orders,
    status_history, audit logs
      |
      +--> [Office Web App]
      |      - review exceptions
      |      - update statuses
      |      - export BOM/PO sheet
      |
      +--> [Shop Web App / Pick List]
             - what to pull from stock
             - shortages to order
```

---

## 3) Core workflow

1. **Upload drawing set** (PDF).
2. System extracts:
   - title block metadata (part number, rev, sheet).
   - BOM tables, balloons/callouts, notes, material specs, dimensions.
3. System generates candidate part lines with confidence.
4. Dedup engine merges same part across sheets and sums required quantity.
5. Rules engine determines stock needs:
   - explicit stock callout wins.
   - else infer from part envelope + process allowance rules.
6. Office review queue shows only low-confidence/missing fields.
7. Approved BOM is published:
   - **Ordering spreadsheet** (status-trackable).
   - **Shop pick list** (from on-hand inventory).
8. Office staff updates line statuses over time.
9. Inventory adjusts when received/picked; shortages remain visible.

---

## 4) Extraction and understanding strategy

### 4.1 PDF ingestion
Use a two-path extraction approach for reliability:
- **Text-native extraction**: `PyMuPDF`/`pdfplumber` for selectable text and vector tables.
- **OCR path**: Render page images + OCR (`PaddleOCR` or `Tesseract`) for scanned drawings.

Auto-select best path per page based on text density and OCR confidence.

### 4.2 Structured parsing targets
Per sheet, parse:
- Drawing number, part number, revision, sheet index.
- Material and finish.
- Quantity callouts/BOM row quantities.
- Finished dimensions and tolerances.
- General notes (e.g., stock allowances).
- Unit indicators (in title block, note blocks, or dimension styles).

### 4.3 Confidence + exception model
Every extracted field gets:
- `value`
- `confidence` (0–1)
- `source_region` (page, bounding box)
- `source_text`

Route fields below threshold (e.g., <0.85) to human review.

---

## 5) Deduplication and part identity

### 5.1 Canonical part identity key
Build a weighted identity key from:
- Part number (strongest key)
- Revision
- Material
- Finished dimensions (normalized)
- Description text embedding similarity (for near-matches)

### 5.2 Merge logic
- Exact key match -> auto merge quantities.
- Near match -> flag “possible duplicate” for office confirmation.
- Preserve traceability: each merged line keeps source sheet references.

### 5.3 Quantity rules
- Default: sum all occurrences.
- Optional per-project override: max occurrence (if repeated reference-only callouts).

---

## 6) Stock size inference engine

When stock is not explicitly stated, infer using deterministic rules plus configurable allowances.

### 6.1 Inputs
- Finished size (L/W/T, diameter/length, etc.)
- Material type and form (plate, round bar, tube, etc.)
- Unit system detected on sheet
- Shop-specific machining allowance table

### 6.2 Example rules
- Plate part: `stock_L = finished_L + allowance_L`, same for W/T.
- Turned part: `stock_D = next_standard_bar_diameter >= (finished_D + allowance_D)`.
- Saw cut length: add cutoff + facing allowance.

### 6.3 Unit normalization
- Store canonical numeric values in **mm** internally.
- Preserve original display unit for UI/export.
- Parse mixed notation (`1.25 in`, `32 mm`, `1 1/4`) and convert through a unit library.

### 6.4 General notes precedence
Precedence order:
1. Part-level explicit stock callout
2. Sheet-level notes
3. Global default rule set

If contradictory notes exist, produce exception ticket.

---

## 7) Data model (recommended)

### Main tables
- `import_jobs` (job_id, file, status, timestamps)
- `drawing_pages` (job_id, page_no, extracted_text, unit_detected)
- `parts` (part_id, part_number, rev, description, material)
- `part_occurrences` (part_id, page_no, raw_fields_json, confidence)
- `bom_lines` (line_id, part_id, required_qty, uom, status)
- `stock_requirements` (line_id, stock_code, stock_dims_mm, inferred_flag)
- `inventory_items` (stock_code, on_hand_qty, location, lot)
- `po_lines` (line_id, vendor, ordered_qty, received_qty, eta)
- `status_history` (entity_type, entity_id, from_status, to_status, user, ts)
- `audit_log` (action, before_json, after_json, user, ts)

### Status enum (BOM line)
- `Draft`
- `Needs Review`
- `Approved`
- `To Order`
- `Ordered`
- `Partially Received`
- `Received`
- `Allocated to Job`
- `Picked`
- `Closed`

---

## 8) Office and shop user experience

### Office staff UI
- Upload drawing set and run extraction.
- “Exceptions inbox” for low-confidence fields.
- Grid editor for BOM lines and stock inference overrides.
- Status updates per line with audit trail.
- Export options:
  - Excel BOM with status columns.
  - CSV for ERP import.

### Shop personnel UI
- Pick list grouped by stock location.
- Indicators:
  - On-hand enough / partial / shortage.
- Quick actions:
  - Mark picked quantity.
  - Report missing/damaged stock.

---

## 9) Spreadsheet output design

Recommended columns:
- Job ID
- Part Number
- Revision
- Description
- Material
- Finished Size
- Required Stock Size
- Unit (display)
- Required Qty
- On-Hand Qty
- To Order Qty
- Vendor (optional)
- PO Number (optional)
- Status
- Needed By Date
- Source Sheets
- Confidence
- Notes
- Last Updated By / Last Updated At

This format supports both ordering and internal execution.

---

## 10) Technology stack recommendation

### Backend
- Python FastAPI service
- Postgres DB
- Celery/RQ worker queue for asynchronous OCR/extraction jobs
- Redis for job orchestration and caching

### Document processing
- PyMuPDF/pdfplumber
- OCR engine (PaddleOCR preferred for technical docs)
- Layout parser (Detectron2/LayoutParser optional for advanced table detection)

### Frontend
- React + TypeScript
- Data grid component (AG Grid or TanStack Table)
- Role-based auth (Office vs Shop)

### Exports/integration
- XLSX writer (openpyxl)
- Optional ERP connector layer (CSV/SFTP/API)

---

## 11) Automation vs maintainability design principles

To keep it “mostly automatic front end, easy back-end maintenance”:
- Use **rules-over-prompts** for critical stock calculations.
- Keep extraction models pluggable (swap OCR/parser without schema change).
- Store raw extraction evidence for debugging.
- Centralize configurable policies in admin tables:
  - unit defaults
  - stock allowance rules
  - standard stock catalog sizes
  - duplicate thresholds

This allows non-developers to tune behavior without code edits.

---

## 12) Implementation roadmap

### Phase 1 (4–6 weeks): Core MVP
- PDF ingestion + text/OCR extraction
- BOM line extraction + dedupe
- Basic stock inference with configurable allowances
- Office review UI + Excel export

### Phase 2 (3–4 weeks): Inventory and pick flow
- Inventory table + on-hand logic
- Shop pick list UI
- Status transitions and audit history

### Phase 3 (3–4 weeks): Hardening and integration
- Confidence tuning and exception analytics
- ERP import/export adapters
- Performance optimization for large drawing sets

---

## 13) Quality controls and KPIs

Track:
- Extraction precision/recall by field type
- % lines auto-approved without manual edits
- Dedup accuracy (false merge / missed merge rate)
- Time saved per drawing set vs manual process
- Order shortage incidents caused by inference errors

Define acceptance target for MVP:
- ≥90% of BOM lines require no manual edits on typical drawing sets.

---

## 14) Key risks and mitigations

- **Inconsistent drafting standards** -> configurable templates per customer/project.
- **Low-quality scans** -> OCR quality checks + mandatory review on low confidence.
- **Unit ambiguity** -> explicit unit confidence + “unit conflict” exception class.
- **Over-merge duplicates** -> conservative auto-merge thresholds + user confirmation queue.

---

## 15) Suggested next step

Start by collecting 20–30 representative drawing sets and building a field-level benchmark dataset (ground-truth BOM + stock sizes). This benchmark should drive parser tuning and define the confidence thresholds before full deployment.
