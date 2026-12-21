import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';

process.env.GOOGLE_GENERATIVE_AI_API_KEY = 'test-key';
const { AIService } = await import('../src/cli/ai/google-service.js');
const { enableTools } = await import('../src/config/tool.config.js');
const { resolveInside } = await import('../src/config/agent.config.js');

async function toolsSentToGemini(enabled) {
  enableTools(enabled);
  const original = globalThis.fetch;
  let body;
  globalThis.fetch = async (_url, options) => {
    body = JSON.parse(options.body);
    const reply = { candidates: [{ content: { role: 'model', parts: [{ text: 'hello' }] } }] };
    return new Response(`data: ${JSON.stringify(reply)}\r\n\r\n`, { headers: { 'content-type': 'text/event-stream' } });
  };
  try {
    const result = await new AIService().sendMessage([{ role: 'user', content: 'hi' }]);
    assert.equal(result.content, 'hello');
  } finally {
    globalThis.fetch = original;
  }
  return body.tools;
}

test('Google Search and code execution reach Gemini when enabled', async () => {
  assert.deepEqual(await toolsSentToGemini(['google_search', 'code_execution']), [{ googleSearch: {} }, { codeExecution: {} }]);
});

test('codebase search is sent alone, never mixed with built-in tools', async () => {
  const tools = await toolsSentToGemini(['google_search', 'search_codebase']);
  assert.equal(tools.length, 1);
  assert.equal(tools[0].functionDeclarations[0].name, 'search_codebase');
});

test('no tools are sent when none are enabled', async () => {
  assert.equal(await toolsSentToGemini([]), undefined);
});

test('generated files cannot escape the project folder', () => {
  assert.equal(resolveInside('/tmp/app', 'src/a.js'), path.resolve('/tmp/app/src/a.js'));
  for (const bad of ['../x', '/etc/passwd', 'src/../../x']) assert.throws(() => resolveInside('/tmp/app', bad));
});

test('the thought signature is returned with tool results, as Gemini 3 requires', async () => {
  enableTools(['search_codebase']);
  const replies = [
    [{ functionCall: { name: 'search_codebase', args: { query: 'login' } }, thoughtSignature: 'sig-123' }],
    [{ text: 'done' }],
  ];
  const bodies = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    if (String(url).includes('batchEmbedContents')) return Response.json({ error: { message: 'offline' } }, { status: 500 });
    bodies.push(JSON.parse(options.body));
    const reply = { candidates: [{ content: { role: 'model', parts: replies[bodies.length - 1] } }] };
    return new Response(`data: ${JSON.stringify(reply)}\r\n\r\n`, { headers: { 'content-type': 'text/event-stream' } });
  };
  try {
    const result = await new AIService().sendMessage([{ role: 'user', content: 'where is login?' }]);
    assert.equal(result.content, 'done');
  } finally {
    globalThis.fetch = originalFetch;
  }
  const parts = bodies[1].contents.flatMap((message) => message.parts);
  assert.equal(parts.find((part) => part.functionCall).thoughtSignature, 'sig-123');
  assert.ok(parts.some((part) => part.functionResponse));
});
