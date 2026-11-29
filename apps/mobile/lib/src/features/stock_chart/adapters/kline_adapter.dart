import 'package:flutter/material.dart';
import 'package:flutter_kline/chart/bar_chart.dart';
import 'package:flutter_kline/chart/candlestick_chart.dart';
import 'package:flutter_kline/chart/line_chart.dart';
import 'package:flutter_kline/common/chart_data.dart';
import 'package:flutter_kline/common/k_chart_data_source.dart';

import 'package:hotwave_app/src/features/stock_chart/indicators/indicator_calculator.dart';
import 'package:hotwave_app/src/features/stock_chart/indicators/indicator_models.dart';
import 'package:hotwave_app/src/models/kline.dart';

class StockKlineAdapter {
  static const Color upColor = Color(0xFFE34D59);
  static const Color downColor = Color(0xFF00A870);
  static const Color ma5Color = Color(0xFFF5BA18);
  static const Color ma10Color = Color(0xFF366EF4);
  static const Color ma20Color = Color(0xFF8B5CF6);

  static KChartDataSource toDataSource(
    List<KLinePoint> points, {
    StockSubIndicator indicator = StockSubIndicator.vol,
    int showDataNum = 60,
  }) {
    final rows = IndicatorCalculator.calculate(points);
    return KChartDataSource(
      originCharts: [
        _mainChart(rows),
        _subChart(rows, indicator),
      ],
      showDataNum: showDataNum,
    );
  }

  static ChartData _mainChart(List<IndicatorPoint> rows) {
    return ChartData(
      id: 'main',
      name: 'MA',
      baseCharts: [
        CandlestickChart(
          id: 'candlestick',
          name: 'K线',
          data: rows.asMap().entries.map((entry) {
            final row = entry.value;
            return CandlestickChartData(
              id: entry.key.toString(),
              dateTime: _parseDateTime(row.time),
              open: row.open,
              close: row.close,
              high: row.high,
              low: row.low,
              color: row.close >= row.open ? upColor : downColor,
              extrasData: {'time': row.time, 'volume': row.volume, 'amount': row.amount},
            );
          }).toList(),
        ),
        _line('ma5', 'MA5', rows, (e) => e.ma5, ma5Color),
        _line('ma10', 'MA10', rows, (e) => e.ma10, ma10Color),
        _line('ma20', 'MA20', rows, (e) => e.ma20, ma20Color),
      ],
    );
  }

  static ChartData _subChart(List<IndicatorPoint> rows, StockSubIndicator indicator) {
    switch (indicator) {
      case StockSubIndicator.macd:
        return ChartData(
          id: 'macd',
          name: 'MACD',
          baseCharts: [
            _bar('macd-bar', 'MACD', rows, (e) => e.macd),
            _line('dif', 'DIF', rows, (e) => e.dif, ma5Color),
            _line('dea', 'DEA', rows, (e) => e.dea, ma10Color),
          ],
        );
      case StockSubIndicator.kdj:
        return ChartData(
          id: 'kdj',
          name: 'KDJ',
          baseCharts: [
            _line('k', 'K', rows, (e) => e.k, ma5Color),
            _line('d', 'D', rows, (e) => e.d, ma10Color),
            _line('j', 'J', rows, (e) => e.j, ma20Color),
          ],
        );
      case StockSubIndicator.vol:
        return ChartData(
          id: 'vol',
          name: 'VOL',
          baseCharts: [
            _bar('volume', 'VOL', rows, (e) => e.volume),
            _line('volume-ma5', 'MA5', rows, (e) => e.volumeMa5, ma5Color),
            _line('volume-ma10', 'MA10', rows, (e) => e.volumeMa10, ma10Color),
          ],
        );
    }
  }

  static LineChart _line(String id, String name, List<IndicatorPoint> rows, double? Function(IndicatorPoint) selector, Color color) {
    return LineChart(
      id: id,
      name: name,
      color: color,
      data: rows.asMap().entries.map((entry) {
        return LineChartData(
          id: entry.key.toString(),
          dateTime: _parseDateTime(entry.value.time),
          value: selector(entry.value),
        );
      }).toList(),
    );
  }

  static BarChart _bar(String id, String name, List<IndicatorPoint> rows, double Function(IndicatorPoint) selector) {
    return BarChart(
      id: id,
      name: name,
      data: rows.asMap().entries.map((entry) {
        final row = entry.value;
        return BarChartData(
          id: entry.key.toString(),
          dateTime: _parseDateTime(row.time),
          value: selector(row),
          color: row.close >= row.open ? upColor : downColor,
        );
      }).toList(),
    );
  }

  static DateTime _parseDateTime(String value) {
    final normalized = value.trim().replaceAll('/', '-');
    return DateTime.tryParse(normalized) ?? DateTime.fromMillisecondsSinceEpoch(0);
  }
}
