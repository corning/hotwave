import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'package:hotwave_app/src/features/stock_chart/indicators/indicator_models.dart';
import 'package:hotwave_app/src/features/stock_chart/stock_chart_widget.dart';
import 'package:hotwave_app/src/models/kline.dart';
import 'package:hotwave_app/src/models/stock.dart';
import 'package:hotwave_app/src/store/global/index.dart';
import 'package:hotwave_app/src/store/stock/index.dart';
import 'package:hotwave_app/src/store/watchlist/index.dart';
import 'package:hotwave_app/src/utils/trading_time.dart';

class StockDetailPage extends ConsumerStatefulWidget {
  final String symbol;
  final String name;

  const StockDetailPage({super.key, required this.symbol, this.name = ''});

  @override
  ConsumerState<StockDetailPage> createState() => _StockDetailPageState();
}

class _StockDetailPageState extends ConsumerState<StockDetailPage>
    with WidgetsBindingObserver {
  StockSubIndicator _indicator = StockSubIndicator.vol;

  /// 交易时段行情轮询定时器（2 秒）。
  Timer? _pollTimer;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      ref.read(stockProvider.notifier).loadStock(widget.symbol);
      ref.read(watchlistProvider.notifier).load();
      _startPolling();
    });
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    // App 回到前台恢复轮询，进入后台暂停以省电省流量。
    if (state == AppLifecycleState.resumed) {
      _startPolling();
    } else {
      _pollTimer?.cancel();
      _pollTimer = null;
    }
  }

  void _startPolling() {
    _pollTimer?.cancel();
    _pollTimer = Timer.periodic(const Duration(seconds: 2), (_) {
      if (!isTradingTime()) return;
      ref.read(stockProvider.notifier).pollRefresh();
    });
  }

  @override
  void dispose() {
    _pollTimer?.cancel();
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final tc = ref.watch(themeColors);
    final stock = ref.watch(stockProvider);
    final watchlist = ref.watch(watchlistProvider);
    final quote = stock.quote;
    final detail = stock.detail;
    final title = quote?.name.isNotEmpty == true ? quote!.name : widget.name;
    final symbol =
        quote?.symbol.isNotEmpty == true ? quote!.symbol : widget.symbol;
    final inWatchlist = watchlist.contains(symbol);
    // 标题副行展示「代码.市场」（大写），如 000001.SZ / 000001.SH
    final displayCode =
        quote?.tsCode.isNotEmpty == true ? quote!.tsCode : symbol.toUpperCase();

    return Scaffold(
      backgroundColor: tc.surface,
      appBar: AppBar(
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.center,
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(title.isEmpty ? symbol : title,
                style:
                    const TextStyle(fontSize: 16, fontWeight: FontWeight.bold)),
            const SizedBox(height: 2),
            Text(displayCode,
                style: TextStyle(fontSize: 11, color: tc.textSecondary)),
          ],
        ),
        centerTitle: true,
        backgroundColor: tc.appBar,
        elevation: 0,
        actions: [
          IconButton(
            icon: Icon(inWatchlist ? Icons.star : Icons.star_border,
                color:
                    inWatchlist ? const Color(0xFFF5BA18) : tc.textSecondary),
            onPressed: () => ref.read(watchlistProvider.notifier).toggle(
                  symbol,
                  name: title,
                  market: quote?.market ?? detail?.market ?? '',
                ),
          ),
        ],
      ),
      body: stock.loading && quote == null && detail == null
          ? const Center(child: CircularProgressIndicator())
          : RefreshIndicator(
              onRefresh: () => ref
                  .read(stockProvider.notifier)
                  .loadStock(symbol, period: stock.period),
              child: ListView(
                padding: const EdgeInsets.all(16),
                children: [
                  _HeaderCard(
                      quote: quote,
                      detail: detail,
                      fallbackName: title,
                      fallbackSymbol: symbol),
                  const SizedBox(height: 12),
                  _PeriodTabs(
                    value: stock.period,
                    onChanged: (period) =>
                        ref.read(stockProvider.notifier).changePeriod(period),
                  ),
                  const SizedBox(height: 12),
                  StockChartWidget(
                    period: stock.period,
                    kline: stock.kline,
                    timeline: stock.timeline,
                    preClose: quote?.preClose ?? detail?.preClose ?? 0,
                    indicator: _indicator,
                    onIndicatorChanged: (value) =>
                        setState(() => _indicator = value),
                  ),
                  const SizedBox(height: 12),
                  // 分时 tab：五档行情 + 分时成交；K 线 tab：F10 数据。
                  if (stock.period.isMinuteLike) ...[
                    if (quote != null && !quote.isIndex)
                      _QuoteBoard(quote: quote),
                    const SizedBox(height: 12),
                    _TradeTicks(trades: stock.trades),
                  ] else ...[
                    _F10Panel(f10: stock.f10),
                  ],
                ],
              ),
            ),
      bottomNavigationBar: SafeArea(
        child: Container(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 12),
          color: tc.bottomNav,
          child: Row(
            children: [
              Expanded(
                child: OutlinedButton.icon(
                  onPressed: () => ref.read(watchlistProvider.notifier).toggle(
                      symbol,
                      name: title,
                      market: quote?.market ?? detail?.market ?? ''),
                  icon: Icon(inWatchlist ? Icons.star : Icons.star_border),
                  label: Text(inWatchlist ? '已自选' : '加自选'),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _HeaderCard extends ConsumerWidget {
  final StockQuote? quote;
  final StockBasic? detail;
  final String fallbackName;
  final String fallbackSymbol;

  const _HeaderCard(
      {required this.quote,
      required this.detail,
      required this.fallbackName,
      required this.fallbackSymbol});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final tc = ref.watch(themeColors);
    final data = quote ?? detail;
    final pct = data?.pctChg ?? 0;
    final color = pct >= 0 ? tc.error : tc.success;
    final preClose = data?.preClose ?? 0;
    final high = data?.high ?? 0;
    final low = data?.low ?? 0;
    final volume = data?.volume ?? 0;
    final amount = data?.amount ?? 0;
    final amplitude = preClose > 0 ? (high - low) / preClose * 100 : 0.0;
    // 指数无涨跌停、换手率、市盈率、市值等个股专属字段，隐藏这些行。
    final isIndex = data?.isIndex ?? false;
    final isETF = data?.isETF ?? false;
    // 北交所涨跌停 ±30%，沪深主板 ±10%（ST/创业板/科创板另有规则，取通用值）。
    final isBJ = (data?.market ?? '').toLowerCase() == 'bj';
    final limitRatio = isBJ ? 0.3 : 0.1;
    final limitUp = preClose > 0 ? preClose * (1 + limitRatio) : 0.0;
    final limitDown = preClose > 0 ? preClose * (1 - limitRatio) : 0.0;
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
          color: tc.card, borderRadius: BorderRadius.circular(14)),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          // 左侧：股价 + 涨跌额/涨跌幅（大字突出）；右侧：成交额
          Row(
            crossAxisAlignment: CrossAxisAlignment.end,
            children: [
              Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(_fmt(data?.price),
                      style: TextStyle(
                          color: color,
                          fontSize: 30,
                          fontWeight: FontWeight.bold)),
                  const SizedBox(height: 4),
                  Row(
                    crossAxisAlignment: CrossAxisAlignment.end,
                    children: [
                      Text(_fmt(data?.change, signed: true),
                          style: TextStyle(
                              color: color,
                              fontSize: 14,
                              fontWeight: FontWeight.w600)),
                      const SizedBox(width: 8),
                      Text('${_fmt(pct, signed: true)}%',
                          style: TextStyle(
                              color: color,
                              fontSize: 14,
                              fontWeight: FontWeight.w600)),
                    ],
                  ),
                ],
              ),
              const Spacer(),
              Row(
                crossAxisAlignment: CrossAxisAlignment.end,
                mainAxisSize: MainAxisSize.min,
                children: [
                  _rightMetric(tc, '成交额', _compact(amount)),
                  const SizedBox(width: 20),
                  _rightMetric(tc, '成交量', _compact(volume)),
                ],
              ),
            ],
          ),
          const SizedBox(height: 14),
          // 三列指标网格，每行 3 个；左标签左对齐、右数值右对齐。
          _metricRow(tc, '今开', _fmt(data?.open), '最高', _fmt(high), '委比',
              '${_fmt(data?.commitRatio, signed: true)}%'),
          const SizedBox(height: 8),
          _metricRow(tc, '均价', _fmt(data?.averagePrice), '最低', _fmt(low), '量比',
              _fmt(data?.volumeRatio)),
          if (!isIndex && !isETF) ...[
            const SizedBox(height: 8),
            _metricRow(tc, '昨收', _fmt(preClose), '涨停价', _fmt(limitUp), '换手率',
                '${_fmt(data?.turnover)}%'),
            const SizedBox(height: 8),
            _metricRow(tc, '振幅', '${_fmt(amplitude)}%', '跌停价', _fmt(limitDown),
                '市盈率', _fmt(data?.pe)),
            const SizedBox(height: 8),
            _metricRow(tc, '总市值', _compact(data?.marketCap), '流通市值',
                _compact(data?.flowMarketCap), '市净率', _fmt(data?.pb),
                valueFontSizes: const [10, 10, 12]),
          ] else if (isETF) ...[
            // ETF 隐藏涨停价/跌停价/市盈率/市净率
            const SizedBox(height: 8),
            _metricRow(tc, '昨收', _fmt(preClose), '振幅', '${_fmt(amplitude)}%',
                '换手率', '${_fmt(data?.turnover)}%'),
            const SizedBox(height: 8),
            _metricRow(tc, '总市值', _compact(data?.marketCap), '流通市值',
                _compact(data?.flowMarketCap), '量比', _fmt(data?.volumeRatio),
                valueFontSizes: const [10, 10, 12]),
          ],
        ],
      ),
    );
  }
}

