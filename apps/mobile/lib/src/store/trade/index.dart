import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:hotwave_app/src/models/trade.dart';
import 'package:hotwave_app/src/services/trade_service.dart';

class TradeState {
  final bool loading;
  final String? error;
  final String mode; // paper | live
  final List<TradeRecord> records;
  final TradeStats? stats;

  const TradeState({
    this.loading = false,
    this.error,
    this.mode = 'paper',
    this.records = const [],
    this.stats,
  });

  TradeState copyWith({
    bool? loading,
    String? error,
    bool clearError = false,
    String? mode,
    List<TradeRecord>? records,
    TradeStats? stats,
  }) {
    return TradeState(
      loading: loading ?? this.loading,
      error: clearError ? null : error ?? this.error,
      mode: mode ?? this.mode,
      records: records ?? this.records,
      stats: stats ?? this.stats,
    );
  }
}

class TradeNotifier extends StateNotifier<TradeState> {
  TradeNotifier() : super(const TradeState());

  Future<void> load({String? mode, bool reloadStats = true}) async {
    final m = mode ?? state.mode;
    state = state.copyWith(loading: true, clearError: true, mode: m);
    try {
      final futures = await Future.wait([
        TradeService.getTrades(mode: m, pageSize: 200),
        if (reloadStats) TradeService.getStats(mode: m) else Future.value(null),
      ]);
      final records = futures[0] as List<TradeRecord>;
      final stats = futures[1] as TradeStats?;
      state = state.copyWith(
        loading: false,
        records: records,
        stats: stats ?? state.stats,
      );
    } catch (e) {
      state = state.copyWith(loading: false, error: e.toString());
    }
  }

  /// 静默刷新：不切 loading（避免轮询时列表抖动），仅更新数据与统计。
  Future<void> silentRefresh() async {
    try {
      final futures = await Future.wait([
        TradeService.getTrades(mode: state.mode, pageSize: 200),
        TradeService.getStats(mode: state.mode),
      ]);
      final records = futures[0] as List<TradeRecord>;
      final stats = futures[1] as TradeStats?;
      state = state.copyWith(
        records: records,
        stats: stats ?? state.stats,
      );
    } catch (_) {
      // 静默刷新失败不打扰用户，保留旧数据
    }
  }

  Future<void> switchMode(String m) async {
    if (m == state.mode) return;
    await load(mode: m, reloadStats: true);
  }
}

final tradeProvider = StateNotifierProvider<TradeNotifier, TradeState>((ref) {
  return TradeNotifier();
});
