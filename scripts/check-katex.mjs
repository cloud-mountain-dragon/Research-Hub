import fs from 'node:fs';
import path from 'node:path';
import katex from 'katex';

const root = process.cwd();
const notesDir = path.join(root, 'data', 'notes');
const formulasPath = path.join(root, 'data', 'formulas.json');

let totalChecked = 0;
const errors = [];

function checkExpr(expr, displayMode, location) {
  totalChecked++;
  try {
    katex.renderToString(expr.trim(), {
      displayMode,
      throwOnError: true,
      strict: 'ignore',
    });
  } catch (err) {
    errors.push({
      location,
      expr: expr.trim().slice(0, 120),
      message: err instanceof Error ? err.message : String(err),
    });
  }
}

// 1. Validate all Markdown notes in data/notes/*.md
const mdFiles = fs.readdirSync(notesDir).filter((f) => f.endsWith('.md'));
for (const file of mdFiles) {
  const raw = fs.readFileSync(path.join(notesDir, file), 'utf-8');
  // Strip frontmatter and fenced/inline code
  let content = raw.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '');
  content = content.replace(/```[\s\S]*?```/g, '');
  content = content.replace(/`[^`\n]+`/g, '');

  // Block math $$...$$
  let idx = 0;
  content = content.replace(/\$\$([\s\S]+?)\$\$/g, (_m, expr) => {
    idx++;
    checkExpr(expr, true, `${file} [block #${idx}]`);
    return '';
  });

  // Inline math $...$
  let inlineIdx = 0;
  content.replace(/(?<!\\)\$(?!\s)([^\n$]+?)(?<!\s)(?<!\\)\$/g, (_m, expr) => {
    inlineIdx++;
    checkExpr(expr, false, `${file} [inline #${inlineIdx}]`);
    return '';
  });
}

// 2. Validate all formula cards in data/formulas.json
const formulas = JSON.parse(fs.readFileSync(formulasPath, 'utf-8'));
for (const card of formulas) {
  checkExpr(card.latex, true, `formulas.json [${card.id} latex]`);
  for (const sym of card.symbols || []) {
    checkExpr(sym.symbol, false, `formulas.json [${card.id} symbol ${sym.symbol}]`);
  }
}

if (errors.length > 0) {
  console.error(`KaTeX validation FAILED with ${errors.length} error(s) out of ${totalChecked} formulas:`);
  for (const e of errors) {
    console.error(` - ${e.location}: ${e.message}\n   Expr: ${e.expr}`);
  }
  process.exit(1);
} else {
  console.log(`KaTeX validation PASSED: ${totalChecked} formulas checked across ${mdFiles.length} notes and ${formulas.length} formula cards (0 errors).`);
}
