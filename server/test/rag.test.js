import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { CodebaseIndexer, isSensitiveFile, splitText } from '../src/ai/rag.js';

// Turns text into a small word-count vector, so ranking is predictable without an API key.
const WORDS = ['login', 'token', 'colour', 'button'];
const embed = (text) => WORDS.map((word) => text.toLowerCase().split(word).length - 1 + 0.001);
const fakeEmbeddings = {
  embedDocuments: async (texts) => texts.map(embed),
  embedQuery: async (text) => embed(text),
};

async function project(files) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'zenitsu-'));
  for (const [name, content] of Object.entries(files)) {
    await fs.mkdir(path.dirname(path.join(dir, name)), { recursive: true });
    await fs.writeFile(path.join(dir, name), content);
  }
  return dir;
}

test('search ranks the most relevant file first', async () => {
  const dir = await project({
    'auth.js': 'function login() { return token; }',
    'ui.js': 'const button = { colour: "red" };',
  });
  const [first] = await new CodebaseIndexer(dir, fakeEmbeddings).search('where is the login token', 1);
  assert.equal(first.source, 'auth.js');
});

test('secrets and dependencies are never indexed', async () => {
  const dir = await project({
    'app.js': 'login',
    '.env': 'KEY=1',
    'credentials.json': '{"login":1}',
    'node_modules/x/index.js': 'login',
  });
  const indexer = new CodebaseIndexer(dir, fakeEmbeddings);
  await indexer.index();
  assert.deepEqual(indexer.records.map((record) => record.source), ['app.js']);
  assert.ok(isSensitiveFile('.env.local') && isSensitiveFile('server.pem') && !isSensitiveFile('app.js'));
});

test('an incomplete embedding response fails instead of indexing blanks', async () => {
  const dir = await project({ 'app.js': 'login' });
  const indexer = new CodebaseIndexer(dir, { ...fakeEmbeddings, embedDocuments: async () => [[]] });
  assert.equal(await indexer.index(), false);
  assert.equal(indexer.records.length, 0);
});

test('long text is split into overlapping chunks', () => {
  const chunks = splitText('a'.repeat(2500));
  assert.equal(chunks.length, 3);
  assert.ok(chunks.every((chunk) => chunk.length <= 1000));
});
