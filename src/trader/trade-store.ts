/**
 * 交易/执行/心跳记录落库（本地单用户 SQLite）
 *
 * 本地单用户落库：不走 HTTP、不需要绑定凭证。
 * 数据一律写入 ~/.hotwave/data/hotwave.db。
 */

import type { Usage } from "@mariozechner/pi-ai";
import { TradeStore, HeartbeatStore, type TradeRow, type ExecutionLogRow } from "../data/stores.js";

export interface HeartbeatReportOpts {
  source?: "heartbeat" | "alert" | "schedule" | "error";
  symbol?: string;
  usage?: Usage;
  triggerReason?: string;
}

export interface TradeRecordInput {
  mode: 'paper' | 'live';
  stockCode: string;
  stockName?: string;
  bsType: 'buy' | 'sell';
  price: number;
  amount: number;
  cost: number;
  total: number;
  status: 'pending' | 'filled' | 'cancelled' | 'rejected';
  entrustNo: string;
  strategyTag?: string;
  pnl?: number;
  note?: string;
}

export interface ExecutionLogInput {
  mode: 'paper' | 'live';
  title: string;
  description?: string;
  status?: 'success' | 'failure' | 'pending' | 'skipped';
  logType?: 'trade' | 'risk_control' | 'system' | 'alert';
  tradeId?: number;
  strategyTag?: string;
}

export type TradeRecordRow = TradeRow;
export type { ExecutionLogRow };

export interface RecordResult {
  ok: boolean;
  row?: TradeRecordRow;
  error?: string;
}

const trades = new TradeStore();
const heartbeats = new HeartbeatStore();

export async function recordTrade(t: TradeRecordInput): Promise<RecordResult> {
  return trades.recordTrade(t);
}

/** 成交记录 + 执行日志原子写入（杜绝"成交已发生但日志/记录缺失"） */
export async function recordTradeWithLog(
  t: TradeRecordInput,
  log: ExecutionLogInput,
): Promise<RecordResult> {
  return trades.recordTradeWithLog(t, log);
}

export async function recordExecutionLog(input: ExecutionLogInput): Promise<{ ok: boolean; row?: ExecutionLogRow; error?: string }> {
  return trades.recordExecutionLog(input);
}

/** 拉取指定 mode 的全部交易记录（供 PaperTrader 启动重放） */
export async function fetchTrades(mode: 'paper' | 'live'): Promise<TradeRecordRow[]> {
  const rows: TradeRecordRow[] = [];
  let page = 1;
  const pageSize = 100;
  while (true) {
    const chunk = trades.fetchTrades(mode, page, pageSize);
    if (chunk.length === 0) break;
    rows.push(...chunk);
    if (chunk.length < pageSize) break;
    page += 1;
  }
  return rows.sort((a, b) => (a.created_at < b.created_at ? -1 : 1));
}

/** 实盘 pending 委托（对账用） */
export async function pendingLiveTrades(limit = 200): Promise<TradeRecordRow[]> {
  return trades.listPendingLiveTrades(limit);
}

export async function updateTradeByEntrustNo(
  entrustNo: string,
  patch: { status: 'pending' | 'filled' | 'cancelled' | 'rejected'; price?: number; amount?: number; pnl?: number; note?: string },
): Promise<boolean> {
  return trades.updateTradeByEntrustNo(entrustNo, patch);
}

export function countLiveOrdersBetween(startUtc: string, endUtc: string): number {
  return trades.countLiveOrdersBetween(startUtc, endUtc);
}

/**
 * 心跳简报落库（按 runId 去重）。best-effort：失败不阻塞心跳主流程。
 * 返回 true 表示新建入库，false 表示重复/为空/失败。
 */
export async function recordHeartbeatReport(
  runId: string,
  text: string,
  opts?: HeartbeatReportOpts,
): Promise<boolean> {
  if (!runId || !text.trim()) return false;
  return heartbeats.record(runId, text, {
    source: opts?.source,
    symbol: opts?.symbol,
    inputTokens: opts?.usage?.input,
    outputTokens: opts?.usage?.output,
    totalTokens: opts?.usage?.totalTokens,
    cost: opts?.usage?.cost?.total,
    triggerReason: opts?.triggerReason,
  });
}

/** 本地库始终可用（保留旧签名，兼容调用方判断） */
export function isConfigured(): boolean {
  return true;
}
