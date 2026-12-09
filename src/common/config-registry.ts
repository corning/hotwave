/**
 * 可配置项清单（CLI `hotwave config/set/get` 的唯一真值来源）
 *
 * 这里只登记 **已经存在** 的 `.env` 变量，不引入新配置项。
 * 每个条目声明：类型、默认值、可选枚举/范围、是否敏感（展示时打码）。
 */

export type ConfigKind = 'string' | 'secret' | 'int' | 'number' | 'bool' | 'enum' | 'list' | 'hhmm';

export type ConfigSpec = {
  key: string;
  kind: ConfigKind;
  /** 分组标题，仅用于展示 */
  group: string;
  /** 默认值（描述用；运行时的默认仍以代码为准） */
  default?: string;
  enumValues?: readonly string[];
  min?: number;
  max?: number;
  /** 一句话说明 */
  doc: string;
};

const GROUPS = {
  model: '模型',
  runtime: '运行时',
  agent: 'Agent',
  trade: '交易与风控',
  monitor: '监控',
  heartbeat: '心跳',
  channels: 'IM 渠道',
  ocr: 'OCR',
  plugin: 'DSH 插件',
} as const;

export const CONFIG_SPECS: readonly ConfigSpec[] = [
  // ===== 模型 =====
  { key: 'HOTWAVE_PROVIDER', kind: 'enum', group: GROUPS.model, default: 'anthropic', enumValues: ['anthropic', 'openai', 'google'], doc: '模型服务商' },
  { key: 'HOTWAVE_MODEL', kind: 'string', group: GROUPS.model, doc: '模型 ID（必填，需与 provider 匹配）' },
  { key: 'HOTWAVE_BASE_URL', kind: 'string', group: GROUPS.model, doc: '代理或兼容端点地址，留空用官方默认' },
  { key: 'ANTHROPIC_API_KEY', kind: 'secret', group: GROUPS.model, doc: 'Anthropic Key（provider=anthropic 时必填）' },
  { key: 'OPENAI_API_KEY', kind: 'secret', group: GROUPS.model, doc: 'OpenAI 兼容 Key（provider=openai/google 时必填）' },
  { key: 'AGENT_SYSTEM_PROMPT', kind: 'string', group: GROUPS.model, doc: '覆盖内置基础人格提示' },

  // ===== 运行时 =====
  { key: 'AGENT_RUNTIME_HOST', kind: 'string', group: GROUPS.runtime, default: '127.0.0.1', doc: 'HTTP/WS 监听地址（0.0.0.0 允许局域网访问）' },
  { key: 'AGENT_RUNTIME_PORT', kind: 'int', group: GROUPS.runtime, default: '8791', min: 1, max: 65535, doc: 'HTTP 与 /ws 共用端口' },
  { key: 'HOTWAVE_GW_TOKEN', kind: 'secret', group: GROUPS.runtime, doc: '管理员 Token（留空时首次启动自动生成）' },
  { key: 'HOTWAVE_PUBLIC_URL', kind: 'string', group: GROUPS.runtime, doc: '配对二维码使用的主机地址（Tailscale 域名或局域网 IP）' },
  { key: 'HOTWAVE_HOME', kind: 'string', group: GROUPS.runtime, default: '~/.hotwave', doc: '数据根目录' },
  { key: 'AGENT_WORKSPACE', kind: 'string', group: GROUPS.runtime, default: 'HOTWAVE_HOME/workspace', doc: 'Agent 工作区目录' },

  // ===== Agent =====
  { key: 'AGENT_MAX_TURNS', kind: 'int', group: GROUPS.agent, default: '6', min: 1, doc: '单次 run 最大轮次' },
  { key: 'AGENT_MAX_TOKENS', kind: 'int', group: GROUPS.agent, default: '8192', min: 1, doc: '单轮输出上限' },

  // ===== 交易与风控 =====
  { key: 'TRADE_MODE', kind: 'enum', group: GROUPS.trade, default: 'paper', enumValues: ['paper', 'live'], doc: '交易模式：模拟盘 / 实盘' },
  { key: 'LIVE_TRADE_ENABLED', kind: 'bool', group: GROUPS.trade, default: 'false', doc: '实盘第二道开关，与 TRADE_MODE=live 同时满足才真实下单' },
  { key: 'TRADE_DRY_RUN', kind: 'bool', group: GROUPS.trade, default: 'false', doc: 'true 时写类交易工具只预演' },
  { key: 'PAPER_INITIAL_CASH', kind: 'number', group: GROUPS.trade, default: '1000000', min: 1, doc: '模拟盘初始资金（元）' },
  { key: 'MAX_POSITION_RATIO', kind: 'number', group: GROUPS.trade, default: '0.3', min: 0, max: 1, doc: '单票仓位上限（占总资产比例）' },
  { key: 'MAX_ORDER_AMOUNT', kind: 'number', group: GROUPS.trade, default: '100000', min: 1, doc: '单笔金额上限（元）' },
  { key: 'LIVE_TRADE_SESSION_ONLY', kind: 'bool', group: GROUPS.trade, default: 'true', doc: '实盘仅允许在交易时段下单' },
  { key: 'MAX_LIVE_ORDERS_PER_DAY', kind: 'int', group: GROUPS.trade, default: '20', min: 1, doc: '实盘每日下单次数上限' },
  { key: 'STOCK_ACCOUNT_USERNAME', kind: 'string', group: GROUPS.trade, doc: '东方财富资金账号' },
  { key: 'STOCK_ACCOUNT_PASSWORD', kind: 'secret', group: GROUPS.trade, doc: '东方财富账号密码（仅实盘登录/查询需要）' },

  // ===== 监控 =====
  { key: 'MONITOR_ENABLED', kind: 'bool', group: GROUPS.monitor, default: 'true', doc: '进程内监控引擎开关' },
  { key: 'MONITOR_INDEX_LIST', kind: 'list', group: GROUPS.monitor, default: 'sh000001,sz399001,sz399006,sh000688', doc: '默认监控指数（逗号分隔）' },
  { key: 'MONITOR_INTERVAL', kind: 'number', group: GROUPS.monitor, default: '5', min: 0.1, doc: '轮询间隔（秒）' },
  { key: 'MONITOR_PRICE_PCT', kind: 'number', group: GROUPS.monitor, default: '3.0', min: 0.01, doc: '涨跌幅告警阈值（%）' },
  { key: 'MONITOR_VOLUME_RATIO', kind: 'number', group: GROUPS.monitor, default: '2.0', min: 0.1, doc: '放量告警倍数' },
  { key: 'MONITOR_QUOTE_SOURCE', kind: 'enum', group: GROUPS.monitor, default: 'auto', enumValues: ['auto', 'direct', 'tencent'], doc: '监控行情源' },

  // ===== 心跳 =====
  { key: 'HOTWAVE_HEARTBEAT', kind: 'bool', group: GROUPS.heartbeat, default: 'true', doc: '定时心跳（仅 A 股交易日）' },
  { key: 'HOTWAVE_HEARTBEAT_INTERVAL_MS', kind: 'int', group: GROUPS.heartbeat, default: '600000', min: 60000, doc: '心跳间隔（毫秒）' },
  { key: 'HEARTBEAT_START', kind: 'hhmm', group: GROUPS.heartbeat, default: '09:00', doc: '北京时间活跃时段起点' },
  { key: 'HEARTBEAT_END', kind: 'hhmm', group: GROUPS.heartbeat, default: '15:20', doc: '北京时间活跃时段终点' },

  // ===== 渠道 =====
  { key: 'CHANNELS_ENABLED', kind: 'bool', group: GROUPS.channels, default: 'false', doc: '在运行时进程内启动 IM 渠道' },
  { key: 'CHANNELS', kind: 'list', group: GROUPS.channels, doc: '启用哪些渠道：telegram,feishu,dingtalk,wechat' },
  { key: 'TELEGRAM_BOT_TOKEN', kind: 'secret', group: GROUPS.channels, doc: 'Telegram Bot Token' },
  { key: 'TELEGRAM_NOTIFY_TARGETS', kind: 'string', group: GROUPS.channels, doc: 'Telegram 推送目标（逗号分隔 chatId）' },
  { key: 'FEISHU_APP_ID', kind: 'string', group: GROUPS.channels, doc: '飞书 App ID' },
  { key: 'FEISHU_APP_SECRET', kind: 'secret', group: GROUPS.channels, doc: '飞书 App Secret' },
  { key: 'FEISHU_VERIFICATION_TOKEN', kind: 'secret', group: GROUPS.channels, doc: '飞书事件校验 Token（可选）' },
  { key: 'FEISHU_ENCRYPT_KEY', kind: 'secret', group: GROUPS.channels, doc: '飞书事件加密 Key（可选）' },
  { key: 'FEISHU_NOTIFY_TARGETS', kind: 'string', group: GROUPS.channels, doc: '飞书推送目标（逗号分隔）' },
  { key: 'DINGTALK_CLIENT_ID', kind: 'string', group: GROUPS.channels, doc: '钉钉 Client ID' },
  { key: 'DINGTALK_CLIENT_SECRET', kind: 'secret', group: GROUPS.channels, doc: '钉钉 Client Secret' },
  { key: 'DINGTALK_NOTIFY_TARGETS', kind: 'string', group: GROUPS.channels, doc: '钉钉推送目标（逗号分隔）' },
  { key: 'WECHAT_BOT_TOKEN', kind: 'secret', group: GROUPS.channels, doc: '微信 iLink Bot Token' },
  { key: 'WECHAT_BOT_BASE_URL', kind: 'string', group: GROUPS.channels, doc: '微信 iLink Bot 地址' },
  { key: 'WECHAT_BOT_ACCOUNT_ID', kind: 'string', group: GROUPS.channels, doc: '微信 iLink Bot 账号 ID' },
  { key: 'WECHAT_NOTIFY_TARGETS', kind: 'string', group: GROUPS.channels, doc: '微信推送目标（逗号分隔）' },

  // ===== OCR =====
  { key: 'HOTWAVE_PYTHON', kind: 'string', group: GROUPS.ocr, doc: 'OCR 使用的 Python 解释器（默认 ~/.hotwave/venv）' },
  { key: 'HOTWAVE_PIP_INDEX', kind: 'string', group: GROUPS.ocr, default: 'https://pypi.tuna.tsinghua.edu.cn/simple', doc: 'pip 源' },

  // ===== DSH 插件 =====
  { key: 'DSH_PLUGINS', kind: 'list', group: GROUPS.plugin, doc: '要加载的 DSH 插件包（逗号分隔）' },
  { key: 'DSH_PLUGIN_CONFIG', kind: 'string', group: GROUPS.plugin, doc: 'DSH 插件清单 JSON 路径' },
];

