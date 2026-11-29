/// 服务端时间解析工具。
///
/// hotwave_server 的 SQLite 表（trades / execution_logs / ...）created_at 列默认
/// `datetime('now')`，存的是 **UTC** 无时区后缀字符串（如 "2026-07-02 01:46:29"）。
/// Dart `DateTime.parse` 对无时区后缀的字符串按 **local** 解析，会偏早 8 小时
/// （北京时区下显示比实际早 8 小时）。统一用本工具解析：当 UTC 解析再转本地时区。
///
/// 用法：`final dt = parseServerTime(json['created_at']);` 后直接用 dt.month/hour 等
/// （已是本地时区值）。
DateTime parseServerTime(String s, {DateTime? fallback}) {
  fallback ??= DateTime.now();
  if (s.isEmpty) return fallback;
  String iso = s.contains('T') ? s : s.replaceAll(' ', 'T');
  final hasTz = iso.endsWith('Z') ||
      iso.contains('+') ||
      RegExp(r'-\d{2}:\d{2}$').hasMatch(iso);
  if (!hasTz) iso = '${iso}Z';
  return DateTime.tryParse(iso)?.toLocal() ?? fallback;
}

/// 将服务端 UTC 时间字符串格式化为本地时区显示串。
/// withYear=true 返回 "YYYY-MM-DD HH:MM"，否则 "MM-DD HH:MM"。
String formatServerTime(String s, {bool withYear = false}) {
  final dt = parseServerTime(s);
  final m = dt.month.toString().padLeft(2, '0');
  final d = dt.day.toString().padLeft(2, '0');
  final h = dt.hour.toString().padLeft(2, '0');
  final min = dt.minute.toString().padLeft(2, '0');
  return withYear ? '${dt.year}-$m-$d $h:$min' : '$m-$d $h:$min';
}