Widget _metricRow(ThemeColors tc, String l1, String v1, String l2, String v2,
    String l3, String v3,
    {List<double> valueFontSizes = const [12, 12, 12]}) {
  return Row(
    children: [
      Expanded(
        flex: 8,
        child: Padding(
            padding: const EdgeInsets.only(right: 5),
            child: _metricCell(tc, l1, v1, valueFontSizes[0])),
      ),
      Expanded(
        flex: 9,
        child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 3),
            child: _metricCell(tc, l2, v2, valueFontSizes[1])),
      ),
      Expanded(
        flex: 8,
        child: Padding(
            padding: const EdgeInsets.only(left: 5),
            child: _metricCell(tc, l3, v3, valueFontSizes[2])),
      ),
    ],
  );
}

Widget _metricCell(ThemeColors tc, String label, String value,
    [double valueFontSize = 12]) {
  return Row(
    children: [
      Text(label, style: TextStyle(color: tc.textTertiary, fontSize: 12)),
      const Spacer(),
      Text(value,
          style: TextStyle(color: tc.textPrimary, fontSize: valueFontSize)),
    ],
  );
}

Widget _rightMetric(ThemeColors tc, String label, String value) {
  return Column(
    crossAxisAlignment: CrossAxisAlignment.end,
    children: [
      Text(label, style: TextStyle(color: tc.textTertiary, fontSize: 11)),
      const SizedBox(height: 2),
      Text(value,
          style: TextStyle(
              color: tc.textPrimary,
              fontSize: 14,
              fontWeight: FontWeight.w600)),
    ],
  );
}

