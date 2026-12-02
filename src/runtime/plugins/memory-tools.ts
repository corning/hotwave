/**
 * memory-tools 插件：把长期记忆工具真正接到 Agent。
 *
 * 旧版本只有 MemoryManager 类和工具定义，两者从未注册到运行时，
 * 模型无法调用 memory_search / memory_get / memory_save。
 */

import path from 'node:path';
import { createLegacyAdapter } from './adapt-legacy.js';
import { memorySearchTool, memoryGetTool, memorySaveTool } from '../../tools/builtin.js';

export function createMemoryPlugin(memory: any, workspaceDir: string, out?: any[]) {
  const adapt = createLegacyAdapter(() => ({
    workspaceDir,
    sessionKey: 'sdk',
    memory,
  }));

  return {
    name: 'memory-tools',
    inject: ['tools'],
    async apply(ctx: any) {
      const registry = ctx.get('tools');
      for (const tool of [memorySearchTool, memoryGetTool, memorySaveTool]) {
        const def = adapt(tool, { timeoutMs: 15_000, workspaceDir });
        registry.register(def);
        out?.push(def);
      }
      console.log('[memory-tools] apply done, registered=3 base=' + path.join(workspaceDir, 'memory'));
    },
  };
}
