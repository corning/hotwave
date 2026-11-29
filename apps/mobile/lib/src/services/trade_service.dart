import 'package:hotwave_app/src/config/api.dart';
import 'package:hotwave_app/src/models/trade.dart';
import 'package:hotwave_app/src/utils/http_util.dart';

class TradeService {
  /// 拉取交易记录列表。mode: paper|live
  static Future<List<TradeRecord>> getTrades({
    String mode = 'paper',
    int page = 1,
    int pageSize = 50,
  }) async {
    final response = await HttpUtil.getInstance()?.get(Api.trades, {
      'mode': mode,
      'page': '$page',
      'pageSize': '$pageSize',
    });
    final list = response?.data?['payload']?['rows'] as List? ?? [];
    return list
        .map((e) => TradeRecord.fromJson(Map<String, dynamic>.from(e)))
        .toList();
  }

  /// 交易统计
  static Future<TradeStats> getStats({String mode = 'paper'}) async {
    final response = await HttpUtil.getInstance()?.get(Api.tradesStats, {
      'mode': mode,
    });
    final data = response?.data?['payload'];
    if (data is Map) {
      return TradeStats.fromJson(Map<String, dynamic>.from(data));
    }
    return TradeStats(
      totalCount: 0,
      buyCount: 0,
      sellCount: 0,
      winRate: 0,
      totalPnl: 0,
      totalAmount: 0,
      byStrategy: [],
    );
  }

  /// 一键清仓：卖出当前账户所有持仓，返回 {liquidated, totalPnl}
  static Future<Map<String, dynamic>> liquidate(String mode) async {
    final response = await HttpUtil.getInstance()?.post(
      Api.tradesLiquidate,
      {'mode': mode},
    );
    if (response?.statusCode == 200) {
      final payload = response?.data?['payload'];
      if (payload is Map) {
        return Map<String, dynamic>.from(payload);
      }
    }
    throw Exception(HttpUtil.serverError(response, '一键清仓失败'));
  }

  /// 查询 hotwave 实盘就绪状态：{mode, liveReady, inTradingSession}
  /// 前端据此判断「真实账户」是否可用（实盘未配置则禁用真实清仓）。
  static Future<Map<String, dynamic>> fetchTraderStatus() async {
    final response = await HttpUtil.getInstance()?.get(Api.tradesStatus, {});
    final payload = response?.data?['payload'];
    if (payload is Map) {
      return Map<String, dynamic>.from(payload);
    }
    throw Exception(HttpUtil.serverError(response, '交易状态查询失败'));
  }
}
