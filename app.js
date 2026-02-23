const state = {
  occurrences: [],
  bomLines: [],
};

const ui = {
  form: document.getElementById('occurrenceForm'),
  occurrencesTable: document.getElementById('occurrencesTable'),
  bomTable: document.getElementById('bomTable'),
  exceptionsList: document.getElementById('exceptionsList'),
  loadDemoBtn: document.getElementById('loadDemoBtn'),
  rebuildBtn: document.getElementById('rebuildBtn'),
  clearBtn: document.getElementById('clearBtn'),
  exportBtn: document.getElementById('exportBtn'),
  allowanceL: document.getElementById('allowanceL'),
  allowanceW: document.getElementById('allowanceW'),
  allowanceT: document.getElementById('allowanceT'),
  confidenceThreshold: document.getElementById('confidenceThreshold'),
  jobId: document.getElementById('jobId'),
  pdfFiles: document.getElementById('pdfFiles'),
  importStatus: document.getElementById('importStatus'),
};

const mmPerInch = 25.4;

function toMm(value, unit) {
  if (value === '' || value === null || Number.isNaN(Number(value))) return null;
  const n = Number(value);
  return unit === 'in' ? n * mmPerInch : n;
}

function round(value, places = 2) {
  if (value === null || value === undefined) return '';
  return Number(value.toFixed(places));
}

function stockFromDims(dimsMm) {
  const allowL = Number(ui.allowanceL.value || 0);
  const allowW = Number(ui.allowanceW.value || 0);
  const allowT = Number(ui.allowanceT.value || 0);
  return {
    L: dimsMm.L ? dimsMm.L + allowL : null,
    W: dimsMm.W ? dimsMm.W + allowW : null,
    T: dimsMm.T ? dimsMm.T + allowT : null,
  };
}

function canonicalKey(o) {
  return [
    o.partNumber?.trim().toUpperCase() || '-',
    o.revision?.trim().toUpperCase() || '-',
    o.material?.trim().toUpperCase() || '-',
    round(o.dimsMm.L, 3) || '-',
    round(o.dimsMm.W, 3) || '-',
    round(o.dimsMm.T, 3) || '-',
  ].join('|');
}

function addOccurrence(data) {
  const unit = data.unit || 'mm';
  const dimsMm = {
    L: toMm(data.length, unit),
    W: toMm(data.width, unit),
    T: toMm(data.thickness, unit),
  };

  state.occurrences.push({
    partNumber: data.partNumber,
    revision: data.revision || '',
    description: data.description || '',
    material: data.material || '',
    qty: Number(data.qty || 1),
    unit,
    sourceSheet: data.sourceSheet || '',
    confidence: Number(data.confidence || 0),
    dimsMm,
  });
}

function buildBom() {
  const groups = new Map();

  state.occurrences.forEach((o) => {
    const key = canonicalKey(o);
    if (!groups.has(key)) {
      groups.set(key, {
        key,
        partNumber: o.partNumber,
        revision: o.revision,
        description: o.description,
        material: o.material,
        requiredQty: 0,
        confidence: o.confidence,
        dimsMm: o.dimsMm,
        sourceSheets: new Set(),
      });
    }

    const line = groups.get(key);
    line.requiredQty += o.qty;
    line.confidence = Math.min(line.confidence, o.confidence);
    if (o.sourceSheet) line.sourceSheets.add(o.sourceSheet);
  });

  state.bomLines = [...groups.values()].map((line) => {
    const stockMm = stockFromDims(line.dimsMm);
    return {
      ...line,
      stockMm,
      sourceSheets: [...line.sourceSheets].join(', '),
      status: line.confidence < Number(ui.confidenceThreshold.value) ? 'Needs Review' : 'Draft',
    };
  });
}