class _PeriodTabs extends ConsumerWidget {
  final KLinePeriod value;
  final ValueChanged<KLinePeriod> onChanged;

  const _PeriodTabs({required this.value, required this.onChanged});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final tc = ref.watch(themeColors);
    final accent = ref.watch(brandColor);
    return SingleChildScrollView(
      scrollDirection: Axis.horizontal,
      child: Row(
        // 年K无真实数据（腾讯年线仅返回当年），暂不展示。
        children: KLinePeriod.values
            .where((p) => p != KLinePeriod.year)
            .map((period) {
          final selected = period == value;
          return Padding(
            padding: const EdgeInsets.only(right: 8),
            child: ChoiceChip(
              label: Text(period.label),
              selected: selected,
              onSelected: (_) => onChanged(period),
              backgroundColor: tc.card,
              selectedColor: accent,
              labelStyle:
                  TextStyle(color: selected ? Colors.white : tc.textSecondary),
            ),
          );
        }).toList(),
      ),
    );
  }
}

class _QuoteBoard extends ConsumerWidget {
  final StockQuote quote;
  const _QuoteBoard({required this.quote});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final tc = ref.watch(themeColors);
    final maxVol = [
      ...quote.buy,
      ...quote.sell,
    ].fold<double>(0, (m, l) => l.volume > m ? l.volume : m);
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
          color: tc.card, borderRadius: BorderRadius.circular(14)),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text('五档行情',
            style: TextStyle(
                color: tc.textPrimary,
                fontSize: 16,
                fontWeight: FontWeight.bold)),
        const SizedBox(height: 10),
        // 表头：档位 | 价格 | 量 | 金额（价格/量/金额 居中均分，对齐一致、间隙均匀）
        Row(children: [
          SizedBox(
              width: 30,
              child: Text('档位',
                  style: TextStyle(color: tc.textTertiary, fontSize: 11))),
          Expanded(
              child: Text('价格',
                  style: TextStyle(color: tc.textTertiary, fontSize: 11),
                  textAlign: TextAlign.center)),
          Expanded(
              child: Text('量(手)',
                  style: TextStyle(color: tc.textTertiary, fontSize: 11),
                  textAlign: TextAlign.center)),
          Expanded(
              child: Text('金额',
                  style: TextStyle(color: tc.textTertiary, fontSize: 11),
                  textAlign: TextAlign.end)),
        ]),
        const SizedBox(height: 6),
        // 卖盘：卖5 在上，卖1 在下（接近现价）
        ...List.generate(5, (i) {
          final idx = 4 - i; // 4->0：卖5->卖1
          final lvl = quote.sell.length > idx ? quote.sell[idx] : null;
          return _bookRow(lvl, tc, tc.success, maxVol, '卖');
        }),
        Divider(height: 1, thickness: 1, color: Colors.grey.withOpacity(0.12)),
        // 买盘：买1 在上，买5 在下
        ...List.generate(5, (i) {
          final lvl = quote.buy.length > i ? quote.buy[i] : null;
          return _bookRow(lvl, tc, tc.error, maxVol, '买');
        }),
      ]),
    );
  }
}

