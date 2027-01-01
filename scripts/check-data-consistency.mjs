import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const errors = [];
let checksPassed = 0;

function assertClose(actual, expected, tol, label) {
  if (typeof actual !== 'number' || Number.isNaN(actual)) {
    errors.push(`[NaN] ${label}: could not parse number (expected ${expected})`);
    return;
  }
  if (Math.abs(actual - expected) > tol) {
    errors.push(`[MISMATCH] ${label}: markdown=${actual}, source=${expected} (diff=${Math.abs(actual - expected).toFixed(5)} > tol=${tol})`);
  } else {
    checksPassed++;
  }
}

function parseFirstNum(cell) {
  const cleaned = cell.replace(/\$/g, '').replace(/\*\*/g, '').replace(/\\le/g, '').replace(/%/g, '').replace(/−/g, '-');
  const m = cleaned.match(/[+-]?\d+(?:\.\d+)?/);
  return m ? Number(m[0]) : NaN;
}

function parseMarkdownTableRows(mdText, headerSubstring) {
  const lines = mdText.split(/\r?\n/);
  const startIdx = lines.findIndex((l) => l.includes(headerSubstring));
  if (startIdx === -1) {
    errors.push(`[TABLE NOT FOUND] Could not locate table containing "${headerSubstring}"`);
    return [];
  }
  const rows = [];
  for (let i = startIdx + 2; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line.startsWith('|')) break;
    const cells = line
      .slice(1, line.endsWith('|') ? -1 : undefined)
      .split('|')
      .map((c) => c.trim());
    rows.push(cells);
  }
  return rows;
}

// 1. Glossary & Formulas schema checks
const glossary = JSON.parse(fs.readFileSync(path.join(root, 'data', 'glossary.json'), 'utf-8'));
const glossaryIds = new Set();
for (const g of glossary) {
  if (glossaryIds.has(g.id)) errors.push(`[GLOSSARY] Duplicate id: ${g.id}`);
  glossaryIds.add(g.id);
  for (const field of ['en', 'de', 'zh', 'explanationZh', 'explanationDe', 'source']) {
    if (!g[field] || !String(g[field]).trim()) {
      errors.push(`[GLOSSARY] Empty field "${field}" in ${g.id}`);
    }
  }
  checksPassed++;
}

const formulas = JSON.parse(fs.readFileSync(path.join(root, 'data', 'formulas.json'), 'utf-8'));
const formulaIds = new Set();
for (const f of formulas) {
  if (formulaIds.has(f.id)) errors.push(`[FORMULAS] Duplicate id: ${f.id}`);
  formulaIds.add(f.id);
  if (!f.latex || !f.title || !f.paper) {
    errors.push(`[FORMULAS] Missing required field in ${f.id}`);
  }
  checksPassed++;
}

// 2. Check Note 9 AP2 benchmark table against simulations/audio_sim_results.json
const audioJson = JSON.parse(fs.readFileSync(path.join(root, 'simulations', 'audio_sim_results.json'), 'utf-8'));
const note9 = fs.readFileSync(path.join(root, 'data', 'notes', '09-day4-python-phase-verification-and-audio-sim.md'), 'utf-8');

const ap2Rows = parseMarkdownTableRows(note9, '$0\\text{ dBFS}$ THD+N');
const expectedAp2 = [
  { name: 'Open-Loop', src: audioJson.cscr_open_loop, isSpcp: false },
  { name: 'Closed-Loop', src: audioJson.cscr_closed_loop, isSpcp: false },
  { name: 'Closed-Loop+DB', src: audioJson.cscr_closed_loop_deadband, isSpcp: false },
  { name: 'SP-CP 33', src: audioJson.spcp_reference.filter((x) => x.architecture === 'SP-CP (33 levels)'), isSpcp: true },
  { name: 'SP-CP 249', src: audioJson.spcp_reference.filter((x) => x.architecture === 'SP-CP (249 levels)'), isSpcp: true },
];

