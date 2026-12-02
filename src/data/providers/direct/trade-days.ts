/**
 * 数据 provider 的 trade-days 入口（实现已统一到 common/trading-calendar）
 *
 * 保留此文件是为了让 provider 的 path 契约不变；日历逻辑只允许有一份。
 */

export { getTradeDays, generateTradeDays, type TradeDaysResult } from '../../../common/trading-calendar.js';