Widget _bookRow(OrderBookLevel? row, ThemeColors tc, Color color, double maxVol,
    String sideLabel) {
  if (row == null) {
    return const SizedBox(height: 22);
  }
  final ratio =
      maxVol > 0 ? (row.volume / maxVol).clamp(0.0, 1.0).toDouble() : 0.0;
  return Padding(
    padding: const EdgeInsets.symmetric(vertical: 2),
    child: SizedBox(
      height: 20,
      child: Row(children: [
        SizedBox(
            width: 30,
            child: Text('$sideLabel${row.level}',
                style: TextStyle(color: tc.textTertiary, fontSize: 11))),
        Expanded(
            child: Text(_fmt(row.price),
                style: TextStyle(color: color, fontSize: 12),
                textAlign: TextAlign.center)),
        Expanded(
            child: SizedBox(
                height: 20,
                child: Stack(alignment: Alignment.center, children: [
                  Align(
                      alignment: Alignment.centerRight,
                      child: FractionallySizedBox(
                          widthFactor: ratio,
                          alignment: Alignment.centerRight,
                          child: Container(color: color.withOpacity(0.10)))),
                  Text(_compact(row.volume),
                      style: TextStyle(color: tc.textSecondary, fontSize: 11)),
                ]))),
        Expanded(
            child: Text(_fmtAmount(row.price, row.volume),
                style: TextStyle(color: tc.textSecondary, fontSize: 11),
                textAlign: TextAlign.end)),
      ]),
    ),
  );
}

