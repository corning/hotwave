// 直接复用核心运行时的配置清单（唯一真值来源），避免桌面端与 CLI 的配置项漂移。
// 构建时会被打进桌面端产物，运行时不依赖核心源码。
import {
  CONFIG_SPECS,
  configGroupOrder,
  validateConfigValue,
} from '../../../../src/common/config-registry';
import type { ConfigSpec, ConfigKind } from '../../../../src/common/config-registry';

export { CONFIG_SPECS, configGroupOrder, validateConfigValue };
export type { ConfigSpec, ConfigKind };

const BY_KEY = new Map(CONFIG_SPECS.map((s) => [s.key, s]));

export function configSpecOf(key: string): ConfigSpec | undefined {
  return BY_KEY.get(key);
}

export const SECRET_KEYS: string[] = CONFIG_SPECS.filter((s) => s.kind === 'secret').map((s) => s.key);
