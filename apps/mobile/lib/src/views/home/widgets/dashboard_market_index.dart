import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:hotwave_app/src/models/stock.dart';
import 'package:hotwave_app/src/services/stock_service.dart';
import 'package:hotwave_app/src/store/global/index.dart';

/// 驾驶舱「大盘指数」模块。
/// 交易时段内每 2.5 秒自动刷新；每格背景随该指数涨/跌/平做红/绿/灰渐变。
class DashboardMarketIndexCard extends ConsumerStatefulWidget {
  const DashboardMarketIndexCard({super.key});

  @override
  ConsumerState<DashboardMarketIndexCard> createState() => _DashboardMarketIndexCardState();
}

const _up = Color(0xFFE34D59);
const _down = Color(0xFF2BA471);
const _flat = Color(0xFF8C8C8C);

class _DashboardMarketIndexCardState extends ConsumerState<DashboardMarketIndexCard> {
  List<StockBasic> _quotes = [];
  Timer? _timer;

  static const _indices = <Map<String, String>>[
    {'symbol': 'sh000001', 'name': '上证'},
    {'symbol': 'sz399001', 'name': '深成'},
    {'symbol': 'sz399006', 'name': '创业板'},
    {'symbol': 'bj899050', 'name': '北证50'},
  ];

  @override
  void initState() {
    super.initState();
    _load();
    _timer = Timer.periodic(const Duration(milliseconds: 2500), (_) => _load());
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  /// A 股交易时段：9:25-11:30 / 13:00-15:00（含集合竞价与盘口）
  bool get _inTradingHours {
    final now = DateTime.now();
    if (now.weekday == DateTime.saturday || now.weekday == DateTime.sunday) return false;
    final hm = now.hour * 60 + now.minute;
    return (hm >= 9 * 60 + 25 && hm <= 11 * 60 + 30) ||
        (hm >= 13 * 60 && hm <= 15 * 60);
  }

  Future<void> _load() async {
    // 非交易时段：仅首次加载，定时回调跳过，避免无谓请求
    if (_quotes.isNotEmpty && !_inTradingHours) return;
    try {
      final quotes = await StockService.getBatchQuotes(
        _indices.map((e) => e['symbol']!).toList(),
      );
      if (mounted) setState(() => _quotes = quotes);
    } catch (e) {
      // ignore
    }
  }

  StockBasic _quoteFor(String symbol) {
    return _quotes.firstWhere(
      (q) => q.symbol == symbol,
      orElse: () => StockBasic(
        symbol: symbol,
        code: '',
        tsCode: '',
        market: '',
        name: '',
        price: 0,
        preClose: 0,
        open: 0,
        high: 0,
        low: 0,
        change: 0,
        pctChg: 0,
        volume: 0,
        amount: 0,
        turnover: 0,
        pe: 0,
        pb: 0,
        marketCap: 0,
        flowMarketCap: 0,
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final tc = ref.watch(themeColors);
    final firstLoad = _quotes.isEmpty;

    return Container(
      padding: const EdgeInsets.fromLTRB(16, 14, 16, 14),
      decoration: BoxDecoration(
        color: tc.card,
        borderRadius: BorderRadius.circular(16),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withOpacity(0.05),
            blurRadius: 12,
            offset: const Offset(0, 4),
          ),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            '大盘指数',
            style: TextStyle(
              fontSize: 15,
              fontWeight: FontWeight.w700,
              color: tc.textPrimary,
            ),
          ),
          const SizedBox(height: 12),
          firstLoad
              ? const SizedBox(
                  height: 76,
                  child: Center(child: CircularProgressIndicator(strokeWidth: 2)),
                )
              : Row(
                  children: _indices.map((item) {
                    final quote = _quoteFor(item['symbol']!);
                    return Expanded(
                      child: _IndexTile(name: item['name']!, quote: quote, tc: tc),
                    );
                  }).toList(),
                ),
        ],
      ),
    );
  }
}

class _IndexTile extends StatelessWidget {
  final String name;
  final StockBasic quote;
  final ThemeColors tc;

  const _IndexTile({required this.name, required this.quote, required this.tc});

  @override
  Widget build(BuildContext context) {
    final hasData = quote.price > 0;
    // 涨跌方向：涨=红，跌=绿，平=灰
    final Color dirColor;
    if (!hasData) {
      dirColor = _flat;
    } else if (quote.pctChg > 0) {
      dirColor = _up;
    } else if (quote.pctChg < 0) {
      dirColor = _down;
    } else {
      dirColor = _flat;
    }

    // 背景渐变：方向色由浓到淡
    final bgGradient = LinearGradient(
      begin: Alignment.topCenter,
      end: Alignment.bottomCenter,
      colors: hasData
          ? [dirColor.withOpacity(0.22), dirColor.withOpacity(0.04)]
          : [tc.surface, tc.surface],
    );

    return Container(
      margin: const EdgeInsets.symmetric(horizontal: 3),
      padding: const EdgeInsets.symmetric(vertical: 12),
      decoration: BoxDecoration(
        gradient: bgGradient,
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: dirColor.withOpacity(0.18), width: 0.5),
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(
            name,
            style: TextStyle(
              fontSize: 12,
              color: tc.textSecondary,
              fontWeight: FontWeight.w500,
            ),
          ),
          const SizedBox(height: 6),
          Text(
            hasData ? quote.price.toStringAsFixed(2) : '--',
            style: TextStyle(
              fontSize: 14,
              fontWeight: FontWeight.w700,
              color: hasData ? dirColor : tc.textTertiary,
            ),
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
          ),
          const SizedBox(height: 5),
          Text(
            hasData
                ? '${quote.pctChg > 0 ? '+' : ''}${quote.pctChg.toStringAsFixed(2)}%'
                : '--',
            style: TextStyle(
              fontSize: 10,
              fontWeight: FontWeight.w600,
              color: hasData ? dirColor : tc.textTertiary,
            ),
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
          ),
        ],
      ),
    );
  }
}