class _TradeTicks extends ConsumerWidget {
  final List<TradeTick> trades;
  const _TradeTicks({required this.trades});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final tc = ref.watch(themeColors);
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
          color: tc.card, borderRadius: BorderRadius.circular(14)),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text('分时成交',
            style: TextStyle(
                color: tc.textPrimary,
                fontSize: 16,
                fontWeight: FontWeight.bold)),
        const SizedBox(height: 10),
        if (trades.isEmpty)
          Center(
              child: Text('暂无成交明细', style: TextStyle(color: tc.textTertiary)))
        else ...[
          // 表头：时间 | 价格 | 量 | 金额 | 方向（价格/量/金额 居中均分，间隙均匀）
          Row(children: [
            SizedBox(
                width: 56,
                child: Text('时间',
                    style: TextStyle(color: tc.textTertiary, fontSize: 11))),
            Expanded(
                child: Text('价格',
                    style: TextStyle(color: tc.textTertiary, fontSize: 11),
                    textAlign: TextAlign.center)),
            Expanded(
                child: Text('量(手)',
                    style: TextStyle(color: tc.textTertiary, fontSize: 11),
                    textAlign: TextAlign.center)),
            Expanded(
                child: Text('金额',
                    style: TextStyle(color: tc.textTertiary, fontSize: 11),
                    textAlign: TextAlign.end)),
            SizedBox(
                width: 42,
                child: Text('方向',
                    style: TextStyle(color: tc.textTertiary, fontSize: 11),
                    textAlign: TextAlign.center)),
          ]),
          const SizedBox(height: 4),
          ...trades.take(20).map((trade) => _tradeRow(trade, tc)),
        ],
      ]),
    );
  }
}

Widget _tradeRow(TradeTick trade, ThemeColors tc) {
  final isBuy = trade.side == 'buy';
  final isSell = trade.side == 'sell';
  final color = isBuy
      ? tc.error
      : isSell
          ? tc.success
          : tc.textTertiary;
  return Padding(
    padding: const EdgeInsets.symmetric(vertical: 4),
    child: Row(children: [
      SizedBox(
          width: 56,
          child: Text(_fmtTradeTime(trade.time),
              style: TextStyle(color: tc.textSecondary, fontSize: 12))),
      Expanded(
          child: Text(_fmt(trade.price),
              style: TextStyle(color: color, fontSize: 12),
              textAlign: TextAlign.center)),
      Expanded(
          child: Text(_compact(trade.volume),
              style: TextStyle(color: tc.textSecondary, fontSize: 12),
              textAlign: TextAlign.center)),
      Expanded(
          child: Text(_fmtAmount(trade.price, trade.volume),
              style: TextStyle(color: tc.textSecondary, fontSize: 11),
              textAlign: TextAlign.end)),
      SizedBox(
          width: 42,
          child: Icon(
            isBuy
                ? Icons.arrow_upward
                : isSell
                    ? Icons.arrow_downward
                    : Icons.remove,
            color: color,
            size: 14,
          )),
    ]),
  );
}

class _F10Panel extends ConsumerWidget {
  final StockF10? f10;
  const _F10Panel({this.f10});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final tc = ref.watch(themeColors);
    final p = f10?.profile;
    final f = f10?.finance;
    if (p == null && f == null) {
      return Container(
        padding: const EdgeInsets.all(28),
        decoration: BoxDecoration(
            color: tc.card, borderRadius: BorderRadius.circular(14)),
        child: Center(
            child: Text('暂无 F10 数据', style: TextStyle(color: tc.textTertiary))),
      );
    }
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        if (p != null) ...[
          _sectionCard(tc, '公司概况', [
            _kv(tc, '行业', p.industry),
            _kv(tc, '董事长', p.chairman),
            _kv(tc, '法人', p.legalPerson),
            _kv(tc, '董秘', p.secretary),
            _kv(tc, '注册资本',
                p.regCapital > 0 ? '${_fmt(p.regCapital)} 万元' : '-'),
            _kv(tc, '员工数', p.employees > 0 ? _compact(p.employees) : '-'),
            _kv(tc, '办公地址', p.address),
            _kvMultiline(tc, '公司简介', p.intro),
            _kvMultiline(tc, '经营范围', p.mainBusiness),
          ]),
          const SizedBox(height: 12),
        ],
        if (f != null)
          _sectionCard(
              tc, '财务摘要${f.reportDate.isNotEmpty ? "（${f.reportDate}）" : ""}', [
            _kv(tc, '营业收入', f.revenue > 0 ? _compact(f.revenue) : '-'),
            _kv(
                tc,
                '营收同比',
                f.revenueYoy != 0
                    ? '${_fmt(f.revenueYoy, signed: true)}%'
                    : '-'),
            _kv(tc, '净利润', f.netProfit != 0 ? _compact(f.netProfit) : '-'),
            _kv(
                tc,
                '净利同比',
                f.netProfitYoy != 0
                    ? '${_fmt(f.netProfitYoy, signed: true)}%'
                    : '-'),
            _kv(tc, 'ROE', f.roe != 0 ? '${_fmt(f.roe)}%' : '-'),
            _kv(tc, '毛利率',
                f.grossMargin != 0 ? '${_fmt(f.grossMargin)}%' : '-'),
            _kv(tc, '净利率', f.netMargin != 0 ? '${_fmt(f.netMargin)}%' : '-'),
          ]),
      ],
    );
  }
}