function renderTable(element, columns, rows) {
  if (!rows.length) {
    element.innerHTML = '<tr><td class="empty">No rows yet.</td></tr>';
    return;
  }

  const header = `<tr>${columns.map((c) => `<th>${c.label}</th>`).join('')}</tr>`;
  const body = rows
    .map((r) => `<tr>${columns.map((c) => `<td>${c.render(r)}</td>`).join('')}</tr>`)
    .join('');

  element.innerHTML = `${header}${body}`;
}

function render() {
  renderTable(
    ui.occurrencesTable,
    [
      { label: 'Part', render: (r) => r.partNumber },
      { label: 'Rev', render: (r) => r.revision },
      { label: 'Description', render: (r) => r.description },
      { label: 'Material', render: (r) => r.material },
      { label: 'Dims (mm)', render: (r) => `${round(r.dimsMm.L)} x ${round(r.dimsMm.W)} x ${round(r.dimsMm.T)}` },
      { label: 'Qty', render: (r) => r.qty },
      { label: 'Conf.', render: (r) => r.confidence },
      { label: 'Source', render: (r) => r.sourceSheet },
    ],
    state.occurrences,
  );

  renderTable(
    ui.bomTable,
    [
      { label: 'Part', render: (r) => r.partNumber },
      { label: 'Rev', render: (r) => r.revision },
      { label: 'Material', render: (r) => r.material },
      { label: 'Required Qty', render: (r) => r.requiredQty },
      { label: 'Finished (mm)', render: (r) => `${round(r.dimsMm.L)} x ${round(r.dimsMm.W)} x ${round(r.dimsMm.T)}` },
      { label: 'Stock Req (mm)', render: (r) => `${round(r.stockMm.L)} x ${round(r.stockMm.W)} x ${round(r.stockMm.T)}` },
      { label: 'Status', render: (r) => r.status },
      { label: 'Confidence', render: (r) => r.confidence },
      { label: 'Source Sheets', render: (r) => r.sourceSheets },
    ],
    state.bomLines,
  );

  const low = state.bomLines.filter((b) => b.status === 'Needs Review');
  if (!low.length) {
    ui.exceptionsList.innerHTML = '<li class="empty">No exceptions.</li>';
  } else {
    ui.exceptionsList.innerHTML = low
      .map((b) => `<li><strong>${b.partNumber}</strong> is below confidence threshold (${b.confidence})</li>`)
      .join('');
  }
}

function refresh() {
  buildBom();
  render();
}

function setImportStatus(message, level = 'info') {
  ui.importStatus.textContent = message;
  ui.importStatus.dataset.level = level;
}

function normalizeToken(token) {
  return token.replace(/\s+/g, ' ').trim();
}

function parseNumericToken(token) {
  const trimmed = normalizeToken(token);
  if (!trimmed) return null;

  if (/^-?\d+\s*\/\s*\d+$/.test(trimmed)) {
    const [num, den] = trimmed.split('/').map((part) => Number(part.trim()));
    if (!den) return null;
    return num / den;
  }

  const normalized = trimmed.replace(/,/g, '');
  const value = Number(normalized);
  return Number.isNaN(value) ? null : value;
}

function pickPartNumberToken(tokens) {
  return tokens.find((token) => /[A-Za-z]/.test(token) && /\d|-|_/.test(token)) || tokens.find((token) => /[A-Za-z]/.test(token));
}

function isLikelyRowNoise(tokens) {
  const combined = tokens.join(' ').toLowerCase();
  return /(title|sheet|drawn by|approved|scale|date|page|project|dwg)/.test(combined);
}

