enum KLinePeriod {
  minute,
  fiveDay,
  day,
  week,
  month,
  quarter,
  year,
}

extension KLinePeriodValue on KLinePeriod {
  String get apiValue {
    switch (this) {
      case KLinePeriod.minute:
        return '1d';
      case KLinePeriod.fiveDay:
        return '5d';
      case KLinePeriod.day:
        return 'day';
      case KLinePeriod.week:
        return 'week';
      case KLinePeriod.month:
        return 'month';
      case KLinePeriod.quarter:
        return 'quarter';
      case KLinePeriod.year:
        return 'year';
    }
  }

  String get label {
    switch (this) {
      case KLinePeriod.minute:
        return '分时';
      case KLinePeriod.fiveDay:
        return '五日';
      case KLinePeriod.day:
        return '日K';
      case KLinePeriod.week:
        return '周K';
      case KLinePeriod.month:
        return '月K';
      case KLinePeriod.quarter:
        return '季K';
      case KLinePeriod.year:
        return '年K';
    }
  }

  /// 分时类（分时图）：显示五档 + 分时成交；K 线类显示 F10。
  bool get isMinuteLike =>
      this == KLinePeriod.minute || this == KLinePeriod.fiveDay;
}

class KLinePoint {
  final String time;
  final double open;
  final double close;
  final double high;
  final double low;
  final double volume;
  final double amount;

  KLinePoint({required this.time, required this.open, required this.close, required this.high, required this.low, required this.volume, required this.amount});

  factory KLinePoint.fromJson(Map<String, dynamic> json) {
    return KLinePoint(
      time: json['time']?.toString() ?? '',
      open: _toDouble(json['open']),
      close: _toDouble(json['close']),
      high: _toDouble(json['high']),
      low: _toDouble(json['low']),
      volume: _toDouble(json['volume']),
      amount: _toDouble(json['amount']),
    );
  }
}

class TimelinePoint {
  final String time;
  final double price;
  final double volume;
  final double amount;
  final double avgPrice;

  TimelinePoint({required this.time, required this.price, required this.volume, required this.amount, required this.avgPrice});

  factory TimelinePoint.fromJson(Map<String, dynamic> json) {
    return TimelinePoint(
      time: json['time']?.toString() ?? '',
      price: _toDouble(json['price']),
      volume: _toDouble(json['volume']),
      amount: _toDouble(json['amount']),
      avgPrice: _toDouble(json['avgPrice']),
    );
  }
}

double _toDouble(dynamic value) {
  if (value is num) return value.toDouble();
  return double.tryParse(value?.toString() ?? '') ?? 0;
}
