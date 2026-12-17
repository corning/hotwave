/**
 * DSH 兼容宿主（cordis shim）
 *
 * 目标：让 DSH 生态里"只依赖 tools / systemPrompt / sessionProjections 等少量服务"的
 * 简单宿主工具插件能被 hotwave 加载：工具自动进入 hotwave 工具注册表，
 * systemPrompt 的 section() 注册会被收集并注入 hotwave 的系统提示词。
 *
 * 实现方式：**内嵌真正的 cordis + DSH ToolsService**（而不是自己仿造），原因：
 *  - DSH 插件包自己 import @deepseek-ai/dsh-tools，defineTool/ToolsService 都来自那边；
 *    宿主侧只要提供 cordis 语义 + 它 inject 的服务，插件就能跑。
 *  - cordis 自带 Config（schemastery）校验、inject 门控、生命周期，省去仿造。
 *
 * 不支持的：dsh.bundle.patch / cordis.patch.yml、客户端 UI 插件、session/agent/llm/fs 等
 * 完整服务。插件入口通过 hotwave 的受管理插件目录解析（~/.hotwave/plugins）。
 */
import { Context, Service } from '@deepseek-ai/cordis';
import ToolsService from '@deepseek-ai/dsh-tools';
import { ensureCompatPeerLinks, resolveDshPluginModule, type DshPluginSpec } from '../../common/dsh-plugins.js';

export type { DshPluginSpec };

type PromptSectionEntry = {
  name: string;
  order: number;
  text: string | ((context: any) => string);
  interpolate?: boolean;
  complete?: boolean;
};

/**
 * DSH 需要的 systemPrompt 服务。
 * - section() 注册的提示词片段会被收集，由 promptSections() 提供给 hotwave 注入；
 * - tools() 是 ToolsService 构造时使用的工具集提供者，hotwave 用不到，保持空操作。
 */
class StubSystemPrompt extends Service {
  private sections = new Map<string, PromptSectionEntry>();

  constructor(ctx: any) {
    super(ctx, 'systemPrompt');
  }

  tools(_cb?: any) {
    return () => undefined;
  }

  section(entry: PromptSectionEntry): () => void {
    const copy: PromptSectionEntry = { ...entry };
    this.sections.set(copy.name, copy);
    return () => {
      // 只删除自己注册的那个实例，避免同名覆盖后被旧 disposer 误删
      if (this.sections.get(copy.name) === copy) this.sections.delete(copy.name);
    };
  }

  list(): PromptSectionEntry[] {
    return [...this.sections.values()].sort((a, b) => {
      if (a.order !== b.order) return a.order - b.order;
      return a.name < b.name ? -1 : a.name > b.name ? 1 : 0;
    });
  }
}

/** sessionProjections 桩：DSH 的投影注册，hotwave 不做投影，接受并忽略 */
class StubSessionProjections extends Service {
  constructor(ctx: any) {
    super(ctx, 'sessionProjections');
  }
  async register(_unit: any) {
    return () => undefined;
  }
}

export type PromptSection = PromptSectionEntry;

export type DshHost = {
  ctx: any;
  /** 已注册工具的模型可见 schema */
  schemas(): Array<{ name: string; description: string; parameters: any }>;
  /** 原始 ToolDefinition 列表（含 execute/render） */
  definitions(): any[];
  /** 已成功挂载的插件名 */
  loaded: string[];
  /** 挂载失败的插件（含原因，便于排障） */
  failed: Array<{ pkg: string; reason: string }>;
  /** 插件通过 systemPrompt.section() 注册的提示词片段 */
  promptSections(options?: { includeComplete?: boolean }): PromptSection[];
  dispose(): Promise<void>;
};

export async function createDshHost(plugins: DshPluginSpec[] = []): Promise<DshHost> {
  // 让插件内的 @deepseek-ai/dsh-tools / cordis / schemastery 解析到 HotWave 内置的同一份
  ensureCompatPeerLinks();
  const ctx: any = new Context();
  await ctx.plugin(StubSystemPrompt);
  await ctx.plugin(StubSessionProjections);
  await ctx.plugin(ToolsService);

  const loaded: string[] = [];
  const failed: Array<{ pkg: string; reason: string }> = [];

  for (const spec of plugins) {
    try {
      const resolved = resolveDshPluginModule(spec.package);
      if (!resolved) {
        failed.push({
          pkg: spec.package,
          reason: '未找到插件包（可用 hotwave plugin install 安装到 ~/.hotwave/plugins）',
        });
        continue;
      }
      const mod: any = await import(resolved.modulePath);
      const plugin = mod.default ?? mod;
      if (typeof plugin !== 'function' && typeof plugin?.apply !== 'function') {
        failed.push({ pkg: spec.package, reason: '插件入口未导出 apply 函数或插件对象' });
        continue;
      }
      await ctx.plugin(plugin, spec.config ?? {});
      loaded.push(spec.package);
    } catch (e) {
      failed.push({ pkg: spec.package, reason: (e as Error).message });
    }
  }

  const definitions = () => (ctx.tools.definitions?.() ?? []) as any[];
  const schemas = () =>
    (ctx.tools.schemas?.() ?? []).map((s: any) => ({
      name: s.name,
      description: s.description,
      parameters: s.parameters,
    }));

  return {
    ctx,
    schemas,
    definitions,
    loaded,
    failed,
    promptSections(options?: { includeComplete?: boolean }) {
      const sp = ctx.get('systemPrompt') as StubSystemPrompt | undefined;
      if (!sp || typeof sp.list !== 'function') return [];
      const all = sp.list();
      return options?.includeComplete ? all : all.filter((s) => !s.complete);
    },
    async dispose() {
      try {
        await ctx.fiber?.dispose?.();
      } catch {
        /* ignore */
      }
    },
  };
}