function parseLineToOccurrence(line, sourceSheet) {
  const sanitized = line.replace(/[|]/g, ',').replace(/\t/g, ',');
  const tokens = sanitized.split(',').map(normalizeToken).filter(Boolean);
  const unit = /\b(in|inch|in\.)\b/i.test(line) ? 'in' : 'mm';

  if (tokens.length >= 6) {
    const partNumber = pickPartNumberToken(tokens) || tokens[0];
    const revision = tokens.find((token) => /^[A-Z]$/i.test(token)) || 'A';
    const material = tokens.find((token) => /[A-Za-z]/.test(token) && token !== partNumber && token !== revision) || 'A36';

    const numericTokens = tokens
      .map((token) => ({ value: parseNumericToken(token), raw: token }))
      .filter((token) => token.value !== null);

    if (numericTokens.length >= 3) {
      const dims = numericTokens.slice(-3);
      const qtyToken = numericTokens.find((token, index) => index < numericTokens.length - 3 && Number.isInteger(token.value) && token.value > 0 && token.value < 1000);
      const maybeQty = qtyToken ? Math.max(1, Math.trunc(qtyToken.value)) : 1;
      const description = tokens.length > 6 ? tokens.slice(6).join(' ') : tokens[4] || '';

      if (isLikelyRowNoise(tokens)) return null;

      return {
        partNumber,
        revision,
        material,
        length: dims[0].value,
        width: dims[1].value,
        thickness: dims[2].value,
        qty: maybeQty,
        unit,
        sourceSheet,
        confidence: 0.8,
        description,
      };
    }
  }

  const compact = line.replace(/\s+/g, ' ').trim();
  const match = compact.match(/^([A-Za-z0-9-_.]+)\s+([A-Za-z])\s+([A-Za-z0-9-_.]+)\s+(-?\d*\.?\d+)\s+(-?\d*\.?\d+)\s+(-?\d*\.?\d+)(?:\s+(\d+))?/);

  if (match) {
    return {
      partNumber: match[1],
      revision: match[2],
      material: match[3],
      length: Number(match[4]),
      width: Number(match[5]),
      thickness: Number(match[6]),
      qty: Number(match[7] || 1),
      unit: compact.toLowerCase().includes(' in') ? 'in' : 'mm',
      sourceSheet,
      confidence: 0.75,
      description: '',
    };
  }

  const whitespaceTokens = compact.split(/\s+/).map(normalizeToken).filter(Boolean);
  if (whitespaceTokens.length < 4 || isLikelyRowNoise(whitespaceTokens)) return null;

  const partNumber = pickPartNumberToken(whitespaceTokens);
  if (!partNumber) return null;

  const numericValues = whitespaceTokens
    .map((token, idx) => ({ value: parseNumericToken(token), idx }))
    .filter((entry) => entry.value !== null);

  if (numericValues.length < 3) return null;
  const dims = numericValues.slice(-3).map((entry) => entry.value);
  const qtyCandidate = numericValues.find((entry, idx) => idx < numericValues.length - 3 && Number.isInteger(entry.value) && entry.value > 0 && entry.value < 1000);
  const revision = whitespaceTokens.find((token) => /^[A-Z]$/i.test(token)) || 'A';
  const material = whitespaceTokens.find((token) => token !== partNumber && token !== revision && /[A-Za-z]/.test(token)) || 'A36';

  return {
    partNumber,
    revision,
    material,
    length: dims[0],
    width: dims[1],
    thickness: dims[2],
    qty: qtyCandidate ? qtyCandidate.value : 1,
    unit,
    sourceSheet,
    confidence: 0.55,
    description: '',
  };
}

function buildCandidateRows(lines) {
  const candidates = [];
  const bySheet = new Map();

  lines.forEach((entry) => {
    candidates.push(entry);
    if (!bySheet.has(entry.sourceSheet)) bySheet.set(entry.sourceSheet, []);
    bySheet.get(entry.sourceSheet).push(entry.line);
  });

  bySheet.forEach((sheetLines, sourceSheet) => {
    for (let i = 0; i < sheetLines.length; i += 1) {
      for (let span = 2; span <= 5 && i + span <= sheetLines.length; span += 1) {
        const merged = sheetLines.slice(i, i + span).join(' ').replace(/\s+/g, ' ').trim();
        if (merged.length > 12) {
          candidates.push({ line: merged, sourceSheet });
        }
      }
    }
  });

  return candidates;
}

