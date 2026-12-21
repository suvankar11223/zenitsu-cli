import fs from 'node:fs/promises';
import path from 'node:path';

const INCLUDED_EXTENSIONS = new Set(['.js', '.jsx', '.ts', '.tsx', '.mjs', '.cjs', '.json', '.md', '.mdx', '.css', '.html', '.py', '.go', '.rs', '.java']);
const IGNORED_DIRS = new Set(['node_modules', '.git', 'dist', 'build', '.next', 'coverage', '.turbo', 'vendor']);
const MAX_FILE_BYTES = 512 * 1024;
const MAX_FILES = 5000;
const MAX_CHUNKS = 12000;
const CHUNK_SIZE = 1000;
const CHUNK_OVERLAP = 200;
const EMBEDDING_BATCH_SIZE = 100; // Gemini accepts at most 100 texts per request

export function isSensitiveFile(fileName) {
  return /^\.env(?:\.|$)/i.test(fileName) ||
    /(^|\.)((credentials?)|(secrets?)|(private[-_]?key)|(service[-_]?account))($|\.)/i.test(fileName) ||
    /\.(pem|key|p12|pfx|keystore)$/i.test(fileName);
}

// Best effort: covers common key formats and "name = value" lines, not every possible secret.
export function redactSecrets(text) {
  return text
    .replace(/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g, '[REDACTED PRIVATE KEY]')
    .replace(/\b(?:AIza[\w-]{30,}|gh[pousr]_\w{20,}|AKIA[0-9A-Z]{16}|sk-[\w-]{20,})/g, '[REDACTED TOKEN]')
    .replace(/\b([a-z]+:\/\/[^\s:/@"']+):[^\s@"']+@/gi, '$1:[REDACTED]@')
    .replace(/((?:api[_-]?key|client[_-]?secret|access[_-]?token|refresh[_-]?token|password|passwd|secret|private[_-]?key)["']?\s*[:=]\s*)(["'`])(?:(?!\2)[^\n]){6,}\2/gi, '$1$2[REDACTED]$2');
}

export function splitText(text) {
  const chunks = [];
  let start = 0;
  while (start < text.length) {
    let end = Math.min(start + CHUNK_SIZE, text.length);
    if (end < text.length) {
      const boundary = text.lastIndexOf('\n', end);
      if (boundary > start + Math.floor(CHUNK_SIZE * 0.6)) end = boundary;
    }
    const chunk = text.slice(start, end).trim();
    if (chunk) chunks.push(chunk);
    if (end >= text.length) break;
    start = Math.max(end - CHUNK_OVERLAP, start + 1);
  }
  return chunks;
}

async function collectFiles(rootDir) {
  const files = [];
  const visit = async (directory) => {
    if (files.length >= MAX_FILES) return;
    const entries = await fs.readdir(directory, { withFileTypes: true });
    for (const entry of entries) {
      if (files.length >= MAX_FILES) break;
      const fullPath = path.join(directory, entry.name);
      if (entry.isDirectory()) {
        if (!IGNORED_DIRS.has(entry.name) && !entry.name.startsWith('.')) await visit(fullPath);
        continue;
      }
      if (!entry.isFile() || isSensitiveFile(entry.name)) continue;
      if (!INCLUDED_EXTENSIONS.has(path.extname(entry.name).toLowerCase())) continue;
      try {
        const stat = await fs.stat(fullPath);
        if (stat.size > 0 && stat.size <= MAX_FILE_BYTES) files.push(fullPath);
      } catch {
        // Ignore files that disappear or become unreadable during indexing.
      }
    }
  };
  await visit(rootDir);
  return files;
}

function cosineSimilarity(a, b) {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < Math.min(a.length, b.length); i += 1) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  return normA && normB ? dot / (Math.sqrt(normA) * Math.sqrt(normB)) : 0;
}

export class CodebaseIndexer {
  constructor(rootDir) {
    this.rootDir = path.resolve(rootDir);
    this.records = [];
    this.apiKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY || process.env.GOOGLE_API_KEY;
    if (!this.apiKey) throw new Error('Set GOOGLE_GENERATIVE_AI_API_KEY to enable codebase semantic search.');
    this.modelName = process.env.GOOGLE_EMBEDDING_MODEL || 'gemini-embedding-001';
  }

  async embedBatch(texts, taskType) {
    if (!Array.isArray(texts) || texts.length === 0 || texts.length > EMBEDDING_BATCH_SIZE) {
      throw new Error(`Embedding batch must contain between 1 and ${EMBEDDING_BATCH_SIZE} texts.`);
    }

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${this.modelName}:batchEmbedContents`;
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': this.apiKey,
      },
      body: JSON.stringify({
        requests: texts.map((text) => ({
          model: `models/${this.modelName}`,
          content: { parts: [{ text }] },
          taskType,
        })),
      }),
      signal: AbortSignal.timeout(30000),
    });

    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      const reason = payload?.error?.message || 'Gemini embedding service rejected the request';
      throw new Error(`Gemini embeddings failed (${response.status}): ${reason}`);
    }
    if (!Array.isArray(payload.embeddings) || payload.embeddings.length !== texts.length || payload.embeddings.some((item) => !item.values?.length)) {
      throw new Error('Gemini returned an unexpected embedding response.');
    }
    return payload.embeddings.map((item) => item.values);
  }

  async index() {
    console.log('Indexing codebase for semantic search...');
    try {
      const files = await collectFiles(this.rootDir);
      const documents = [];
      for (const file of files) {
        try {
          const rawContent = await fs.readFile(file, 'utf8');
          const content = redactSecrets(rawContent);
          const relativePath = path.relative(this.rootDir, file);
          for (const chunk of splitText(content)) {
            documents.push({ content: chunk, source: relativePath });
            if (documents.length >= MAX_CHUNKS) break;
          }
        } catch (error) {
          console.warn('Skipping unreadable source file:', path.relative(this.rootDir, file), error.message);
        }
        if (documents.length >= MAX_CHUNKS) break;
      }

      if (documents.length === 0) {
        this.records = [];
        console.warn('No eligible source files found for indexing.');
        return false;
      }

      const records = [];
      for (let offset = 0; offset < documents.length; offset += EMBEDDING_BATCH_SIZE) {
        const batch = documents.slice(offset, offset + EMBEDDING_BATCH_SIZE);
        const vectors = await this.embedBatch(batch.map((item) => item.content), 'RETRIEVAL_DOCUMENT');
        batch.forEach((document, index) => {
          records.push({ ...document, vector: vectors[index] });
        });
      }

      this.records = records;
      console.log(`Codebase indexed: ${files.length} files, ${records.length} chunks.`);
      return true;
    } catch (error) {
      this.records = [];
      console.error('Codebase indexing failed:', error.message);
      return false;
    }
  }

  async search(query, k = 5) {
    if (typeof query !== 'string' || !query.trim()) return [];
    if (!this.records.length && !(await this.index())) return [];
    try {
      const [queryVector] = await this.embedBatch([query], 'RETRIEVAL_QUERY');
      const limit = Number.isFinite(k) ? Math.max(1, Math.min(Math.floor(k), 20)) : 5;
      return this.records
        .map((record) => ({
          content: record.content,
          source: record.source,
          score: cosineSimilarity(queryVector, record.vector),
        }))
        .sort((a, b) => b.score - a.score)
        .slice(0, limit);
    } catch (error) {
      console.error('Codebase semantic search failed:', error.message);
      return [];
    }
  }
}
