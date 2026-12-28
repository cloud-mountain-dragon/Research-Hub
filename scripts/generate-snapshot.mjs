import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const dataDir = path.join(root, 'data');
const notesDir = path.join(dataDir, 'notes');
const publicDir = path.join(root, 'public');
const snapshotPath = path.join(publicDir, 'snapshot.json');

function unquote(v) {
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
    return v.slice(1, -1).replace(/\\"/g, '"');
  }
  return v;
}

function parseFrontmatter(raw, filename) {
  const fallbackId = filename.replace(/\.md$/i, '');
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  const meta = {
    id: fallbackId,
    title: fallbackId,
    ap: 'AP1',
    category: '文献精读',
    source: '',
    updatedAt: new Date().toISOString().slice(0, 10),
    tags: [],
    order: 99,
    content: raw,
    filename,
  };

  if (match) {
    const yamlBlock = match[1];
    meta.content = match[2];
    for (const line of yamlBlock.split(/\r?\n/)) {
      const idx = line.indexOf(':');
      if (idx === -1) continue;
      const key = line.slice(0, idx).trim();
      const val = line.slice(idx + 1).trim();
      if (key === 'id' && val) meta.id = unquote(val);
      else if (key === 'title') meta.title = unquote(val);
      else if (key === 'ap') meta.ap = unquote(val);
      else if (key === 'category') meta.category = unquote(val);
      else if (key === 'source') meta.source = unquote(val);
      else if (key === 'updatedAt') meta.updatedAt = unquote(val);
      else if (key === 'order') {
        const parsed = Number(val);
        if (!Number.isNaN(parsed)) meta.order = parsed;
      } else if (key === 'tags') {
        const inner = val.replace(/^\[/, '').replace(/\]$/, '').trim();
        meta.tags = inner
          ? inner
              .split(',')
              .map((t) => unquote(t.trim()))
              .filter(Boolean)
          : [];
      }
    }
  }
  return meta;
}

fs.mkdirSync(publicDir, { recursive: true });

const notes = fs.existsSync(notesDir)
  ? fs
      .readdirSync(notesDir)
      .filter((f) => f.endsWith('.md'))
      .map((f) => parseFrontmatter(fs.readFileSync(path.join(notesDir, f), 'utf-8'), f))
      .sort((a, b) => a.order - b.order || a.title.localeCompare(b.title))
  : [];

const glossaryPath = path.join(dataDir, 'glossary.json');
const formulasPath = path.join(dataDir, 'formulas.json');
const glossary = fs.existsSync(glossaryPath) ? JSON.parse(fs.readFileSync(glossaryPath, 'utf-8')) : [];
const formulas = fs.existsSync(formulasPath) ? JSON.parse(fs.readFileSync(formulasPath, 'utf-8')) : [];

const snapshot = {
  generatedAt: new Date().toISOString(),
  project: 'Masterarbeit: Continuously-Scalable-Conversion-Ratio-SC-Wandler als Audio-Verstärker',
  notes,
  glossary,
  formulas,
};

fs.writeFileSync(snapshotPath, `${JSON.stringify(snapshot, null, 2)}\n`, 'utf-8');
console.log(
  `Snapshot generated -> public/snapshot.json (${notes.length} notes, ${glossary.length} glossary, ${formulas.length} formulas)`
);