function decodePdfLiteralString(value) {
  return value
    .replace(/\\n/g, '\n')
    .replace(/\\r/g, '\r')
    .replace(/\\t/g, '\t')
    .replace(/\\\(/g, '(')
    .replace(/\\\)/g, ')')
    .replace(/\\\\/g, '\\');
}

async function inflateIfNeeded(streamBytes, contextText) {
  if (!contextText.includes('/FlateDecode')) return null;
  if (typeof DecompressionStream === 'undefined') return null;

  try {
    const stream = new Blob([streamBytes]).stream().pipeThrough(new DecompressionStream('deflate'));
    const decompressed = await new Response(stream).arrayBuffer();
    return new TextDecoder('latin1').decode(new Uint8Array(decompressed));
  } catch {
    return null;
  }
}

function parsePdfContentText(content) {
  const lines = [];
  const btBlocks = content.match(/BT[\s\S]*?ET/g) || [];

  btBlocks.forEach((block) => {
    const directPieces = [...block.matchAll(/\((?:\\.|[^\\)])*\)\s*Tj/g)]
      .map((m) => m[0].replace(/\s*Tj$/, '').trim().slice(1, -1))
      .map(decodePdfLiteralString)
      .map((line) => line.trim())
      .filter(Boolean);

    lines.push(...directPieces);

    const tjArrayMatches = [...block.matchAll(/\[(.*?)\]\s*TJ/g)];
    tjArrayMatches.forEach((arrMatch) => {
      const parts = [...arrMatch[1].matchAll(/\((?:\\.|[^\\)])*\)/g)]
        .map((m) => decodePdfLiteralString(m[0].slice(1, -1)));
      const row = parts.join(' ').replace(/\s+/g, ' ').trim();
      if (row) lines.push(row);
    });
  });

  return lines;
}

async function extractPdfText(file) {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const ascii = new TextDecoder('latin1').decode(bytes);
  const streamMatches = [...ascii.matchAll(/stream\r?\n([\s\S]*?)endstream/g)];
  const lines = [];

  for (const [streamIndex, match] of streamMatches.entries()) {
    const bodyText = match[1];
    const streamStart = (match.index || 0) + match[0].indexOf(bodyText);
    const streamEnd = streamStart + bodyText.length;
    const streamBytes = bytes.slice(streamStart, streamEnd);

    const contextStart = Math.max(0, (match.index || 0) - 200);
    const contextText = ascii.slice(contextStart, (match.index || 0) + 40);

    const candidates = [bodyText];
    const inflated = await inflateIfNeeded(streamBytes, contextText);
    if (inflated) candidates.push(inflated);

    candidates.forEach((candidateText) => {
      parsePdfContentText(candidateText).forEach((line) => {
        lines.push({ line, sourceSheet: `${file.name}:S${streamIndex + 1}` });
      });
    });
  }

  if (!lines.length) {
    throw new Error('Unable to read text from this PDF. Use text-based PDFs (not scanned images) or add rows manually.');
  }

  return lines;
}

async function importPdfFiles(files) {
  if (!files.length) {
    setImportStatus('No PDF selected.', 'info');
    return;
  }

  setImportStatus('Importing PDF(s)...', 'info');

  let extracted = 0;
  let skipped = 0;

  for (const file of files) {
    try {
      const lines = await extractPdfText(file);
      const seenRows = new Set();
      buildCandidateRows(lines).forEach(({ line, sourceSheet }) => {
        const rowKey = `${sourceSheet}|${line}`;
        if (seenRows.has(rowKey)) return;
        seenRows.add(rowKey);

        const parsed = parseLineToOccurrence(line, sourceSheet);
        if (parsed) {
          addOccurrence(parsed);
          extracted += 1;
        } else {
          skipped += 1;
        }
      });
    } catch (error) {
      setImportStatus(`Failed importing ${file.name}: ${error.message}`, 'error');
      refresh();
      return;
    }
  }

  refresh();

  if (!extracted) {
    setImportStatus('No structured part rows found in the selected PDF(s). Add rows manually or adjust source PDF formatting.', 'warning');
    return;
  }

  setImportStatus(`Imported ${extracted} occurrence(s) from PDF. Skipped ${skipped} unrecognized line(s).`, 'success');
}

