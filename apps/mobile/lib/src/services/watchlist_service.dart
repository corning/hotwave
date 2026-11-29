import 'package:hotwave_app/src/config/api.dart';
import 'package:hotwave_app/src/models/watchlist.dart';
import 'package:hotwave_app/src/utils/http_util.dart';

class WatchlistService {
  static Future<List<WatchlistItem>> getWatchlist() async {
    final response = await HttpUtil.getInstance()?.get(Api.watchlist, {});
    final list = response?.data?['payload'] as List? ?? [];
    return list.map((e) => WatchlistItem.fromJson(Map<String, dynamic>.from(e))).toList();
  }

  static Future<WatchlistItem?> add(String symbol, {String name = '', String market = '', String type = 'stock', String note = ''}) async {
    final response = await HttpUtil.getInstance()?.post(Api.watchlist, {
      'symbol': symbol,
      'name': name,
      'market': market,
      'type': type,
      'note': note,
    });
    final data = response?.data?['payload'];
    if (data is Map) return WatchlistItem.fromJson(Map<String, dynamic>.from(data));
    return null;
  }

  static Future<bool> remove(String symbol) async {
    final response = await HttpUtil.getInstance()?.delete('${Api.watchlist}/$symbol', {});
    return response?.data?['ok'] == true;
  }
}
