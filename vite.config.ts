import fs from 'node:fs';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

interface NoteMeta {
  id: string;
  title: string;
  ap: string;
  category: string;
  source: string;
  updatedAt: string;
  tags: string[];
  order: number;
}

interface NoteDocument extends NoteMeta {
  content: string;
  filename: string;
}

const DATA_DIR = path.resolve(__dirname, 'data');
const NOTES_DIR = path.join(DATA_DIR, 'notes');
const GLOSSARY_PATH = path.join(DATA_DIR, 'glossary.json');
const FORMULAS_PATH = path.join(DATA_DIR, 'formulas.json');

function ensureDataDirs() {
  fs.mkdirSync(NOTES_DIR, { recursive: true });
  if (!fs.existsSync(GLOSSARY_PATH)) {
    fs.writeFileSync(GLOSSARY_PATH, '[]\n', 'utf-8');
  }
  if (!fs.existsSync(FORMULAS_PATH)) {
    fs.writeFileSync(FORMULAS_PATH, '[]\n', 'utf-8');
  }
}

function slugify(input: string): string {
  const cleaned = input
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fa5_-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return cleaned || `note-${Date.now()}`;
}

function parseFrontmatter(raw: string, filename: string): NoteDocument {
  const fallbackId = filename.replace(/\.md$/i, '');
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  const meta: NoteMeta = {
    id: fallbackId,
    title: fallbackId,
    ap: 'AP1',
    category: '文献精读',
    source: '',
    updatedAt: new Date().toISOString().slice(0, 10),
    tags: [],
    order: 99,
  };

  let body = raw;
  if (match) {
    const yamlBlock = match[1];
    body = match[2];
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

  return {
    ...meta,
    content: body,
    filename,
  };
}

function unquote(v: string): string {
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
    return v.slice(1, -1).replace(/\\"/g, '"');
  }
  return v;
}

function quoteYaml(v: string): string {
  return `"${String(v ?? '').replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

function serializeFrontmatter(doc: Partial<NoteDocument> & { id: string }): string {
  const tags = Array.isArray(doc.tags) ? doc.tags : [];
  const header = [
    '---',
    `id: ${quoteYaml(doc.id)}`,
    `title: ${quoteYaml(doc.title || doc.id)}`,
    `ap: ${quoteYaml(doc.ap || 'AP1')}`,
    `category: ${quoteYaml(doc.category || '文献精读')}`,
    `source: ${quoteYaml(doc.source || '')}`,
    `updatedAt: ${quoteYaml(doc.updatedAt || new Date().toISOString().slice(0, 10))}`,
    `order: ${typeof doc.order === 'number' ? doc.order : 99}`,
    `tags: [${tags.map((t) => quoteYaml(t)).join(', ')}]`,
    '---',
    '',
  ].join('\n');
  return `${header}${doc.content ?? ''}`;
}

function readAllNotes(): NoteDocument[] {
  ensureDataDirs();
  const files = fs.readdirSync(NOTES_DIR).filter((f) => f.endsWith('.md'));
  const notes = files.map((filename) => {
    const raw = fs.readFileSync(path.join(NOTES_DIR, filename), 'utf-8');
    return parseFrontmatter(raw, filename);
  });
  notes.sort((a, b) => a.order - b.order || a.title.localeCompare(b.title));
  return notes;
}

function safeNotePath(id: string): string {
  const cleanId = path.basename(id).replace(/\.md$/i, '');
  if (!cleanId || cleanId.includes('..') || cleanId.includes('/') || cleanId.includes('\\')) {
    throw new Error('Invalid note id');
  }
  return path.join(NOTES_DIR, `${cleanId}.md`);
}

async function readJsonBody(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 10 * 1024 * 1024) {
        reject(new Error('Payload too large'));
      }
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res: ServerResponse, status: number, data: unknown) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('X-CSCR-Local-API', '1');
  res.end(JSON.stringify(data));
}

function localResearchApiPlugin(): Plugin {
  return {
    name: 'local-research-api',
    configureServer(server) {
      ensureDataDirs();

      server.middlewares.use(async (req, res, next) => {
        const urlObj = new URL(req.url || '/', 'http://localhost');
        const pathname = urlObj.pathname;
        if (!pathname.startsWith('/api/')) {
          return next();
        }

        try {
          // HEALTH CHECK
          if (pathname === '/api/health' && req.method === 'GET') {
            return sendJson(res, 200, { ok: true, mode: 'local' });
          }

          // NOTES API
          if (pathname === '/api/notes' && req.method === 'GET') {
            return sendJson(res, 200, readAllNotes());
          }

          if (pathname === '/api/notes' && req.method === 'POST') {
            const payload = (await readJsonBody(req)) as Partial<NoteDocument>;
            const id = payload.id ? slugify(payload.id) : slugify(payload.title || `note-${Date.now()}`);
            const target = safeNotePath(id);
            const doc: NoteDocument = {
              id,
              title: payload.title || '未命名文献笔记',
              ap: payload.ap || 'AP1',
              category: payload.category || '文献精读',
              source: payload.source || '',
              updatedAt: new Date().toISOString().slice(0, 10),
              tags: Array.isArray(payload.tags) ? payload.tags : [],
              order: typeof payload.order === 'number' ? payload.order : readAllNotes().length + 1,
              content: payload.content ?? '',
              filename: `${id}.md`,
            };
            fs.writeFileSync(target, serializeFrontmatter(doc), 'utf-8');
            return sendJson(res, 200, doc);
          }

          if (pathname.startsWith('/api/notes/')) {
            const noteId = decodeURIComponent(pathname.slice('/api/notes/'.length));
            const target = safeNotePath(noteId);

            if (req.method === 'PUT' || req.method === 'POST') {
              const payload = (await readJsonBody(req)) as Partial<NoteDocument>;
              const doc: NoteDocument = {
                id: noteId,
                title: payload.title || noteId,
                ap: payload.ap || 'AP1',
                category: payload.category || '文献精读',
                source: payload.source || '',
                updatedAt: new Date().toISOString().slice(0, 10),
                tags: Array.isArray(payload.tags) ? payload.tags : [],
                order: typeof payload.order === 'number' ? payload.order : 99,
                content: payload.content ?? '',
                filename: `${noteId}.md`,
              };
              fs.writeFileSync(target, serializeFrontmatter(doc), 'utf-8');
              return sendJson(res, 200, doc);
            }

            if (req.method === 'DELETE') {
              if (fs.existsSync(target)) {
                fs.unlinkSync(target);
              }
              return sendJson(res, 200, { deleted: noteId });
            }
          }

          // GLOSSARY API
          if (pathname === '/api/glossary' && req.method === 'GET') {
            ensureDataDirs();
            const data = JSON.parse(fs.readFileSync(GLOSSARY_PATH, 'utf-8'));
            return sendJson(res, 200, data);
          }

          if (pathname === '/api/glossary' && (req.method === 'POST' || req.method === 'PUT')) {
            const payload = await readJsonBody(req);
            if (!Array.isArray(payload)) {
              return sendJson(res, 400, { error: 'Expected array of glossary entries' });
            }
            fs.writeFileSync(GLOSSARY_PATH, `${JSON.stringify(payload, null, 2)}\n`, 'utf-8');
            return sendJson(res, 200, payload);
          }

          // FORMULAS API
          if (pathname === '/api/formulas' && req.method === 'GET') {
            ensureDataDirs();
            const data = JSON.parse(fs.readFileSync(FORMULAS_PATH, 'utf-8'));
            return sendJson(res, 200, data);
          }

          if (pathname === '/api/formulas' && (req.method === 'POST' || req.method === 'PUT')) {
            const payload = await readJsonBody(req);
            if (!Array.isArray(payload)) {
              return sendJson(res, 400, { error: 'Expected array of formula cards' });
            }
            fs.writeFileSync(FORMULAS_PATH, `${JSON.stringify(payload, null, 2)}\n`, 'utf-8');
            return sendJson(res, 200, payload);
          }

          // EXPORT API
          if (pathname === '/api/export' && req.method === 'GET') {
            ensureDataDirs();
            const notes = readAllNotes();
            const glossary = JSON.parse(fs.readFileSync(GLOSSARY_PATH, 'utf-8'));
            const formulas = JSON.parse(fs.readFileSync(FORMULAS_PATH, 'utf-8'));
            return sendJson(res, 200, {
              exportedAt: new Date().toISOString(),
              project: 'Masterarbeit: Continuously-Scalable-Conversion-Ratio-SC-Wandler als Audio-Verstärker',
              notes,
              glossary,
              formulas,
            });
          }

          return sendJson(res, 404, { error: `Unknown API route: ${pathname}` });
        } catch (err) {
          const message = err instanceof Error ? err.message : 'Internal Server Error';
          return sendJson(res, 500, { error: message });
        }
      });
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), localResearchApiPlugin()],
  server: {
    port: 5173,
    strictPort: false,
  },
});
