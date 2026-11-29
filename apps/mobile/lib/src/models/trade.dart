/// 交易记录模型（模拟盘 paper / 实盘 live）。
class TradeRecord {
  final int id;
  final int userId;
  final String mode;       // paper | live
  final String stockCode;
  final String stockName;
  final String bsType;     // buy | sell
  final double price;
  final int amount;
  final double cost;
  final double total;
  final String status;
  final String entrustNo;
  final String strategyTag;
  final double pnl;
  final String note;
  final String createdAt;

  TradeRecord({
    required this.id,
    required this.userId,
    required this.mode,
    required this.stockCode,
    required this.stockName,
    required this.bsType,
    required this.price,
    required this.amount,
    required this.cost,
    required this.total,
    required this.status,
    required this.entrustNo,
    required this.strategyTag,
    required this.pnl,
    required this.note,
    required this.createdAt,
  });

  bool get isBuy => bsType == 'buy';

  factory TradeRecord.fromJson(Map<String, dynamic> json) {
    return TradeRecord(
      id: (json['id'] as num?)?.toInt() ?? 0,
      userId: (json['user_id'] as num?)?.toInt() ?? 0,
      mode: json['mode']?.toString() ?? 'paper',
      stockCode: json['stock_code']?.toString() ?? '',
      stockName: json['stock_name']?.toString() ?? '',
      bsType: json['bs_type']?.toString() ?? 'buy',
      price: (json['price'] as num?)?.toDouble() ?? 0,
      amount: (json['amount'] as num?)?.toInt() ?? 0,
      cost: (json['cost'] as num?)?.toDouble() ?? 0,
      total: (json['total'] as num?)?.toDouble() ?? 0,
      status: json['status']?.toString() ?? 'filled',
      entrustNo: json['entrust_no']?.toString() ?? '',
      strategyTag: json['strategy_tag']?.toString() ?? '',
      pnl: (json['pnl'] as num?)?.toDouble() ?? 0,
      note: json['note']?.toString() ?? '',
      createdAt: json['created_at']?.toString() ?? '',
    );
  }
}

/// 交易统计。
class TradeStats {
  final int totalCount;
  final int buyCount;
  final int sellCount;
  final double winRate;
  final double totalPnl;
  final double totalAmount;
  final List<StrategyStat> byStrategy;

  TradeStats({
    required this.totalCount,
    required this.buyCount,
    required this.sellCount,
    required this.winRate,
    required this.totalPnl,
    required this.totalAmount,
    required this.byStrategy,
  });

  factory TradeStats.fromJson(Map<String, dynamic> json) {
    final list = (json['byStrategy'] as List?) ?? [];
    return TradeStats(
      totalCount: (json['totalCount'] as num?)?.toInt() ?? 0,
      buyCount: (json['buyCount'] as num?)?.toInt() ?? 0,
      sellCount: (json['sellCount'] as num?)?.toInt() ?? 0,
      winRate: (json['winRate'] as num?)?.toDouble() ?? 0,
      totalPnl: (json['totalPnl'] as num?)?.toDouble() ?? 0,
      totalAmount: (json['totalAmount'] as num?)?.toDouble() ?? 0,
      byStrategy: list
          .map((e) => StrategyStat.fromJson(Map<String, dynamic>.from(e)))
          .toList(),
    );
  }
}

class StrategyStat {
  final String strategyTag;
  final int count;
  final double pnl;

  StrategyStat({
    required this.strategyTag,
    required this.count,
    required this.pnl,
  });

  factory StrategyStat.fromJson(Map<String, dynamic> json) {
    return StrategyStat(
      strategyTag: json['strategy_tag']?.toString() ?? '',
      count: (json['count'] as num?)?.toInt() ?? 0,
      pnl: (json['pnl'] as num?)?.toDouble() ?? 0,
    );
  }
}
