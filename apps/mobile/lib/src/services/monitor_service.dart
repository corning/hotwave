import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:hotwave_app/src/config/api.dart';
import 'package:hotwave_app/src/models/monitor_alert.dart';
import 'package:hotwave_app/src/utils/http_util.dart';

// ============== Stock Search Result ==============

class StockSearchResult {
  final String symbol;
  final String name;
  final String tsCode;
  final int type;

  StockSearchResult({
    required this.symbol,
    required this.name,
    required this.tsCode,
    required this.type,
  });

  factory StockSearchResult.fromJson(Map<String, dynamic> json) {
    return StockSearchResult(
      symbol: json['symbol'] ?? '',
      name: json['name'] ?? '',
      tsCode: json['ts_code'] ?? '',
      type: json['type'] as int? ?? 1,
    );
  }

  String get displayName => name.isEmpty ? symbol : '$name ($symbol)';
}

// ============== Monitor Service State ==============

class MonitorState {
  final bool connected;
  final bool engineRunning;
  final int alertsToday;
  final int itemCount;
  final String tradingSession;
  final String? errorMessage;
  final List<MonitorAlert> alerts;
  final List<MonitorItem> monitoredItems;

  const MonitorState({
    this.connected = false,
    this.engineRunning = false,
    this.alertsToday = 0,
    this.itemCount = 0,
    this.tradingSession = '--',
    this.errorMessage,
    this.alerts = const [],
    this.monitoredItems = const [],
  });

  MonitorState copyWith({
    bool? connected,
    bool? engineRunning,
    int? alertsToday,
    int? itemCount,
    String? tradingSession,
    String? errorMessage,
    List<MonitorAlert>? alerts,
    List<MonitorItem>? monitoredItems,
  }) {
    return MonitorState(
      connected: connected ?? this.connected,
      engineRunning: engineRunning ?? this.engineRunning,
      alertsToday: alertsToday ?? this.alertsToday,
      itemCount: itemCount ?? this.itemCount,
      tradingSession: tradingSession ?? this.tradingSession,
      errorMessage: errorMessage,
      alerts: alerts ?? this.alerts,
      monitoredItems: monitoredItems ?? this.monitoredItems,
    );
  }
}

// ============== Monitor Service ==============

class MonitorService extends StateNotifier<MonitorState> {
  StreamSubscription<String>? _subscription;
  HttpClient? _httpClient;
  Timer? _reconnectTimer;
  int _reconnectAttempts = 0;
  bool _disposed = false;

  MonitorService() : super(const MonitorState());

  /// Connect to the monitor alerts SSE endpoint
  ///
  /// 实现说明：OHOS（flutter_ohos 3.22.1）上 Dio ResponseType.stream 不触发 onData
  /// （同 chat_service），此处用 dart:io HttpClient 直接请求 SSE。普通同步请求仍用 Dio。
  Future<void> connect() async {
    _reconnectTimer?.cancel();
    _reconnectTimer = null;
    _subscription?.cancel();
    _subscription = null;
    _httpClient?.close();
    _httpClient = null;
    _reconnectAttempts = 0;

    final http = HttpUtil.getInstance();
    if (http == null) {
      state = state.copyWith(errorMessage: '网络不可用', connected: false);
      return;
    }

    final token = HttpUtil.getCachedToken();
    final url = '${Api.baseUrl}${Api.monitorAlerts}';

    final client = HttpClient();
    client.connectionTimeout = const Duration(seconds: 6);

    HttpClientRequest request;
    HttpClientResponse response;
    try {
      request = await client.getUrl(Uri.parse(url));
      request.headers.set('Authorization', 'Bearer $token');
      request.headers.set('Accept', 'text/event-stream');
      request.headers.set('version', '1.0.0');
      response = await request.close().timeout(const Duration(seconds: 30));
      if (response.statusCode != 200) {
        state = state.copyWith(connected: false, errorMessage: '连接监控告警服务失败');
        client.close();
        return;
      }
    } catch (e) {
      state = state.copyWith(connected: false, errorMessage: '连接监控告警服务失败: $e');
      client.close();
      return;
    }

    _httpClient = client;
    // 重连时重置告警列表，避免 SSE 初始推送 recentAlerts 导致翻倍
    state = state.copyWith(connected: true, errorMessage: null, alerts: []);

    String buffer = '';
    String? currentEvent;
    String? currentData;

    _subscription = response.transform(utf8.decoder).listen(
      (data) {
        buffer += data;
        final lines = buffer.split('\n');
        buffer = lines.removeLast();

        for (final line in lines) {
          if (line.startsWith(':')) continue;

          if (line.startsWith('event: ')) {
            currentEvent = line.substring(7).trim();
          } else if (line.startsWith('data: ')) {
            currentData = line.substring(6).trim();
          } else if (line.isEmpty && currentEvent != null && currentData != null) {
            _handleEvent(currentEvent!, currentData!);
            currentEvent = null;
            currentData = null;
          }
        }
      },
      onError: (e) {
        if (!_disposed) {
          state = state.copyWith(connected: false, errorMessage: '监控连接异常: $e');
          _scheduleReconnect();
        }
      },
      onDone: () {
        if (!_disposed) {
          state = state.copyWith(connected: false);
          _scheduleReconnect();
        }
      },
      cancelOnError: false,
    );
  }

