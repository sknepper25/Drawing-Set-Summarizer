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
    element.innerHTML = `<tr><td class="empty">No rows yet.</td></tr>`;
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

ui.loadDemoBtn.addEventListener('click', () => {
  state.occurrences = [];
  [
    { partNumber: 'P-101', revision: 'A', description: 'Mounting Plate', material: 'A36', length: 120, width: 80, thickness: 10, qty: 2, unit: 'mm', sourceSheet: 'SHT-1', confidence: 0.96 },
    { partNumber: 'P-101', revision: 'A', description: 'Mounting Plate', material: 'A36', length: 120, width: 80, thickness: 10, qty: 1, unit: 'mm', sourceSheet: 'SHT-2', confidence: 0.92 },
    { partNumber: 'P-222', revision: 'B', description: 'Clamp Arm', material: '4140', length: 8, width: 1.5, thickness: 0.75, qty: 4, unit: 'in', sourceSheet: 'SHT-3', confidence: 0.78 },
  ].forEach(addOccurrence);
  refresh();
});

ui.rebuildBtn.addEventListener('click', refresh);

ui.clearBtn.addEventListener('click', () => {
  state.occurrences = [];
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
});

refresh();
