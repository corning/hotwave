import 'package:hotwave_app/src/config/api.dart';
import 'package:hotwave_app/src/models/heartbeat_report.dart';
import 'package:hotwave_app/src/utils/http_util.dart';

/// LLM 决策记录服务：按日期全量拉取（默认今天）。
class HeartbeatService {
  /// 拉取指定日期（YYYY-MM-DD 北京时区）的全部决策记录，倒序。
  /// date 留空由服务端默认今天。
  static Future<List<HeartbeatReport>> fetchReports({String? date}) async {
    final params = <String, dynamic>{};
    if (date != null) params['date'] = date;
    final response =
        await HttpUtil.getInstance()?.get(Api.heartbeatReports, params);
    final payload = response?.data?['payload'] as Map?;
    final rows = (payload?['rows'] as List?)
            ?.map((e) => HeartbeatReport.fromJson(Map<String, dynamic>.from(e)))
            .toList() ??
        const <HeartbeatReport>[];
    return rows;
  }

  /// 获取简报未读数。失败返回 0。
  static Future<int> getUnread() async {
    try {
      final response = await HttpUtil.getInstance()
          ?.get(Api.heartbeatReportsUnread, <String, dynamic>{});
      if (response?.statusCode == 200 && response?.data != null) {
        return (response!.data['unread'] ?? 0) as int;
      }
    } catch (_) {}
    return 0;
  }

  /// 标记简报已读（进入简报中心时调用，清零红点）。
  static Future<void> markRead() async {
    try {
      await HttpUtil.getInstance()?.post(Api.heartbeatReportsRead, {});
    } catch (_) {}
  }
}
