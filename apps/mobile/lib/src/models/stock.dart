class StockBasic {
  final String symbol;
  final String code;
  final String tsCode;
  final String market;
  final String name;
  final double price;
  final double preClose;
  final double open;
  final double high;
  final double low;
  final double change;
  final double pctChg;
  final double volume;
  final double amount;
  final double turnover;
  final double pe;
  final double pb;
  final double marketCap;
  final double flowMarketCap;
  final double volumeRatio;
  final double commitRatio;
  final double averagePrice;
  final bool isIndex;

  StockBasic({
    required this.symbol,
    required this.code,
    required this.tsCode,
    required this.market,
    required this.name,
    required this.price,
    required this.preClose,
    required this.open,
    required this.high,
    required this.low,
    required this.change,
    required this.pctChg,
    required this.volume,
    required this.amount,
    required this.turnover,
    required this.pe,
    required this.pb,
    required this.marketCap,
    required this.flowMarketCap,
    this.volumeRatio = 0,
    this.commitRatio = 0,
    this.averagePrice = 0,
    this.isIndex = false,
  });

  factory StockBasic.fromJson(Map<String, dynamic> json) {
    return StockBasic(
      symbol: json['symbol']?.toString() ?? '',
      code: json['code']?.toString() ?? '',
      tsCode: json['tsCode']?.toString() ?? json['ts_code']?.toString() ?? '',
      market: json['market']?.toString() ?? '',
      name: json['name']?.toString() ?? '',
      price: _toDouble(json['price']),
      preClose: _toDouble(json['preClose']),
      open: _toDouble(json['open']),
      high: _toDouble(json['high']),
      low: _toDouble(json['low']),
      change: _toDouble(json['change']),
      pctChg: _toDouble(json['pctChg']),
      volume: _toDouble(json['volume']),
      amount: _toDouble(json['amount']),
      turnover: _toDouble(json['turnover']),
      pe: _toDouble(json['pe']),
      pb: _toDouble(json['pb']),
      marketCap: _toDouble(json['marketCap']),
      flowMarketCap: _toDouble(json['flowMarketCap']),
      volumeRatio: _toDouble(json['volumeRatio']),
      commitRatio: _toDouble(json['commitRatio']),
      averagePrice: _toDouble(json['averagePrice']),
      isIndex: json['isIndex'] == true,
    );
  }

  /// 是否为 ETF（沪 50/51/52/56/58、深 15/16/18 开头）
  bool get isETF {
    if (code.length < 6) return false;
    const prefixes = {'50', '51', '52', '56', '58', '15', '16', '18'};
    return prefixes.contains(code.substring(0, 2));
  }
}

class OrderBookLevel {
  final int level;
  final double price;
  final double volume;

  OrderBookLevel({required this.level, required this.price, required this.volume});

  factory OrderBookLevel.fromJson(Map<String, dynamic> json) {
    return OrderBookLevel(
      level: (json['level'] as num?)?.toInt() ?? 0,
      price: _toDouble(json['price']),
      volume: _toDouble(json['volume']),
    );
  }
}

class StockQuote extends StockBasic {
  final List<OrderBookLevel> buy;
  final List<OrderBookLevel> sell;

  StockQuote({
    required super.symbol,
    required super.code,
    required super.tsCode,
    required super.market,
    required super.name,
    required super.price,
    required super.preClose,
    required super.open,
    required super.high,
    required super.low,
    required super.change,
    required super.pctChg,
    required super.volume,
    required super.amount,
    required super.turnover,
    required super.pe,
    required super.pb,
    required super.marketCap,
    required super.flowMarketCap,
    super.volumeRatio,
    super.commitRatio,
    super.averagePrice,
    super.isIndex,
    required this.buy,
    required this.sell,
  });