Widget _sectionCard(ThemeColors tc, String title, List<Widget> children) {
  return Container(
    padding: const EdgeInsets.all(14),
    decoration:
        BoxDecoration(color: tc.card, borderRadius: BorderRadius.circular(14)),
    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Text(title,
          style: TextStyle(
              color: tc.textPrimary,
              fontSize: 16,
              fontWeight: FontWeight.bold)),
      const SizedBox(height: 10),
      ...children,
    ]),
  );
}

Widget _kv(ThemeColors tc, String label, String value) {
  return Padding(
    padding: const EdgeInsets.symmetric(vertical: 3),
    child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
      SizedBox(
          width: 72,
          child: Text(label,
              style: TextStyle(color: tc.textTertiary, fontSize: 12))),
      Expanded(
          child: Text(value,
              style: TextStyle(color: tc.textPrimary, fontSize: 12))),
    ]),
  );
}

Widget _kvMultiline(ThemeColors tc, String label, String value) {
  if (value.isEmpty) return const SizedBox.shrink();
  return Padding(
    padding: const EdgeInsets.symmetric(vertical: 3),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(label, style: TextStyle(color: tc.textTertiary, fontSize: 12)),
        const SizedBox(height: 2),
        Text(value,
            style: TextStyle(color: tc.textPrimary, fontSize: 12, height: 1.5)),
      ],
    ),
  );
}

String _fmtTradeTime(String time) {
  // 腾讯分时时间为 HHMM 字符串（如 "1500"），补成 "15:00"。
  // 已带分隔符或其它格式原样返回。
  final t = time.trim();
  if (t.length == 4 && RegExp(r'^\d{4}$').hasMatch(t)) {
    return '${t.substring(0, 2)}:${t.substring(2)}';
  }
  return t;
}

String _fmt(dynamic value, {bool signed = false}) {
  final number = value is num
      ? value.toDouble()
      : double.tryParse(value?.toString() ?? '') ?? 0;
  final prefix = signed && number > 0 ? '+' : '';
  return '$prefix${number.toStringAsFixed(2)}';
}

String _compact(dynamic value) {
  final number = value is num
      ? value.toDouble()
      : double.tryParse(value?.toString() ?? '') ?? 0;
  // 万亿档：茅台/工行等超大市值直接显示「万亿」，避免「15188.49亿」之类长串溢出窄列。
  if (number >= 1000000000000) {
    return '${(number / 1000000000000).toStringAsFixed(2)}万亿';
  }
  if (number >= 100000000) return '${(number / 100000000).toStringAsFixed(2)}亿';
  if (number >= 10000) return '${(number / 10000).toStringAsFixed(2)}万';
  return number.toStringAsFixed(0);
}

/// 单笔金额 = 价格 × 量(手) × 100(股)，格式化为 元/万元/亿元。
/// 量单位为手（五档腾讯接口、分时成交东方财富接口均未转股），故 ×100。
/// 五档行情与分时成交共用。
String _fmtAmount(double price, double volume) {
  final amount = price * volume * 100;
  return '${_compact(amount)}元';
}
