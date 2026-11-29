class MonitorAlert {
  final String id;
  final String level; // info, warning, critical
  final MonitorItem item;
  final Map<String, dynamic> metrics;
  final List<LinkedItem>? linked;
  final String? message;
  final int timestamp;

  MonitorAlert({
    required this.id,
    required this.level,
    required this.item,
    required this.metrics,
    this.linked,
    this.message,
    required this.timestamp,
  });

  factory MonitorAlert.fromJson(Map<String, dynamic> json) {
    return MonitorAlert(
      id: json['id']?.toString() ?? '',
      level: json['level'] ?? 'info',
      item: MonitorItem.fromJson(json['item'] as Map<String, dynamic>? ?? {}),
      metrics: Map<String, dynamic>.from(json['metrics'] ?? {}),
      linked: (json['linked'] as List<dynamic>?)
          ?.map((e) => LinkedItem.fromJson(e as Map<String, dynamic>))
          .toList(),
      message: json['message'] as String?,
      timestamp: json['timestamp'] as int? ?? DateTime.now().millisecondsSinceEpoch,
    );
  }

  String get timeStr {
    final dt = DateTime.fromMillisecondsSinceEpoch(timestamp);
    return '${dt.hour.toString().padLeft(2, '0')}:${dt.minute.toString().padLeft(2, '0')}:${dt.second.toString().padLeft(2, '0')}';
  }

  String get symbolDisplay {
    final typeLabel = switch (item.type) {
      'stock' => '',
      'index' => '指数',
      'flow' => '资金',
      'linked' => '联动',
      _ => '',
    };
    return '$typeLabel${item.symbol}';
  }
}

class MonitorItem {
  final String id;
  final String symbol;
  final String type;
  final String? name;

  MonitorItem({
    required this.id,
    required this.symbol,
    required this.type,
    this.name,
  });

  factory MonitorItem.fromJson(Map<String, dynamic> json) {
    return MonitorItem(
      id: json['id']?.toString() ?? '',
      symbol: json['symbol'] ?? '',
      type: json['type'] ?? 'stock',
      name: json['name'] as String?,
    );
  }
}

class LinkedItem {
  final String symbol;
  final double changePct;

  LinkedItem({required this.symbol, required this.changePct});

  factory LinkedItem.fromJson(Map<String, dynamic> json) {
    return LinkedItem(
      symbol: json['symbol'] ?? '',
      changePct: (json['change_pct'] as num?)?.toDouble() ?? 0.0,
    );
  }
}

class MonitorStatus {
  final bool running;
  final int items;
  final int alertsToday;
  final int uptimeMs;
  final String tradingSession;

  MonitorStatus({
    required this.running,
    required this.items,
    required this.alertsToday,
    required this.uptimeMs,
    required this.tradingSession,
  });

  factory MonitorStatus.fromJson(Map<String, dynamic> json) {
    return MonitorStatus(
      running: json['running'] == true,
      items: json['items'] as int? ?? 0,
      alertsToday: json['alertsToday'] as int? ?? 0,
      uptimeMs: json['uptimeMs'] as int? ?? 0,
      tradingSession: json['tradingSession'] ?? 'unknown',
    );
  }
}
