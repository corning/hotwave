import test from 'node:test';
import assert from 'node:assert/strict';
import { defineTool, ToolRegistry } from '../src/kernel/tools.js';
import { runAgent } from '../src/kernel/agent-loop.js';

function turnStream(turn: { events?: any[]; message: any }) {
  return {
    async *[Symbol.asyncIterator]() {
      for (const event of turn.events ?? []) yield event;
    },
    async result() {
      return turn.message;
    },
  };
}

test('Agent Loop 执行工具调用并在下一轮给出最终文本', async () => {
  const registry = new ToolRegistry();
  let executed = 0;
  registry.register(defineTool({
    name: 'echo',
    description: 'echo',
    parameters: { value: { type: 'string', required: true } },
    output: { schema: { text: { type: 'string', required: true } }, render: (_a, v: any) => [{ type: 'text', text: v.text }] },
    async execute(args: any) {
      executed += 1;
      return { text: 'echo:' + args.value };
    },
  }));

  const turns = [
    {
      events: [{ type: 'text_delta', delta: '思考' }],
      message: {
        role: 'assistant',
        content: [{ type: 'toolCall', id: 'c1', name: 'echo', arguments: { value: 'hi' } }],
        usage: { input: 1, output: 1, totalTokens: 2 },
      },
    },
    {
      events: [{ type: 'text_delta', delta: '最终结论' }],
      message: { role: 'assistant', content: [{ type: 'text', text: '最终结论' }], usage: { input: 1, output: 1, totalTokens: 2 } },
    },
  ];
  let call = 0;
  const streamFn: any = () => turnStream(turns[call++]);

  const events: string[] = [];
  const result = await runAgent({
    model: { id: 'fake' },
    apiKey: 'x',
    systemPrompt: 'sys',
    registry,
    maxTurns: 3,
    streamFn,
    onEvent: (e) => { events.push(e.type); },
  });

  assert.equal(executed, 1);
  assert.equal(result.toolCallCount, 1);
  assert.equal(result.text, '最终结论');
  assert.ok(events.includes('tool_start'));
  assert.ok(events.includes('tool_end'));
  assert.ok(events.includes('final'));
});

test('Agent Loop 被外部 abort 后不再额外调用模型', async () => {
  const registry = new ToolRegistry();
  const controller = new AbortController();
  controller.abort();
  let calls = 0;
  const streamFn: any = () => { calls += 1; return turnStream({ message: { role: 'assistant', content: [] } }); };
  const result = await runAgent({
    model: { id: 'fake' },
    apiKey: 'x',
    systemPrompt: 'sys',
    registry,
    streamFn,
    signal: controller.signal,
    onEvent: () => {},
  });
  assert.equal(calls, 0);
  assert.equal(result.text, '');
});
