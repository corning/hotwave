enum StockSubIndicator {
  vol,
  macd,
  kdj,
}

extension StockSubIndicatorLabel on StockSubIndicator {
  String get label {
    switch (this) {
      case StockSubIndicator.vol:
        return 'VOL';
      case StockSubIndicator.macd:
        return 'MACD';
      case StockSubIndicator.kdj:
        return 'KDJ';
    }
  }
}

class IndicatorPoint {
  final String time;
  final double open;
  final double close;
  final double high;
  final double low;
  final double volume;
  final double amount;
  final double? ma5;
  final double? ma10;
  final double? ma20;
  final double? ma30;
  final double? ma60;
  final double volumeMa5;
  final double volumeMa10;
  final double dif;
  final double dea;
  final double macd;
  final double k;
  final double d;
  final double j;

  const IndicatorPoint({
    required this.time,
    required this.open,
    required this.close,
    required this.high,
    required this.low,
    required this.volume,
    required this.amount,
    this.ma5,
    this.ma10,
    this.ma20,
    this.ma30,
    this.ma60,
    this.volumeMa5 = 0,
    this.volumeMa10 = 0,
    this.dif = 0,
    this.dea = 0,
    this.macd = 0,
    this.k = 0,
    this.d = 0,
    this.j = 0,
  });

  IndicatorPoint copyWith({
    double? ma5,
    double? ma10,
    double? ma20,
    double? ma30,
    double? ma60,
    double? volumeMa5,
    double? volumeMa10,
    double? dif,
    double? dea,
    double? macd,
    double? k,
    double? d,
    double? j,
  }) {
    return IndicatorPoint(
      time: time,
      open: open,
      close: close,
      high: high,
      low: low,
      volume: volume,
      amount: amount,
      ma5: ma5 ?? this.ma5,
      ma10: ma10 ?? this.ma10,
      ma20: ma20 ?? this.ma20,
      ma30: ma30 ?? this.ma30,
      ma60: ma60 ?? this.ma60,
      volumeMa5: volumeMa5 ?? this.volumeMa5,
      volumeMa10: volumeMa10 ?? this.volumeMa10,
      dif: dif ?? this.dif,
      dea: dea ?? this.dea,
      macd: macd ?? this.macd,
      k: k ?? this.k,
      d: d ?? this.d,
      j: j ?? this.j,
    );
  }
}
