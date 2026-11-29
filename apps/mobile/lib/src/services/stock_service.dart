import 'package:hotwave_app/src/config/api.dart';
import 'package:hotwave_app/src/models/kline.dart';
import 'package:hotwave_app/src/models/stock.dart';
import 'package:hotwave_app/src/utils/http_util.dart';

class StockSearchResult {
  final String symbol;
  final String name;
  final String tsCode;
  final int type;

  StockSearchResult({required this.symbol, required this.name, required this.tsCode, required this.type});

  factory StockSearchResult.fromJson(Map<String, dynamic> json) {
    final rawType = json['type'];
    int typeInt = 0;
    if (rawType is num) {
      typeInt = rawType.toInt();
    } else if (rawType is String) {
      typeInt = int.tryParse(rawType) ?? 0;
    }
    return StockSearchResult(
      symbol: json['symbol']?.toString() ?? '',
      name: json['name']?.toString() ?? '',
      tsCode: json['ts_code']?.toString() ?? json['tsCode']?.toString() ?? '',
      type: typeInt,
    );
  }
}

class StockService {
  static Future<List<StockSearchResult>> searchStocks(String q) async {
    final response = await HttpUtil.getInstance()?.get(Api.stockSearch, {'q': q});
    final list = response?.data?['payload'] as List? ?? [];
    return list.map((e) => StockSearchResult.fromJson(Map<String, dynamic>.from(e))).toList();
  }

  static Future<StockBasic?> getDetail(String symbol) async {
    final response = await HttpUtil.getInstance()?.get(Api.stockDetail, {'symbol': symbol});
    final data = response?.data?['payload'];
    if (data is Map) return StockBasic.fromJson(Map<String, dynamic>.from(data));
    return null;
  }

  static Future<StockQuote?> getQuote(String symbol) async {
    final response = await HttpUtil.getInstance()?.get(Api.stockQuote, {'symbol': symbol});
    final data = response?.data?['payload'];
    if (data is Map) return StockQuote.fromJson(Map<String, dynamic>.from(data));
    return null;
  }

  static Future<List<KLinePoint>> getKline(String symbol, KLinePeriod period, {int limit = 320}) async {
    final response = await HttpUtil.getInstance()?.get(Api.stockKline, {
      'symbol': symbol,
      'period': period.apiValue,
      'limit': limit,
    });
    final list = response?.data?['payload'] as List? ?? [];
    return list.map((e) => KLinePoint.fromJson(Map<String, dynamic>.from(e))).toList();
  }

  static Future<List<TimelinePoint>> getTimeline(String symbol, KLinePeriod period) async {
    final response = await HttpUtil.getInstance()?.get(Api.stockTimeline, {
      'symbol': symbol,
      'range': period.apiValue,
    });
    final list = response?.data?['payload'] as List? ?? [];
    return list.map((e) => TimelinePoint.fromJson(Map<String, dynamic>.from(e))).toList();
  }

  static Future<List<TradeTick>> getTrades(String symbol, {int limit = 50}) async {
    final response = await HttpUtil.getInstance()?.get(Api.stockTrades, {
      'symbol': symbol,
      'limit': limit,
    });
    final list = response?.data?['payload'] as List? ?? [];
    return list.map((e) => TradeTick.fromJson(Map<String, dynamic>.from(e))).toList();
  }

  static Future<StockF10?> getF10(String symbol) async {
    final response = await HttpUtil.getInstance()?.get(Api.stockF10, {'symbol': symbol});
    final data = response?.data?['payload'];
    if (data is Map) return StockF10.fromJson(Map<String, dynamic>.from(data));
    return null;
  }

  static Future<List<StockBasic>> getBatchQuotes(List<String> symbols) async {
    final response = await HttpUtil.getInstance()?.get(
      Api.stockQuoteBatch,
      {'symbols': symbols.join(',')},
    );
    final list = response?.data?['payload'] as List? ?? [];
    return list.map((e) => StockBasic.fromJson(Map<String, dynamic>.from(e))).toList();
  }

  static Future<List<StockSearchResult>> getHotStocks({String type = 'a', String? source}) async {
    final params = <String, dynamic>{'type': type};
    if (source != null && source.isNotEmpty) params['source'] = source;
    final response = await HttpUtil.getInstance()?.get(Api.stockHot, params);
    final list = response?.data?['payload'] as List? ?? [];
    return list.map((e) => StockSearchResult.fromJson(Map<String, dynamic>.from(e))).toList();
  }
}
