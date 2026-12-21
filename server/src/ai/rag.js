import fs from 'node:fs/promises';
import path from 'node:path';
import { GoogleGenerativeAIEmbeddings } from '@langchain/google-genai';

const INCLUDED_EXTENSIONS = new Set(['.js', '.jsx', '.ts', '.tsx', '.mjs', '.cjs', '.json', '.md', '.mdx', '.css', '.html', '.py', '.go', '.rs', '.java']);
const IGNORED_DIRS = new Set(['node_modules', '.git', 'dist', 'build', '.next', 'coverage', '.turbo', 'vendor']);
const MAX_FILE_BYTES = 512 * 1024;
const MAX_FILES = 5000;
const MAX_CHUNKS = 12000;
const CHUNK_SIZE = 1000;
const CHUNK_OVERLAP = 200;
const EMBEDDING_BATCH_SIZE = 64;

export function isSensitiveFile(fileName) {
  return /^\.env(?:\.|$)/i.test(fileName) ||
    /(^|\.)((credentials?)|(secrets?)|(private[-_]?key)|(service[-_]?account))($|\.)/i.test(fileName) ||
    /\.(pem|key|p12|pfx|keystore)$/i.test(fileName);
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

export function cosineSimilarity(a, b) {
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
  constructor(rootDir, embeddings = null) {
    this.rootDir = path.resolve(rootDir);
    this.records = [];
    if (embeddings) {
      this.embeddings = embeddings;
      return;
    }
    const apiKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY || process.env.GOOGLE_API_KEY;
    if (!apiKey) throw new Error('Set GOOGLE_GENERATIVE_AI_API_KEY to enable codebase semantic search.');
    this.embeddings = new GoogleGenerativeAIEmbeddings({
      model: process.env.ZENITSU_EMBEDDING_MODEL || 'gemini-embedding-001',
      apiKey,
    });
  }

  async index() {
    console.log('Indexing codebase for semantic search...');
    try {
      const files = await collectFiles(this.rootDir);
      const documents = [];
      for (const file of files) {
        try {
          const content = await fs.readFile(file, 'utf8');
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
        const vectors = await this.embeddings.embedDocuments(batch.map((item) => item.content));
        if (vectors.length !== batch.length || vectors.some((vector) => !vector?.length)) {
          throw new Error('The embedding service returned incomplete results. Check your API key and quota.');
        }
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
      const queryVector = await this.embeddings.embedQuery(query);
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
