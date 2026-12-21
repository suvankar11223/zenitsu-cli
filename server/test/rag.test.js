import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { CodebaseIndexer, isSensitiveFile, redactSecrets, splitText } from '../src/ai/rag.js';

// Turns text into a small word-count vector, so ranking is predictable without an API key.
const WORDS = ['login', 'token', 'colour', 'button'];
const embed = (text) => WORDS.map((word) => text.toLowerCase().split(word).length - 1 + 0.001);
const fakeEmbed = async (texts) => texts.map(embed);

function createIndexer(dir, embedBatch = fakeEmbed) {
  process.env.GOOGLE_GENERATIVE_AI_API_KEY = 'test-key';
  const indexer = new CodebaseIndexer(dir);
  indexer.embedBatch = embedBatch;
  return indexer;
}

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
  const [first] = await createIndexer(dir).search('where is the login token', 1);
  assert.equal(first.source, 'auth.js');
});

test('secrets and dependencies are never indexed', async () => {
  const dir = await project({
    'app.js': 'login',
    '.env': 'KEY=1',
    'credentials.json': '{"login":1}',
    'node_modules/x/index.js': 'login',
  });
  const indexer = createIndexer(dir);
  await indexer.index();
  assert.deepEqual(indexer.records.map((record) => record.source), ['app.js']);
  assert.ok(isSensitiveFile('.env.local') && isSensitiveFile('server.pem') && !isSensitiveFile('app.js'));
});

test('an incomplete embedding response fails instead of indexing blanks', async () => {
  const indexer = createIndexer(await project({ 'app.js': 'login' }));
  delete indexer.embedBatch; // use the real method against a stubbed network
  const original = globalThis.fetch;
  globalThis.fetch = async () => Response.json({ embeddings: [{ values: [] }] });
  try {
    assert.equal(await indexer.index(), false);
    assert.equal(indexer.records.length, 0);
  } finally {
    globalThis.fetch = original;
  }
});

test('batches stay within the 100 texts Gemini accepts', async () => {
  const sizes = [];
  const indexer = createIndexer(await project({ 'app.js': 'login '.repeat(40000) }), async (texts) => {
    sizes.push(texts.length);
    return fakeEmbed(texts);
  });
  assert.equal(await indexer.index(), true);
  assert.ok(sizes.length > 1 && Math.max(...sizes) <= 100);
});

test('secrets inside source files are redacted before they are sent', () => {
  const fakeGoogleKey = `AIza${'x'.repeat(35)}`;
  const cases = [
    'const API_KEY = "abcd1234efgh"',
    '{"password": "correct horse battery"}',
    `call(${fakeGoogleKey})`,
    `token ghp_${'a'.repeat(36)}`,
    'postgres://admin:hunter22@db.example.com/app',
    '-----BEGIN PRIVATE KEY-----\nMIIabc\n-----END PRIVATE KEY-----',
  ];
  const secrets = ['abcd1234efgh', 'correct horse', fakeGoogleKey, 'ghp_a', 'hunter22', 'MIIabc'];
  cases.forEach((text, i) => {
    const out = redactSecrets(text);
    assert.ok(out.includes('[REDACTED') && !out.includes(secrets[i]), out);
  });
  const code = 'const token = await getToken(user);\nconst password = req.body.password;';
  assert.equal(redactSecrets(code), code);
});

test('long text is split into overlapping chunks', () => {
  const chunks = splitText('a'.repeat(2500));
  assert.equal(chunks.length, 3);
  assert.ok(chunks.every((chunk) => chunk.length <= 1000));
});
