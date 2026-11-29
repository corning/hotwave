import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:hotwave_app/src/store/global/index.dart';
import 'package:hotwave_app/src/store/trade/index.dart';
import 'package:hotwave_app/src/models/trade.dart';
import 'package:hotwave_app/src/utils/datetime_util.dart';

/// 交易记录页：模拟盘/实盘切换 + 列表 + 顶部统计概览。
class TradeRecordsPage extends ConsumerStatefulWidget {
  const TradeRecordsPage({super.key});

  @override
  ConsumerState<TradeRecordsPage> createState() => _TradeRecordsPageState();
}

class _TradeRecordsPageState extends ConsumerState<TradeRecordsPage>
    with WidgetsBindingObserver {
  Timer? _poller;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      ref.read(tradeProvider.notifier).load(reloadStats: true);
    });
    // 盘中后端可能持续产生新交易，定时静默轮询让累计盈亏/列表实时刷新（不抖动）
    _poller = Timer.periodic(const Duration(seconds: 8), (_) {
      if (mounted) ref.read(tradeProvider.notifier).silentRefresh();
    });
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    // 从后台切回前台时立即刷新一次
    if (state == AppLifecycleState.resumed && mounted) {
      ref.read(tradeProvider.notifier).load(reloadStats: true);
    }
  }

  @override
  void dispose() {
    _poller?.cancel();
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final tc = ref.watch(themeColors);
    final accent = ref.watch(brandColor);
    final state = ref.watch(tradeProvider);

    return Scaffold(
      backgroundColor: tc.surface,
      appBar: AppBar(
        title: const Text('交易记录'),
        backgroundColor: tc.appBar,
        elevation: 0,
        actions: [
          IconButton(
            icon: Icon(Icons.insights, color: tc.textSecondary),
            onPressed: () => context.push('/trades/analysis'),
          ),
        ],
      ),
      body: Column(
        children: [
          // 模式切换
          Container(
            color: tc.appBar,
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
            child: Row(
              children: [
                _modeTab(tc, accent, 'paper', '模拟盘', state.mode),
                const SizedBox(width: 12),
                _modeTab(tc, accent, 'live', '实盘', state.mode),
              ],
            ),
          ),
          // 统计概览
          if (state.stats != null) _statsBar(tc, state.stats!),
          // 列表
          Expanded(
            child: state.loading && state.records.isEmpty
                ? const Center(child: CircularProgressIndicator())
                : state.records.isEmpty
                    ? _empty(tc)
                    : RefreshIndicator(
                        onRefresh: () => ref
                            .read(tradeProvider.notifier)
                            .load(reloadStats: true),
                        child: ListView.separated(
                          padding: const EdgeInsets.only(
                              bottom: 12, left: 12, right: 12),
                          itemCount: state.records.length,
                          separatorBuilder: (_, __) =>
                              const SizedBox(height: 4),
                          itemBuilder: (_, i) =>
                              _tradeTile(tc, state.records[i]),
                        ),
                      ),
          ),
        ],
      ),
    );
  }

  Widget _modeTab(ThemeColors tc, Color accent, String mode, String label, String current) {
    final active = mode == current;
    return GestureDetector(
      onTap: () => ref.read(tradeProvider.notifier).switchMode(mode),
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 160),
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
        decoration: BoxDecoration(
          // 选中态用品牌色实底填充，确保浅色主题下与白色背景强对比
          color: active ? accent : tc.agentItemBg,
          borderRadius: BorderRadius.circular(16),
        ),
        child: Text(
          label,
          style: TextStyle(
            color: active ? Colors.white : tc.textSecondary,
            fontSize: 13,
            fontWeight: active ? FontWeight.w600 : FontWeight.normal,
          ),
        ),
      ),
    );
  }

  Widget _statsBar(ThemeColors tc, TradeStats s) {
    final pnlColor = s.totalPnl >= 0 ? tc.error : tc.success;
    return Container(
      margin: const EdgeInsets.all(12),
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: tc.card,
        borderRadius: BorderRadius.circular(14),
      ),
      child: Row(
        children: [
          _stat(tc, '累计盈亏', _fmtPnl(s.totalPnl), pnlColor),
          _stat(tc, '胜率', '${s.winRate.toStringAsFixed(1)}%', tc.textPrimary),
          _stat(tc, '交易笔数', '${s.totalCount}', tc.textPrimary),
        ],
      ),
    );
  }

  Widget _stat(ThemeColors tc, String label, String value, Color valueColor) {
    return Expanded(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(label, style: TextStyle(color: tc.textTertiary, fontSize: 12)),
          const SizedBox(height: 4),
          Text(value,
              style: TextStyle(
                  color: valueColor,
                  fontSize: 18,
                  fontWeight: FontWeight.bold)),
        ],
      ),
    );
  }

  Widget _tradeTile(ThemeColors tc, TradeRecord t) {
    final isBuy = t.isBuy;
    final sideColor = isBuy ? tc.error : tc.success;
    final pnlColor = t.pnl >= 0 ? tc.error : tc.success;
    final name = t.stockName.isNotEmpty ? t.stockName : '—';
    return Container(
      margin: const EdgeInsets.only(bottom: 10),
      decoration: BoxDecoration(
        color: tc.card,
        borderRadius: BorderRadius.circular(12),
        border: Border(
          left: BorderSide(color: sideColor, width: 3),
        ),
      ),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: () => context.push(
            '/stock/detail?symbol=${Uri.encodeComponent(t.stockCode)}&name=${Uri.encodeComponent(t.stockName)}'),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
          child: Row(
            children: [
              Container(
                width: 38,
                height: 38,
                decoration: BoxDecoration(
                  color: sideColor.withOpacity(0.15),
                  borderRadius: BorderRadius.circular(8),
                ),
                alignment: Alignment.center,
                child: Text(isBuy ? '买' : '卖',
                    style: TextStyle(
                        color: sideColor,
                        fontWeight: FontWeight.bold,
                        fontSize: 15)),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(name,
                        style: TextStyle(
                            color: tc.textPrimary,
                            fontSize: 16,
                            fontWeight: FontWeight.w600),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis),
                    const SizedBox(height: 3),
                    Row(
                      children: [
                        Text(t.stockCode,
                            style: TextStyle(
                                color: tc.textSecondary, fontSize: 12)),
                        const SizedBox(width: 8),
                        Text('${t.price.toStringAsFixed(2)} × ${t.amount}',
                            style: TextStyle(
                                color: tc.textTertiary, fontSize: 12)),
                        if (t.strategyTag.isNotEmpty) ...[
                          const SizedBox(width: 8),
                          // 长策略标签（如 manual_test_backfill）用 Flexible 收缩并省略
                          Flexible(
                            child: Container(
                              padding: const EdgeInsets.symmetric(
                                  horizontal: 5, vertical: 1),
                              decoration: BoxDecoration(
                                color: tc.textTertiary.withOpacity(0.12),
                                borderRadius: BorderRadius.circular(3),
                              ),
                              child: Text(t.strategyTag,
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: TextStyle(
                                      color: tc.textSecondary,
                                      fontSize: 10)),
                            ),
                          ),
                        ],
                      ],
                    ),
                    const SizedBox(height: 3),
                    // 交易时间：买卖都显示（MM-DD HH:MM）
                    Text(_formatTradeTime(t.createdAt),
                        style: TextStyle(color: tc.textTertiary, fontSize: 11)),
                  ],
                ),
              ),
              Column(
                crossAxisAlignment: CrossAxisAlignment.end,
                children: [
                  Text(t.total.toStringAsFixed(2),
                      style: TextStyle(
                          color: tc.textPrimary,
                          fontSize: 16,
                          fontWeight: FontWeight.w600)),
                  const SizedBox(height: 3),
                  if (t.bsType == 'sell')
                    Text(_fmtPnl(t.pnl),
                        style: TextStyle(color: pnlColor, fontSize: 12))
                  else
                    Text('买入',
                        style: TextStyle(color: tc.textTertiary, fontSize: 11)),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _empty(ThemeColors tc) {
    return ListView(
      children: [
        const SizedBox(height: 120),
        Center(
          child: Text('暂无交易记录',
              style: TextStyle(color: tc.textTertiary, fontSize: 14)),
        ),
      ],
    );
  }

  String _fmtPnl(double v) {
    final sign = v >= 0 ? '+' : '';
    return '$sign${v.toStringAsFixed(2)}';
  }

  /// 交易时间格式化：createdAt 为 SQLite datetime('now') 存的 UTC 字符串，
  /// 解析为本地时区后格式化 "MM-DD HH:MM"，避免直接截串偏早 8 小时。
  String _formatTradeTime(String createdAt) {
    final dt = parseServerTime(createdAt);
    final m = dt.month.toString().padLeft(2, '0');
    final d = dt.day.toString().padLeft(2, '0');
    final h = dt.hour.toString().padLeft(2, '0');
    final min = dt.minute.toString().padLeft(2, '0');
    return '$m-$d $h:$min';
  }
}