if (ap2Rows.length !== expectedAp2.length) {
  errors.push(`[NOTE 9 AP2 TABLE] Expected ${expectedAp2.length} rows, found ${ap2Rows.length}`);
} else {
  const levels = [0, -6, -20];
  expectedAp2.forEach((exp, rIdx) => {
    const cells = ap2Rows[rIdx];
    levels.forEach((lvl, lIdx) => {
      const jsonRow = exp.src.find((x) => x.amp_dbfs === lvl);
      const thdnCell = parseFirstNum(cells[1 + lIdx * 2]);
      const prfCell = parseFirstNum(cells[2 + lIdx * 2]);
      const expectedThdn = exp.isSpcp ? jsonRow.quant_thdn_20k_pct : jsonRow.thdn_audio_20k_pct;
      const expectedPrf = exp.isSpcp ? jsonRow.ideal_prf_upper_bound : jsonRow.prf_intrinsic;
      assertClose(thdnCell, expectedThdn, 0.002, `Note 9 AP2 [${exp.name} @ ${lvl}dBFS THD+N]`);
      assertClose(prfCell, expectedPrf, 0.015, `Note 9 AP2 [${exp.name} @ ${lvl}dBFS PRF]`);
    });
  });
}

// 3. Check Note 9 VCR sweep table against simulations/phase_verification_results.json
const phaseJson = JSON.parse(fs.readFileSync(path.join(root, 'simulations', 'phase_verification_results.json'), 'utf-8'));
const vcrRows = parseMarkdownTableRows(note9, 'Sink 能量回收效率');
if (vcrRows.length !== phaseJson.vcr_sweep.length) {
  errors.push(`[NOTE 9 VCR TABLE] Expected ${phaseJson.vcr_sweep.length} rows, found ${vcrRows.length}`);
} else {
  phaseJson.vcr_sweep.forEach((exp, idx) => {
    const cells = vcrRows[idx];
    assertClose(parseFirstNum(cells[0]), exp.vcr, 0.001, `Note 9 VCR row ${idx} [vcr]`);
    assertClose(parseFirstNum(cells[1]), exp.fwd_q_out, 0.001, `Note 9 VCR=${exp.vcr} [fwd_q_out]`);
    assertClose(parseFirstNum(cells[2]), exp.fwd_eff_pct, 0.02, `Note 9 VCR=${exp.vcr} [fwd_eff_pct]`);
    assertClose(parseFirstNum(cells[3]), exp.sink_q_out, 0.001, `Note 9 VCR=${exp.vcr} [sink_q_out]`);
    assertClose(parseFirstNum(cells[4]), exp.sink_q_in, 0.001, `Note 9 VCR=${exp.vcr} [sink_q_in]`);
    assertClose(parseFirstNum(cells[5]), exp.sink_eff_pct, 0.02, `Note 9 VCR=${exp.vcr} [sink_eff_pct]`);
  });
}

// 4. Check Note 4 M=4 vs M=30 analytical table against exact Butzen 2019 Eq. (3)-(4)
const note4 = fs.readFileSync(path.join(root, 'data', 'notes', '04-day1-m4-audio-derivation.md'), 'utf-8');
const eqTableRows = parseMarkdownTableRows(note4, '理想效率 $\\eta$ ($M=30$)');

function exactCscr(M, N, vcr) {
  const denom = (M + 1) * (N + 1);
  const qOut = (M + 2) / (M + 1) - ((M + N + 4) / denom) * vcr;
  const qIn = 1 / (M + 1) + ((M * N + M - 2) / denom) * vcr;
  const eff = ((qOut * vcr) / qIn) * 100;
  return { qOut, qIn, eff };
}

for (const cells of eqTableRows) {
  const vcr = parseFirstNum(cells[0]);
  const m4 = exactCscr(4, 4, vcr);
  const m30 = exactCscr(30, 30, vcr);
  assertClose(parseFirstNum(cells[1]), m4.qOut, 0.001, `Note 4 VCR=${vcr} [M=4 q_out]`);
  assertClose(parseFirstNum(cells[2]), m30.qOut, 0.001, `Note 4 VCR=${vcr} [M=30 q_out]`);
  assertClose(parseFirstNum(cells[3]), m4.eff, 0.015, `Note 4 VCR=${vcr} [M=4 eff]`);
  assertClose(parseFirstNum(cells[4]), m30.eff, 0.015, `Note 4 VCR=${vcr} [M=30 eff]`);
  assertClose(parseFirstNum(cells[5]), m4.eff - m30.eff, 0.02, `Note 4 VCR=${vcr} [eff diff]`);
}

if (errors.length > 0) {
  console.error(`Data consistency validation FAILED with ${errors.length} error(s):`);
  for (const e of errors) console.error(' - ' + e);
  process.exit(1);
} else {
  console.log(`Data consistency validation PASSED: ${checksPassed} checks verified across JSON sources, Note 4, Note 9, Glossary (${glossary.length}), and Formulas (${formulas.length}) (0 errors).`);
}
