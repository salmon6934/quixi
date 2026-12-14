import test from 'node:test';
import assert from 'node:assert/strict';
import { ToolRegistry } from '../src/tools/registry.js';
import { extractResponseStatus, selectToolsForMessages } from '../src/assistant/agentRunner.js';
import { createTypeTextTool } from '../src/tools/apps/typeText.js';

test('ToolRegistry validates arguments and rejects unknown tools', async () => {
  const registry = new ToolRegistry({ logger: { info() {}, warn() {}, error() {} } });
  registry.register({
    name: 'echo_note',
    description: 'Echoes a note',
    parameters: {
      type: 'object',
      properties: { text: { type: 'string', minLength: 1 } },
      required: ['text'],
      additionalProperties: false,
    },
    async execute({ text }) {
      return { echoed: text };
    },
  });

  const unknown = await registry.execute('nonexistent_tool', {});
  assert.equal(unknown.ok, false);
  assert.equal(unknown.error.code, 'UNKNOWN_TOOL');

  const invalidMissing = await registry.execute('echo_note', {});
  assert.equal(invalidMissing.ok, false);
  assert.equal(invalidMissing.error.code, 'INVALID_TOOL_ARGUMENTS');

  const invalidExtra = await registry.execute('echo_note', { text: 'hi', extra: 1 });
  assert.equal(invalidExtra.ok, false);
  assert.equal(invalidExtra.error.code, 'INVALID_TOOL_ARGUMENTS');

  const valid = await registry.execute('echo_note', { text: 'hello' });
  assert.equal(valid.ok, true);
  assert.deepEqual(valid.result, { echoed: 'hello' });
  assert.equal(registry.getLogs(5).length, 4);
});

test('selectToolsForMessages filters tools by intent and extractResponseStatus parses tags', () => {
  const defs = [
    { name: 'open_application' },
    { name: 'search_web' },
    { name: 'get_current_datetime' },
    { name: 'search_files' },
    { name: 'summarize_document' },
  ];

  const qa = selectToolsForMessages([{ role: 'user', content: 'Explain recursion simply.' }], defs);
  assert.deepEqual(qa, []);

  const release = selectToolsForMessages([{ role: 'user', content: 'When is Dune being released?' }], defs);
  assert.deepEqual(
    release.map((d) => d.name),
    ['search_web', 'get_current_datetime']
  );

  const resume = selectToolsForMessages([{ role: 'user', content: 'Check my resume skills.' }], defs);
  assert.deepEqual(
    resume.map((d) => d.name),
    ['search_files', 'summarize_document']
  );

  const followUp = extractResponseStatus('Which file should I open? [[STATUS:FOLLOWUP]]');
  assert.equal(followUp.expectsFollowUp, true);
  assert.equal(followUp.content, 'Which file should I open?');

  const answered = extractResponseStatus('Done! Opened Discord. [[STATUS:ANSWERED]]');
  assert.equal(answered.expectsFollowUp, false);
  assert.equal(answered.content, 'Done! Opened Discord.');
});

test('selectToolsForMessages routes typing intents to type_text and createTypeTextTool executes safely', async () => {
  const defs = [
    { name: 'open_application' },
    { name: 'type_text' },
    { name: 'search_web' },
  ];

  const typing = selectToolsForMessages(
    [{ role: 'user', content: 'Type hello world and press enter' }],
    defs
  );
  assert.deepEqual(
    typing.map((d) => d.name),
    ['type_text']
  );

  let capturedCall = null;
  const tool = createTypeTextTool({
    execFileFn: async (exe, args) => {
      capturedCall = { exe, args };
      return { stdout: '', stderr: '' };
    },
  });

  const res = await tool.execute({ text: 'Hello + %world!', pressEnter: true });
  assert.equal(res.typed, true);
  assert.equal(res.pressEnter, true);
  assert.equal(capturedCall.exe, 'powershell.exe');
  assert.ok(capturedCall.args.join(' ').includes('{ENTER}'));
});