  void _scheduleReconnect() {
    if (_disposed) return;
    _reconnectTimer?.cancel();
    _reconnectAttempts++;
    // Exponential backoff: 2s, 4s, 8s, 16s, max 30s
    final delay = Duration(seconds: (_reconnectAttempts * 2).clamp(2, 30));
    _reconnectTimer = Timer(delay, () {
      if (!_disposed) {
        state = state.copyWith(errorMessage: '正在重连监控服务...');
        connect();
      }
    });
  }

  void _handleEvent(String event, String data) {
    try {
      final parsed = jsonDecode(data);
      switch (event) {
        case 'monitor_alert':
          final map = Map<String, dynamic>.from(parsed);
          final alert = MonitorAlert.fromJson(map);
          state = state.copyWith(
            alerts: [alert, ...state.alerts],
            alertsToday: state.alertsToday + 1,
          );
          break;

        case 'monitor_status':
          final map = Map<String, dynamic>.from(parsed);
          final running = map['running'] == true;
          final alertsToday = map['alertsToday'] as int? ?? state.alertsToday;
          final itemCount = map['items'] as int? ?? state.itemCount;
          final session = map['tradingSession'] as String? ?? state.tradingSession;
          state = state.copyWith(
            engineRunning: running,
            alertsToday: alertsToday,
            itemCount: itemCount,
            tradingSession: session,
            errorMessage: running ? null : state.errorMessage,
          );
          break;

        case 'monitor_items':
          final list = (parsed as List<dynamic>)
              .map((e) => MonitorItem.fromJson(Map<String, dynamic>.from(e)))
              .toList();
          state = state.copyWith(monitoredItems: list, itemCount: list.length);
          break;

        case 'error':
          final map = Map<String, dynamic>.from(parsed);
          state = state.copyWith(errorMessage: map['message'] as String? ?? '监控错误');
          break;
      }
    } catch (_) {}
  }

  /// Subscribe a stock for monitoring
  Future<bool> subscribe(String symbol, {String type = 'stock'}) async {
    final http = HttpUtil.getInstance();
    if (http == null) return false;

    final response = await http.post(Api.monitorSubscribe, {
      'symbol': symbol,
      'type': type,
    });

    return response?.statusCode == 200;
  }

  /// Unsubscribe a stock from monitoring
  Future<bool> unsubscribe(String symbol) async {
    final http = HttpUtil.getInstance();
    if (http == null) return false;

    final response = await http.post(Api.monitorUnsubscribe, {
      'symbol': symbol,
    });

    return response?.statusCode == 200;
  }

  /// Search stocks by code or name
  Future<List<StockSearchResult>> searchStocks(String query) async {
    if (query.trim().isEmpty) return [];
    final http = HttpUtil.getInstance();
    if (http == null) return [];

    final response = await http.get(Api.monitorSearchStocks, {'q': query.trim()});
    if (response?.statusCode != 200 || response?.data == null) return [];

    final body = response!.data as Map<String, dynamic>;
    if (body['ok'] != true || body['payload'] == null) return [];

    final list = body['payload'] as List<dynamic>;
    return list
        .map((e) => StockSearchResult.fromJson(Map<String, dynamic>.from(e)))
        .toList();
  }

  /// Disconnect from the SSE endpoint
  void disconnect() {
    _reconnectTimer?.cancel();
    _reconnectTimer = null;
    _subscription?.cancel();
    _subscription = null;
    _httpClient?.close();
    _httpClient = null;
    _reconnectAttempts = 0;
    state = const MonitorState();
  }

  @override
  void dispose() {
    _disposed = true;
    disconnect();
    super.dispose();
  }
}

// ============== Riverpod Provider ==============

final monitorServiceProvider = StateNotifierProvider<MonitorService, MonitorState>((ref) {
  return MonitorService();
});
