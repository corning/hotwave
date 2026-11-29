import 'package:hotwave_app/src/utils/datetime_util.dart';

/// LLM 决策记录（heartbeat / alert / schedule 三类，独立表 heartbeat_reports）。
class HeartbeatReport {
  final int id;
  final String runId;
  final String content;
  final DateTime createdAt;
  /// 决策来源：heartbeat（心跳定时）/ alert（异动告警）/ schedule（定时任务）
  final String source;
  /// alert 关联标的（heartbeat/schedule 为空）
  final String? symbol;
  final int inputTokens;
  final int outputTokens;
  final int totalTokens;
  final double cost;
  /// 触发原因（含并发等待记录，如"与心跳并发，等待 3200ms"）
  final String? triggerReason;

  const HeartbeatReport({
    required this.id,
    required this.runId,
    required this.content,
    required this.createdAt,
    this.source = 'heartbeat',
    this.symbol,
    this.inputTokens = 0,
    this.outputTokens = 0,
    this.totalTokens = 0,
    this.cost = 0,
    this.triggerReason,
  });

  factory HeartbeatReport.fromJson(Map<String, dynamic> json) {
    // created_at 为 SQLite datetime('now') 格式 "YYYY-MM-DD HH:MM:SS"（UTC 无时区后缀）。
    // 用 parseServerTime 统一解析（补 Z 当 UTC 再 toLocal），避免显示成 UTC 非北京时间。
    final createdAt = parseServerTime(json['created_at']?.toString() ?? '');
    return HeartbeatReport(
      id: (json['id'] as num?)?.toInt() ?? 0,
      runId: json['run_id'] as String? ?? '',
      content: json['content'] as String? ?? '',
      createdAt: createdAt,
      source: json['source'] as String? ?? 'heartbeat',
      symbol: json['symbol'] as String?,
      inputTokens: (json['input_tokens'] as num?)?.toInt() ?? 0,
      outputTokens: (json['output_tokens'] as num?)?.toInt() ?? 0,
      totalTokens: (json['total_tokens'] as num?)?.toInt() ?? 0,
      cost: (json['cost'] as num?)?.toDouble() ?? 0,
      triggerReason: json['trigger_reason'] as String?,
    );
  }
}
