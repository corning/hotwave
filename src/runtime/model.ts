/**
 * 模型描述：provider / model / baseUrl 全部来自现有 .env。
 *
 * 不提供“猜”的模型默认值：旧默认组合 anthropic + deepseek-chat 本身不合法，
 * 反而会把错误推迟到第一次请求。HOTWAVE_MODEL 现在必填，启动时 fail fast。
 */
import { envEnum, envInt, envRequired, envString } from '../common/config.js';

const API_FOR_PROVIDER: Record<string, string> = {
  anthropic: 'anthropic-messages',
  openai: 'openai-completions',
  google: 'google-generative-ai',
};

export function buildModel() {
  const provider = envEnum('HOTWAVE_PROVIDER', ['anthropic', 'openai', 'google'] as const, 'anthropic');
  const modelId = envRequired('HOTWAVE_MODEL', '模型 ID，例如 deepseek-chat / claude-sonnet-4');
  const baseUrl = envString('HOTWAVE_BASE_URL');
  return {
    id: modelId,
    name: modelId,
    api: API_FOR_PROVIDER[provider] || 'anthropic-messages',
    provider,
    baseUrl,
    reasoning: true,
    input: ['text'],
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    contextWindow: 200_000,
    maxTokens: envInt('AGENT_MAX_TOKENS', 8192, { min: 1 }),
    headers: {
      'User-Agent': null,
      'X-Stainless-Lang': null,
      'X-Stainless-Package-Version': null,
      'X-Stainless-OS': null,
      'X-Stainless-Arch': null,
      'X-Stainless-Runtime': null,
      'X-Stainless-Runtime-Version': null,
      'anthropic-dangerous-direct-browser-access': null,
      'anthropic-beta': null,
    },
    compat: { supportsDeveloperRole: !['dashscope', 'deepseek'].some((n) => baseUrl.includes(n)) },
  };
}
