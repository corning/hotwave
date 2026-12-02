/**
 * trade-tools 插件（自研 kernel）
 *
 * 写类工具统一经 TradeRouter 的写锁与风控闸；不再有人工审批分支
 * （量化交易时间敏感，风险在启动前通过 TRADE_MODE / 风控参数前置知悉）。
 */

import type { LegacyTool } from './adapt-legacy.js';
import { createLegacyAdapter } from './adapt-legacy.js';
import { envBool } from '../../common/config.js';

const TIMEOUTS: Record<string, number> = {
  trader_buy: 45_000, trader_sell: 45_000, trader_cancel: 30_000, trader_login: 60_000,
};
const DEFAULT_TIMEOUT = 15_000;
const WRITE_TOOLS = new Set(['trader_buy', 'trader_sell', 'trader_cancel', 'trader_login']);

/** 下单串行锁由 TradeRouter 统一持有（覆盖工具、HTTP 清仓、WS 清仓三条入口）。 */
export function createTradePlugin(tools: LegacyTool[], out?: any[]) {
  const adapt = createLegacyAdapter();
  const dryRun = envBool('TRADE_DRY_RUN', false); // 生产默认 false：直接执行；测试置 true 保护账户

  return {
    name: 'trade-tools',
    inject: ['tools'],
    async apply(ctx: any) {
      const registry = ctx.get('tools');
      for (const tool of tools) {
        const def = adapt(tool, { timeoutMs: TIMEOUTS[tool.name] ?? DEFAULT_TIMEOUT });
        const original = def.execute;
        def.execute = async (args: any, exec: any) => {
          if (WRITE_TOOLS.has(tool.name) && dryRun) {
            return { text: '[dry-run] ' + tool.name + ' 未真实执行（TRADE_DRY_RUN=true）。参数：' + JSON.stringify(args), dryRun: true };
          }
          return original(args, exec);
        };
        registry.register(def);
        out?.push(def);
      }
      console.log('[trade-tools] apply done, registered=' + tools.length + ', writeMode=' + (dryRun ? 'dry-run' : 'REAL'));
    },
  };
}
