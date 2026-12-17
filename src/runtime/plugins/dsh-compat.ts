/**
 * DSH 兼容插件（默认常驻启用）
 *
 * 启动时总会初始化 cordis 宿主；插件清单：DSH_PLUGINS="pkg1,pkg2"（逗号分隔），或 config/dsh-plugins.json：
 *   [{"package":"@deepseek-ai/dsh-tool-xxx","config":{...}}]
 *   （先在该目录 pnpm add 你要用的插件包）
 *
 * 工具名固定加前缀 "dsh_" 以免与 hotwave 自有工具冲突。
 */
// 动态导入：兼容层常驻启用，但 DSH 包缺失时降级为告警，不阻塞主链路
import {
  inspectDshPlugin,
  readDshPluginSpecs,
  type DshPluginSpec,
} from '../../common/dsh-plugins.js';
import {
  clearDshPromptSections,
  setDshPromptSections,
} from '../../kernel/compat/prompt-sections.js';

export function createDshCompatPlugin() {
  return {
    name: 'dsh-compat',
    inject: ['tools'],
    async apply(ctx: any) {
      const specs = readDshPluginSpecs();
      if (specs.length === 0) {
        console.log('[dsh-compat] 宿主已就绪（未配置插件；可用 DSH_PLUGINS、hotwave plugin install 或 config/dsh-plugins.json 指定）');
        return;
      }

      let host: any;
      let createDshHost: any;
      let mirrorDshTools: any;
      try {
        ({ createDshHost } = await import('../../kernel/compat/dsh-host.js'));
        ({ mirrorDshTools } = await import('../../kernel/compat/mirror.js'));
        host = await createDshHost(specs);
      } catch (e) {
        console.warn('[dsh-compat] 宿主初始化失败（可能缺少 @deepseek-ai/* 依赖）:', (e as Error).message);
        return;
      }

      for (const spec of specs) {
        const info = inspectDshPlugin(spec.package);
        for (const w of info.warnings) console.warn('[dsh-compat] ' + spec.package + ' 警告: ' + w);
        for (const e of info.errors) console.warn('[dsh-compat] ' + spec.package + ' 错误: ' + e);
      }

      console.log(
        '[dsh-compat] 挂载 ' + host.loaded.length + '/' + specs.length + ' 个 DSH 插件' +
          (host.failed.length ? '，失败: ' + host.failed.map((f: any) => f.pkg + '(' + f.reason + ')').join('; ') : ''),
      );

      const prefix = 'dsh_';
      const result = mirrorDshTools(ctx.get('tools'), host.definitions(), { prefix });
      console.log(
        '[dsh-compat] 镜像工具 ' + result.registered.length + ' 个: ' + result.registered.join(',') +
          (result.skipped.length ? ' | 跳过: ' + result.skipped.join(',') : ''),
      );

      // 收集插件通过 systemPrompt.section() 注册的提示词片段，注入 hotwave 系统提示
      const sections = host.promptSections();
      setDshPromptSections(
        sections.map((sec: any) => ({
          name: String(sec.name),
          order: Number.isFinite(sec.order) ? sec.order : 0,
          text: sec.text,
          interpolate: sec.interpolate,
        })),
      );
      if (sections.length) {
        console.log(
          '[dsh-compat] 注册提示词片段 ' + sections.length + ' 个: ' +
            sections.map((s: any) => s.name).join(','),
        );
      }

      ctx.effect(() => {
        clearDshPromptSections();
        void host!.dispose();
      });
    },
  };
}