ui.form.addEventListener('submit', (e) => {
  e.preventDefault();
  const formData = new FormData(ui.form);
  addOccurrence(Object.fromEntries(formData.entries()));
  ui.form.reset();
  ui.form.querySelector('[name="revision"]').value = 'A';
  ui.form.querySelector('[name="material"]').value = 'A36';
  ui.form.querySelector('[name="qty"]').value = '1';
  ui.form.querySelector('[name="confidence"]').value = '0.95';
  refresh();
});

ui.pdfFiles.addEventListener('change', async (event) => {
  const selectedFiles = [...event.target.files].filter((file) => file.type === 'application/pdf');
  await importPdfFiles(selectedFiles);
  ui.pdfFiles.value = '';
});

ui.loadDemoBtn.addEventListener('click', () => {
  state.occurrences = [];
  [
    { partNumber: 'P-101', revision: 'A', description: 'Mounting Plate', material: 'A36', length: 120, width: 80, thickness: 10, qty: 2, unit: 'mm', sourceSheet: 'SHT-1', confidence: 0.96 },
    { partNumber: 'P-101', revision: 'A', description: 'Mounting Plate', material: 'A36', length: 120, width: 80, thickness: 10, qty: 1, unit: 'mm', sourceSheet: 'SHT-2', confidence: 0.92 },
    { partNumber: 'P-222', revision: 'B', description: 'Clamp Arm', material: '4140', length: 8, width: 1.5, thickness: 0.75, qty: 4, unit: 'in', sourceSheet: 'SHT-3', confidence: 0.78 },
  ].forEach(addOccurrence);
  setImportStatus('Loaded demo extraction data.', 'success');
  refresh();
});

ui.rebuildBtn.addEventListener('click', refresh);

ui.clearBtn.addEventListener('click', () => {
  state.occurrences = [];
  setImportStatus('Cleared all occurrences.', 'info');
  refresh();
});

ui.exportBtn.addEventListener('click', () => {
  const rows = state.bomLines.map((r) => ({
    jobId: ui.jobId.value,
    partNumber: r.partNumber,
    revision: r.revision,
    material: r.material,
    requiredQty: r.requiredQty,
    finishedL_mm: round(r.dimsMm.L),
    finishedW_mm: round(r.dimsMm.W),
    finishedT_mm: round(r.dimsMm.T),
    stockL_mm: round(r.stockMm.L),
    stockW_mm: round(r.stockMm.W),
    stockT_mm: round(r.stockMm.T),
    status: r.status,
    confidence: r.confidence,
    sourceSheets: r.sourceSheets,
  }));

  const headers = Object.keys(rows[0] || {
    jobId: '', partNumber: '', revision: '', material: '', requiredQty: '', finishedL_mm: '', finishedW_mm: '', finishedT_mm: '', stockL_mm: '', stockW_mm: '', stockT_mm: '', status: '', confidence: '', sourceSheets: '',
  });

  const csv = [
    headers.join(','),
    ...rows.map((row) => headers.map((h) => JSON.stringify(row[h] ?? '')).join(',')),
  ].join('\n');

  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = `${ui.jobId.value || 'job'}-bom.csv`;
  link.click();
  URL.revokeObjectURL(link.href);
  setImportStatus(`Exported ${rows.length} BOM row(s) to CSV.`, 'success');
});

[ui.allowanceL, ui.allowanceW, ui.allowanceT, ui.confidenceThreshold].forEach((input) => {
  input.addEventListener('input', refresh);
});

setImportStatus('Ready. Upload PDF(s), load demo, or add rows manually.', 'info');
refresh();
