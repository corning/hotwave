/// 账户资产概览（模拟盘 / 实盘）。
class AccountSummary {
  final String mode; // paper | live
  final double totalAssets;
  final double availableFunds;
  final double positionMarketValue;

  const AccountSummary({
    required this.mode,
    required this.totalAssets,
    required this.availableFunds,
    required this.positionMarketValue,
  });

  factory AccountSummary.fromJson(Map<String, dynamic> json) {
    double asDouble(dynamic v) {
      if (v is num) return v.toDouble();
      return double.tryParse(v?.toString() ?? '') ?? 0;
    }
    return AccountSummary(
      mode: json['mode']?.toString() ?? 'paper',
      // 兼容驼峰与下划线两种命名
      totalAssets: asDouble(json['totalAssets'] ?? json['total_assets']),
      availableFunds: asDouble(json['availableFunds'] ?? json['available_funds']),
      positionMarketValue:
          asDouble(json['positionMarketValue'] ?? json['position_market_value']),
    );
  }

  Map<String, dynamic> toJson() => {
        'mode': mode,
        'total_assets': totalAssets,
        'available_funds': availableFunds,
        'position_market_value': positionMarketValue,
      };
}
