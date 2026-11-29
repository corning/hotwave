import 'package:flutter/material.dart';
import 'package:flutter_kline/chart/bar_chart.dart';
import 'package:flutter_kline/chart/line_chart.dart';
import 'package:flutter_kline/common/chart_data.dart';
import 'package:flutter_kline/common/k_chart_data_source.dart';
import 'package:flutter_kline/common/kline_config.dart';
import 'package:flutter_kline/widget/k_minute_chart_widget.dart';

import 'package:hotwave_app/src/models/kline.dart';

class TimelineChartWidget extends StatelessWidget {
  final List<TimelinePoint> points;
  final double preClose;
  final double height;
  final KLinePeriod period;

  const TimelineChartWidget({
    super.key,
    required this.points,
    required this.preClose,
    required this.period,
    this.height = 320,
  });

  @override
  Widget build(BuildContext context) {
    if (points.isEmpty) return _empty('暂无分时数据');
    final source = _source();
    final prices = points.map((e) => e.price).where((e) => e > 0).toList();
    final minPrice = prices.isEmpty ? preClose : prices.reduce((a, b) => a < b ? a : b);
    final maxPrice = prices.isEmpty ? preClose : prices.reduce((a, b) => a > b ? a : b);
    return SizedBox(
      height: height,
      child: KMinuteChartWidget(
        source: source,
        middleNum: preClose > 0 ? preClose : points.last.price,
        differenceNumbers: [minPrice, maxPrice],
        chartNum: 2,
        overlayEntryLocationKey: null,
        onTapIndicator: (_) {},
      ),
    );
  }

  KChartDataSource _source() {
    // 单日分时：宽度固定分 240 个交易分钟槽，已发生点画在对应槽位，
    // 未发生槽位留空（不渲染分时线/成交量柱）。主图 MinuteChartRenderer
    // 会把数据补空到 dataNum，副图成交量按同一 showDataNum 等分宽度，
    // 二者 x 轴基准一致。五日分时为历史多日，按实际点数占满。
    final slotCount = period == KLinePeriod.minute ? KlineConfig.minuteDataNum : points.length;
    return KChartDataSource(
      originCharts: [
        ChartData(
          id: 'minute-main',
          name: '分时',
          baseCharts: [
            LineChart(
              id: 'price',
              name: '价格',
              color: const Color(0xFFF5BA18),
              data: points.asMap().entries.map((entry) {
                return LineChartData(
                  id: entry.key.toString(),
                  dateTime: _parseDateTime(entry.value.time),
                  value: entry.value.price,
                );
              }).toList(),
            ),
            LineChart(
              id: 'avg',
              name: '均价',
              color: const Color(0xFF366EF4),
              data: points.asMap().entries.map((entry) {
                return LineChartData(
                  id: entry.key.toString(),
                  dateTime: _parseDateTime(entry.value.time),
                  value: entry.value.avgPrice,
                );
              }).toList(),
            ),
          ],
        ),
        ChartData(
          id: 'minute-vol',
          name: 'VOL',
          baseCharts: [
            BarChart(
              id: 'volume',
              name: '成交量',
              data: points.asMap().entries.map((entry) {
                final i = entry.key;
                final cur = entry.value.price;
                // 涨红跌绿：当前价 vs 前一笔价（首根对比昨收 preClose）
                final prev = i == 0 ? preClose : points[i - 1].price;
                final isUp = cur >= prev;
                return BarChartData(
                  id: i.toString(),
                  dateTime: _parseDateTime(entry.value.time),
                  value: entry.value.volume,
                  color: isUp ? const Color(0xFFE34D59) : const Color(0xFF00A870),
                );
              }).toList(),
            ),
          ],
        ),
      ],
      showDataNum: slotCount,
    );
  }

  DateTime _parseDateTime(String value) {
    final normalized = value.trim().replaceAll('/', '-');
    if (RegExp(r'^\d{2}:\d{2}$').hasMatch(normalized)) {
      final now = DateTime.now();
      final date = '${now.year.toString().padLeft(4, '0')}-${now.month.toString().padLeft(2, '0')}-${now.day.toString().padLeft(2, '0')}';
      return DateTime.tryParse('$date $normalized:00') ?? now;
    }
    return DateTime.tryParse(normalized) ?? DateTime.fromMillisecondsSinceEpoch(0);
  }

  Widget _empty(String text) {
    return SizedBox(
      height: height,
      child: Center(
        child: Text(text, style: const TextStyle(color: Color(0xFF8B909A), fontSize: 13)),
      ),
    );
  }
}