  factory StockQuote.fromJson(Map<String, dynamic> json) {
    return StockQuote(
      symbol: json['symbol']?.toString() ?? '',
      code: json['code']?.toString() ?? '',
      tsCode: json['tsCode']?.toString() ?? json['ts_code']?.toString() ?? '',
      market: json['market']?.toString() ?? '',
      name: json['name']?.toString() ?? '',
      price: _toDouble(json['price']),
      preClose: _toDouble(json['preClose']),
      open: _toDouble(json['open']),
      high: _toDouble(json['high']),
      low: _toDouble(json['low']),
      change: _toDouble(json['change']),
      pctChg: _toDouble(json['pctChg']),
      volume: _toDouble(json['volume']),
      amount: _toDouble(json['amount']),
      turnover: _toDouble(json['turnover']),
      pe: _toDouble(json['pe']),
      pb: _toDouble(json['pb']),
      marketCap: _toDouble(json['marketCap']),
      flowMarketCap: _toDouble(json['flowMarketCap']),
      volumeRatio: _toDouble(json['volumeRatio']),
      commitRatio: _toDouble(json['commitRatio']),
      averagePrice: _toDouble(json['averagePrice']),
      isIndex: json['isIndex'] == true,
      buy: ((json['buy'] as List?) ?? []).map((e) => OrderBookLevel.fromJson(Map<String, dynamic>.from(e))).toList(),
      sell: ((json['sell'] as List?) ?? []).map((e) => OrderBookLevel.fromJson(Map<String, dynamic>.from(e))).toList(),
    );
  }
}

class TradeTick {
  final String id;
  final String time;
  final double price;
  final double volume;
  final double amount;
  final String side;

  TradeTick({required this.id, required this.time, required this.price, required this.volume, required this.amount, required this.side});

  factory TradeTick.fromJson(Map<String, dynamic> json) {
    return TradeTick(
      id: json['id']?.toString() ?? '',
      time: json['time']?.toString() ?? '',
      price: _toDouble(json['price']),
      volume: _toDouble(json['volume']),
      amount: _toDouble(json['amount']),
      side: json['side']?.toString() ?? 'neutral',
    );
  }
}

double _toDouble(dynamic value) {
  if (value is num) return value.toDouble();
  return double.tryParse(value?.toString() ?? '') ?? 0;
}

/// F10 公司概况
class StockF10Profile {
  final String name;
  final String industry;
  final String mainBusiness;
  final double regCapital; // 万元
  final double employees;
  final String intro;
  final String legalPerson;
  final String secretary;
  final String chairman;
  final String address;

  StockF10Profile({
    required this.name,
    required this.industry,
    required this.mainBusiness,
    required this.regCapital,
    required this.employees,
    required this.intro,
    required this.legalPerson,
    required this.secretary,
    required this.chairman,
    required this.address,
  });

  factory StockF10Profile.fromJson(Map<String, dynamic> json) {
    return StockF10Profile(
      name: json['name']?.toString() ?? '',
      industry: json['industry']?.toString() ?? '',
      mainBusiness: json['mainBusiness']?.toString() ?? '',
      regCapital: _toDouble(json['regCapital']),
      employees: _toDouble(json['employees']),
      intro: json['intro']?.toString() ?? '',
      legalPerson: json['legalPerson']?.toString() ?? '',
      secretary: json['secretary']?.toString() ?? '',
      chairman: json['chairman']?.toString() ?? '',
      address: json['address']?.toString() ?? '',
    );
  }
}

/// F10 财务摘要（最新报告期）
class StockF10Finance {
  final String reportDate;
  final double revenue;
  final double revenueYoy; // 同比 %
  final double netProfit;
  final double netProfitYoy; // 同比 %
  final double roe; // %
  final double grossMargin; // 毛利率 %
  final double netMargin; // 净利率 %

  StockF10Finance({
    required this.reportDate,
    required this.revenue,
    required this.revenueYoy,
    required this.netProfit,
    required this.netProfitYoy,
    required this.roe,
    required this.grossMargin,
    required this.netMargin,
  });

  factory StockF10Finance.fromJson(Map<String, dynamic> json) {
    return StockF10Finance(
      reportDate: json['reportDate']?.toString() ?? '',
      revenue: _toDouble(json['revenue']),
      revenueYoy: _toDouble(json['revenueYoy']),
      netProfit: _toDouble(json['netProfit']),
      netProfitYoy: _toDouble(json['netProfitYoy']),
      roe: _toDouble(json['roe']),
      grossMargin: _toDouble(json['grossMargin']),
      netMargin: _toDouble(json['netMargin']),
    );
  }
}

/// F10 = 概况 + 财务（任一可能为空）
class StockF10 {
  final StockF10Profile? profile;
  final StockF10Finance? finance;

  StockF10({this.profile, this.finance});

  factory StockF10.fromJson(Map<String, dynamic> json) {
    final p = json['profile'];
    final f = json['finance'];
    return StockF10(
      profile: p is Map ? StockF10Profile.fromJson(Map<String, dynamic>.from(p)) : null,
      finance: f is Map ? StockF10Finance.fromJson(Map<String, dynamic>.from(f)) : null,
    );
  }
}
