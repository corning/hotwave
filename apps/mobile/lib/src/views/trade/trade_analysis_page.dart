import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:hotwave_app/src/store/global/index.dart';
import 'package:hotwave_app/src/store/trade/index.dart';

/// 交易分析页：累计收益、胜率、买卖笔数、按策略分组。
class TradeAnalysisPage extends ConsumerStatefulWidget {
  const TradeAnalysisPage({super.key});

  @override
  ConsumerState<TradeAnalysisPage> createState() => _TradeAnalysisPageState();
}

class _TradeAnalysisPageState extends ConsumerState<TradeAnalysisPage>
    with WidgetsBindingObserver {
  Timer? _poller;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      ref.read(tradeProvider.notifier).load(reloadStats: true);
    });
    // 静默轮询让累计盈亏实时刷新（不抖动）
    _poller = Timer.periodic(const Duration(seconds: 8), (_) {
      if (mounted) ref.read(tradeProvider.notifier).silentRefresh();
    });
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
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
    final state = ref.watch(tradeProvider);
    final s = state.stats;

    return Scaffold(
      backgroundColor: tc.surface,
      appBar: AppBar(
        title: Text('${state.mode == 'paper' ? '模拟盘' : '实盘'}分析'),
        backgroundColor: tc.appBar,
        elevation: 0,
      ),
      body: s == null
          ? const Center(child: CircularProgressIndicator())
          : ListView(
              padding: const EdgeInsets.all(16),
              children: [
                _pnlCard(tc, s.totalPnl, s.totalAmount),
                const SizedBox(height: 12),
                _grid(tc, s),
                const SizedBox(height: 12),
                _strategySection(tc, s.byStrategy),
              ],
            ),
    );
  }

  Widget _pnlCard(ThemeColors tc, double pnl, double amount) {
    final color = pnl >= 0 ? tc.error : tc.success;
    return Container(
      padding: const EdgeInsets.all(20),
      decoration: BoxDecoration(
        color: tc.card,
        borderRadius: BorderRadius.circular(14),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text('累计盈亏', style: TextStyle(color: tc.textTertiary, fontSize: 13)),
          const SizedBox(height: 6),
          Text(
            '${pnl >= 0 ? '+' : ''}${pnl.toStringAsFixed(2)}',
            style: TextStyle(
                color: color, fontSize: 32, fontWeight: FontWeight.bold),
          ),
          const SizedBox(height: 6),
          Text('累计成交金额 ${amount.toStringAsFixed(2)}',
              style: TextStyle(color: tc.textTertiary, fontSize: 12)),
        ],
      ),
    );
  }

  Widget _grid(ThemeColors tc, dynamic s) {
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: tc.card,
        borderRadius: BorderRadius.circular(14),
      ),
      child: Column(
        children: [
          _row(tc, '胜率', '${s.winRate.toStringAsFixed(1)}%', '交易笔数', '${s.totalCount}'),
          const SizedBox(height: 12),
          _row(tc, '买入次数', '${s.buyCount}', '卖出次数', '${s.sellCount}'),
        ],
      ),
    );
  }

  Widget _row(ThemeColors tc, String l1, String v1, String l2, String v2) {
    return Row(
      children: [
        Expanded(child: _kv(tc, l1, v1)),
        Expanded(child: _kv(tc, l2, v2)),
      ],
    );
  }

  Widget _kv(ThemeColors tc, String label, String value) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(label, style: TextStyle(color: tc.textTertiary, fontSize: 12)),
        const SizedBox(height: 4),
        Text(value,
            style: TextStyle(
                color: tc.textPrimary,
                fontSize: 20,
                fontWeight: FontWeight.bold)),
      ],
    );
  }

  Widget _strategySection(ThemeColors tc, List byStrategy) {
    if (byStrategy.isEmpty) {
      return const SizedBox.shrink();
    }
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: tc.card,
        borderRadius: BorderRadius.circular(14),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text('按策略分组',
              style: TextStyle(
                  color: tc.textPrimary,
                  fontSize: 15,
                  fontWeight: FontWeight.w600)),
          const SizedBox(height: 12),
          ...byStrategy.map((e) => _strategyRow(tc, e)),
        ],
      ),
    );
  }

  Widget _strategyRow(ThemeColors tc, dynamic e) {
    final pnl = (e.pnl as num?)?.toDouble() ?? 0;
    final color = pnl >= 0 ? tc.error : tc.success;
    final tag = (e.strategyTag as String?)?.isNotEmpty == true
        ? e.strategyTag as String
        : '未标记';
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 6),
      child: Row(
        children: [
          Expanded(
              child: Text(tag, style: TextStyle(color: tc.textSecondary, fontSize: 14))),
          SizedBox(
              width: 60,
              child: Text('${e.count}笔',
                  style: TextStyle(color: tc.textTertiary, fontSize: 13),
                  textAlign: TextAlign.center)),
          SizedBox(
              width: 100,
              child: Text(
                  '${pnl >= 0 ? '+' : ''}${pnl.toStringAsFixed(2)}',
                  style: TextStyle(color: color, fontSize: 14),
                  textAlign: TextAlign.right)),
        ],
      ),
    );
  }
}
