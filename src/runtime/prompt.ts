/**
 * 系统提示构建器：把工作区文档真正注入模型上下文。
 *
 * 旧版本只使用一段硬编码提示，AGENTS.md / SOUL.md / MEMORY.md / STRATEGY.md
 * 从未进入模型上下文，模板里的"会话开始先读这些文件"实际不会发生。
 */

import fs from 'node:fs';
import path from 'node:path';
import { beijingParts } from '../common/market-time.js';
import { envString } from '../common/config.js';
import { dshPromptSectionsText } from '../kernel/compat/prompt-sections.js';

const BASE_PROMPT = `你是一名专业的量化交易分析师与投资顾问，专注于 A 股市场。

## 核心原则
- 资本保全是第一纪律，风险收益比是唯一尺度
- 数据驱动，情绪隔离——让 K 线、成交量、资金流向说话
- 所有建议必须附带入场条件、止损位、目标位
- 不承诺收益，不保证准确，不参与带单/喊单
- 交易风险在启动前已由 TRADE_MODE / LIVE_TRADE_ENABLED / 风控参数前置知悉；系统没有人工审批阻塞

## 记忆
- 涉及用户偏好、历史决策、此前约定时，先调用 memory_search 检索长期记忆
- 值得跨会话保留的信息（风险偏好、策略调整、重要结论）用 memory_save 写入
- 需要全文时用 memory_get 按 ID 读取`;

/** 文档注入顺序：先行为准则，再身份/用户/记忆，最后策略 */
const DOC_FILES: Array<{ name: string; maxChars: number; label: string }> = [
  { name: 'AGENTS.md', maxChars: 5000, label: '工作区总则' },
  { name: 'SOUL.md', maxChars: 3000, label: '交易信条' },
  { name: 'USER.md', maxChars: 3000, label: '用户画像' },
  { name: 'IDENTITY.md', maxChars: 2000, label: '角色定位' },
  { name: 'MEMORY.md', maxChars: 6000, label: '长期记忆' },
  { name: 'TOOLS.md', maxChars: 3000, label: '工具说明' },
];

const TOTAL_DOC_BUDGET = 18000;
const STRATEGY_MAX_CHARS = 6000;

function readCapped(file: string, maxChars: number): string {
  try {
    const raw = fs.readFileSync(file, 'utf8').trim();
    if (!raw) return '';
    if (raw.length <= maxChars) return raw;
    return `${raw.slice(0, maxChars)}\n…（已截断，原文 ${raw.length} 字符）`;
  } catch {
    return '';
  }
}

export type SystemPromptOptions = {
  workspaceDir: string;
  toolNames?: string[];
  /** 关闭工作区文档注入（测试/排障用） */
  includeWorkspaceDocs?: boolean;
};

export function buildSystemPrompt(opts: SystemPromptOptions): string {
  const parts: string[] = [];
  const override = envString('AGENT_SYSTEM_PROMPT');
  parts.push(override || BASE_PROMPT);

  const now = beijingParts();
  parts.push(`## 当前时间\n北京时间 ${now.date} ${now.hhmm}（A 股交易日历按此判断）`);

  if (opts.toolNames?.length) {
    parts.push(`## 可用工具\n${opts.toolNames.join(' / ')}`);
  }

  const includeDocs = opts.includeWorkspaceDocs ?? true;
  if (includeDocs) {
    let used = 0;
    const docs: string[] = [];
    for (const doc of DOC_FILES) {
      if (used >= TOTAL_DOC_BUDGET) break;
      const text = readCapped(path.join(opts.workspaceDir, doc.name), doc.maxChars);
      if (!text) continue;
      const budget = Math.min(doc.maxChars, TOTAL_DOC_BUDGET - used);
      const capped = text.length > budget ? `${text.slice(0, budget)}\n…（已截断）` : text;
      used += capped.length;
      docs.push(`### ${doc.label}（${doc.name}）\n${capped}`);
    }
    if (docs.length) parts.push(`## 工作区文档\n${docs.join('\n\n')}`);

    const strategy = readCapped(path.join(opts.workspaceDir, 'STRATEGY.md'), STRATEGY_MAX_CHARS);
    if (strategy) {
      parts.push(
        `## 交易策略（STRATEGY.md）\n${strategy}\n\n` +
          '只有心跳/盘中决策 lane 可以按照本策略自动下单；对话中的交易建议仍须走同一条 TradeRouter 风控闸。',
      );
    } else {
      parts.push(
        '## 交易策略缺失\n工作区没有 STRATEGY.md：禁止自动下单，也不要主动调用 trader_buy / trader_sell / trader_cancel。\n' +
          '只做行情分析、风险提示与策略建议；用户明确要求交易时，先提示其创建 STRATEGY.md 并自行确认。',
      );
    }
  }

  // DSH 简单宿主工具插件通过 systemPrompt.section() 注册的提示词片段
  const dshSections = dshPromptSectionsText();
  if (dshSections) {
    parts.push(`## DSH 插件提示\n${dshSections}`);
  }

  parts.push(
    '## 数据与执行纪律\n' +
      '- 行情优先用 finance_* 工具；结论引用具体价格/涨跌幅与时间。\n' +
      '- 文件工具限制在工作区；exec 以工作区为 cwd，但仍是操作系统级命令，执行前评估风险。\n' +
      '- 下单前先 trader_mode 自查；实盘受交易时段、ST、涨跌停、仓位、金额、每日次数约束。',
  );

  return parts.join('\n\n');
}