const BY_KEY = new Map(CONFIG_SPECS.map((s) => [s.key, s]));

export function findConfigSpec(key: string): ConfigSpec | undefined {
  return BY_KEY.get(key.toUpperCase());
}

export function configGroupOrder(): string[] {
  return [...new Set(CONFIG_SPECS.map((s) => s.group))];
}

export function isSecretKey(key: string): boolean {
  return findConfigSpec(key)?.kind === 'secret';
}

/** 展示用打码：保留前 3 位，其余用 * 覆盖，短值只给 **** */
export function maskValue(value: string): string {
  if (!value) return '';
  if (value.length <= 6) return '****';
  return value.slice(0, 3) + '****' + value.slice(-2);
}

export type ValidateResult = { ok: true; value: string } | { ok: false; error: string };

/** 校验并规范化一个配置值（用于 `hotwave set`，也可复用于启动校验） */
export function validateConfigValue(spec: ConfigSpec, raw: string): ValidateResult {
  const value = raw.trim();
  switch (spec.kind) {
    case 'string':
    case 'secret':
      if (!value) return { ok: false, error: `${spec.key} 不能为空` };
      return { ok: true, value };
    case 'int': {
      if (!/^-?\d+$/.test(value)) return { ok: false, error: `${spec.key} 必须是整数，当前为 "${raw}"` };
      const n = Number(value);
      if (spec.min !== undefined && n < spec.min) return { ok: false, error: `${spec.key} 不能小于 ${spec.min}` };
      if (spec.max !== undefined && n > spec.max) return { ok: false, error: `${spec.key} 不能大于 ${spec.max}` };
      return { ok: true, value: String(n) };
    }
    case 'number': {
      const n = Number(value);
      if (!Number.isFinite(n)) return { ok: false, error: `${spec.key} 必须是数字，当前为 "${raw}"` };
      if (spec.min !== undefined && n < spec.min) return { ok: false, error: `${spec.key} 不能小于 ${spec.min}` };
      if (spec.max !== undefined && n > spec.max) return { ok: false, error: `${spec.key} 不能大于 ${spec.max}` };
      return { ok: true, value: String(n) };
    }
    case 'bool': {
      const v = value.toLowerCase();
      if (['true', '1', 'yes', 'on'].includes(v)) return { ok: true, value: 'true' };
      if (['false', '0', 'no', 'off'].includes(v)) return { ok: true, value: 'false' };
      return { ok: false, error: `${spec.key} 必须是 true/false（或 1/0），当前为 "${raw}"` };
    }
    case 'enum': {
      const v = value.toLowerCase();
      const allowed = spec.enumValues ?? [];
      if (!allowed.includes(v)) return { ok: false, error: `${spec.key} 必须是 ${allowed.join(' | ')}，当前为 "${raw}"` };
      return { ok: true, value: v };
    }
    case 'list': {
      const items = value.split(',').map((s) => s.trim()).filter(Boolean);
      if (items.length === 0) return { ok: false, error: `${spec.key} 不能为空` };
      return { ok: true, value: [...new Set(items)].join(',') };
    }
    case 'hhmm': {
      const m = /^(\d{1,2}):(\d{2})$/.exec(value);
      if (!m) return { ok: false, error: `${spec.key} 必须是 HH:MM，当前为 "${raw}"` };
      const h = Number(m[1]);
      const min = Number(m[2]);
      if (h > 23 || min > 59) return { ok: false, error: `${spec.key} 时间非法：${raw}` };
      return { ok: true, value: `${String(h).padStart(2, '0')}:${m[2]}` };
    }
    default:
      return { ok: false, error: `未知配置类型：${spec.kind}` };
  }
}
