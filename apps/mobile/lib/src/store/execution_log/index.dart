import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'package:hotwave_app/src/models/execution_log.dart';
import 'package:hotwave_app/src/services/execution_log_service.dart';

class ExecutionLogState {
  final bool loading;
  final bool loadingMore;
  final String? error;
  final List<ExecutionLog> logs;
  final int offset;
  final bool hasMore;

  const ExecutionLogState({
    this.loading = false,
    this.loadingMore = false,
    this.error,
    this.logs = const [],
    this.offset = 0,
    this.hasMore = true,
  });

  ExecutionLogState copyWith({
    bool? loading,
    bool? loadingMore,
    String? error,
    bool clearError = false,
    List<ExecutionLog>? logs,
    int? offset,
    bool? hasMore,
  }) {
    return ExecutionLogState(
      loading: loading ?? this.loading,
      loadingMore: loadingMore ?? this.loadingMore,
      error: clearError ? null : error ?? this.error,
      logs: logs ?? this.logs,
      offset: offset ?? this.offset,
      hasMore: hasMore ?? this.hasMore,
    );
  }
}

class ExecutionLogNotifier extends StateNotifier<ExecutionLogState> {
  ExecutionLogNotifier() : super(const ExecutionLogState());

  static const int _pageSize = 10;

  Future<void> load({bool refresh = true, String mode = 'paper'}) async {
    if (refresh) {
      state = state.copyWith(loading: true, clearError: true);
    } else {
      state = state.copyWith(loadingMore: true, clearError: true);
    }
    try {
      final nextOffset = refresh ? 0 : state.offset;
      final page = nextOffset ~/ _pageSize + 1;
      final rows = await ExecutionLogService.getLogs(
        mode: mode,
        page: page,
        pageSize: _pageSize,
      );
      final allLogs = refresh ? rows : [...state.logs, ...rows];
      state = state.copyWith(
        loading: false,
        loadingMore: false,
        logs: allLogs,
        offset: nextOffset + rows.length,
        hasMore: rows.length >= _pageSize,
      );
    } catch (e) {
      state = state.copyWith(
        loading: false,
        loadingMore: false,
        error: e.toString(),
      );
    }
  }

  Future<void> loadMore({String mode = 'paper'}) async {
    if (state.loadingMore || !state.hasMore) return;
    await load(refresh: false, mode: mode);
  }
}

final executionLogProvider =
    StateNotifierProvider<ExecutionLogNotifier, ExecutionLogState>((ref) {
  return ExecutionLogNotifier();
});
