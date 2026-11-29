import 'package:hotwave_app/src/utils/datetime_util.dart';

/// AI / 交易执行日志状态。
enum ExecutionLogStatus {
  success,
  failure,
  pending,
  skipped,
}

/// 单条执行日志。
class ExecutionLog {
  final int id;
  final String title;
  final String description;
  final ExecutionLogStatus status;
  final DateTime createdAt;

  const ExecutionLog({
    required this.id,
    required this.title,
    required this.description,
    required this.status,
    required this.createdAt,
  });

  factory ExecutionLog.fromJson(Map<String, dynamic> json) {
    final statusStr = json['status']?.toString().toLowerCase() ?? 'pending';
    return ExecutionLog(
      id: (json['id'] as num?)?.toInt() ?? 0,
      title: json['title']?.toString() ?? '',
      description: json['description']?.toString() ?? '',
      status: parseStatus(statusStr),
      // created_at 为 SQLite datetime('now') 存的 UTC 无时区字符串，
      // 用 parseServerTime 当 UTC 解析再转本地，避免偏早 8 小时。
      createdAt: parseServerTime(json['created_at']?.toString() ?? ''),
    );
  }

  static ExecutionLogStatus parseStatus(String s) {
    switch (s) {
      case 'success':
      case 'succeeded':
      case 'done':
        return ExecutionLogStatus.success;
      case 'failure':
      case 'failed':
      case 'error':
        return ExecutionLogStatus.failure;
      case 'skipped':
        return ExecutionLogStatus.skipped;
      default:
        return ExecutionLogStatus.pending;
    }
  }
}
