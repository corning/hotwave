import 'dart:math';

import 'package:hotwave_app/src/features/stock_chart/indicators/indicator_models.dart';
import 'package:hotwave_app/src/models/kline.dart';

class IndicatorCalculator {
  static List<IndicatorPoint> calculate(List<KLinePoint> points) {
    var rows = points
        .map((e) => IndicatorPoint(
              time: e.time,
              open: e.open,
              close: e.close,
              high: e.high,
              low: e.low,
              volume: e.volume,
              amount: e.amount,
            ))
        .toList();
    rows = _calcMa(rows);
    rows = _calcVolumeMa(rows);
    rows = _calcMacd(rows);
    rows = _calcKdj(rows);
    return rows;
  }

  static List<IndicatorPoint> _calcMa(List<IndicatorPoint> rows) {
    double ma5 = 0;
    double ma10 = 0;
    double ma20 = 0;
    double ma30 = 0;
    double ma60 = 0;

    return rows.asMap().entries.map((entry) {
      final i = entry.key;
      final row = entry.value;
      ma5 += row.close;
      ma10 += row.close;
      ma20 += row.close;
      ma30 += row.close;
      ma60 += row.close;

      double? v5;
      double? v10;
      double? v20;
      double? v30;
      double? v60;

      if (i == 4) v5 = ma5 / 5;
      if (i > 4) {
        ma5 -= rows[i - 5].close;
        v5 = ma5 / 5;
      }
      if (i == 9) v10 = ma10 / 10;
      if (i > 9) {
        ma10 -= rows[i - 10].close;
        v10 = ma10 / 10;
      }
      if (i == 19) v20 = ma20 / 20;
      if (i > 19) {
        ma20 -= rows[i - 20].close;
        v20 = ma20 / 20;
      }
      if (i == 29) v30 = ma30 / 30;
      if (i > 29) {
        ma30 -= rows[i - 30].close;
        v30 = ma30 / 30;
      }
      if (i == 59) v60 = ma60 / 60;
      if (i > 59) {
        ma60 -= rows[i - 60].close;
        v60 = ma60 / 60;
      }

      return row.copyWith(ma5: v5, ma10: v10, ma20: v20, ma30: v30, ma60: v60);
    }).toList();
  }

  static List<IndicatorPoint> _calcVolumeMa(List<IndicatorPoint> rows) {
    double volumeMa5 = 0;
    double volumeMa10 = 0;
    return rows.asMap().entries.map((entry) {
      final i = entry.key;
      final row = entry.value;
      volumeMa5 += row.volume;
      volumeMa10 += row.volume;

      double v5 = 0;
      double v10 = 0;
      if (i == 4) v5 = volumeMa5 / 5;
      if (i > 4) {
        volumeMa5 -= rows[i - 5].volume;
        v5 = volumeMa5 / 5;
      }
      if (i == 9) v10 = volumeMa10 / 10;
      if (i > 9) {
        volumeMa10 -= rows[i - 10].volume;
        v10 = volumeMa10 / 10;
      }
      return row.copyWith(volumeMa5: v5, volumeMa10: v10);
    }).toList();
  }

  static List<IndicatorPoint> _calcMacd(List<IndicatorPoint> rows) {
    double ema12 = 0;
    double ema26 = 0;
    double dea = 0;
    return rows.asMap().entries.map((entry) {
      final i = entry.key;
      final row = entry.value;
      if (i == 0) {
        ema12 = row.close;
        ema26 = row.close;
      } else {
        ema12 = ema12 * 11 / 13 + row.close * 2 / 13;
        ema26 = ema26 * 25 / 27 + row.close * 2 / 27;
      }
      final dif = ema12 - ema26;
      dea = dea * 8 / 10 + dif * 2 / 10;
      final macd = (dif - dea) * 2;
      return row.copyWith(dif: dif, dea: dea, macd: macd);
    }).toList();
  }

  static List<IndicatorPoint> _calcKdj(List<IndicatorPoint> rows) {
    double k = 50;
    double d = 50;
    return rows.asMap().entries.map((entry) {
      final i = entry.key;
      final row = entry.value;
      final start = max(0, i - 13);
      double max14 = -double.maxFinite;
      double min14 = double.maxFinite;
      for (var index = start; index <= i; index++) {
        max14 = max(max14, rows[index].high);
        min14 = min(min14, rows[index].low);
      }
      var rsv = max14 == min14 ? 0.0 : 100 * (row.close - min14) / (max14 - min14);
      if (rsv.isNaN) rsv = 0;
      if (i > 0) {
        k = (rsv + 2 * k) / 3;
        d = (k + 2 * d) / 3;
      }
      if (i < 13) return row.copyWith(k: 0, d: 0, j: 0);
      if (i == 13 || i == 14) return row.copyWith(k: k, d: 0, j: 0);
      return row.copyWith(k: k, d: d, j: 3 * k - 2 * d);
    }).toList();
  }
}
