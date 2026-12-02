/**
 * 兼容入口：交易时段实现已统一到 common/market-time。
 * 保留此文件，避免 runtime/rpc 内部引用路径大改。
 */

export {
  currentTradingSession,
  isAshareTradingSession,
  isAshareTradingDay,
  type TradingSession,
} from '../../common/market-time.js';
