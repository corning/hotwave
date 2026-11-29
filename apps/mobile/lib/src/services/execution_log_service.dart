import 'package:hotwave_app/src/config/api.dart';
import 'package:hotwave_app/src/models/execution_log.dart';
import 'package:hotwave_app/src/utils/http_util.dart';

class ExecutionLogService {
  static Future<List<ExecutionLog>> getLogs({
    String mode = 'paper',
    int page = 1,
    int pageSize = 10,
  }) async {
    final response = await HttpUtil.getInstance()?.get(
      Api.executionLogs,
      {
        'mode': mode,
        'page': page,
        'pageSize': pageSize,
      },
    );
    if (response?.statusCode == 200) {
      final payload = response?.data?['payload'];
      if (payload != null) {
        final rows = (payload['rows'] as List?) ?? [];
        return rows
            .map((e) => ExecutionLog.fromJson(e as Map<String, dynamic>))
            .toList();
      }
    }
    throw Exception(HttpUtil.serverError(response, '获取执行日志失败'));
  }
}
