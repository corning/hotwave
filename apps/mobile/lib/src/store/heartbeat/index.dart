import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:hotwave_app/src/models/heartbeat_report.dart';
import 'package:hotwave_app/src/services/heartbeat_service.dart';

/// 简报中心状态：按日期全量列表 + 未读数（不分页）。
class HeartbeatState {
  final bool loading;
  final String? error;
  final List<HeartbeatReport> reports;
  final int unreadCount;
  /// 当前查看的日期（YYYY-MM-DD 北京时区，默认今天）
  final String selectedDate;

  const HeartbeatState({
    this.loading = false,
    this.error,
    this.reports = const [],
    this.unreadCount = 0,
    this.selectedDate = '',
  });

  HeartbeatState copyWith({
    bool? loading,
    String? error,
    List<HeartbeatReport>? reports,
    int? unreadCount,
    String? selectedDate,
  }) {
    return HeartbeatState(
      loading: loading ?? this.loading,
      error: error,
      reports: reports ?? this.reports,
      unreadCount: unreadCount ?? this.unreadCount,
      selectedDate: selectedDate ?? this.selectedDate,
    );
  }
}

class HeartbeatNotifier extends StateNotifier<HeartbeatState> {
  HeartbeatNotifier() : super(HeartbeatState(selectedDate: _todayLocal()));

  /// 本地今天的日期（YYYY-MM-DD）。
  static String _todayLocal() {
    final d = DateTime.now();
    return '${d.year}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';
  }

  /// 加载指定日期的全部决策记录（date 留空用 selectedDate）。
  Future<void> load({String? date}) async {
    final d = date ?? state.selectedDate;
    state = state.copyWith(loading: true, error: null, selectedDate: d);
    try {
      final reports = await HeartbeatService.fetchReports(date: d);
      state = state.copyWith(loading: false, reports: reports, error: null);
    } catch (_) {
      state = state.copyWith(loading: false, error: '加载失败');
    }
  }

  /// 切换查看日期（重新加载）。
  Future<void> selectDate(String date) async {
    await load(date: date);
  }

  /// 拉取未读数（驾驶舱加载时调）。
  Future<void> refreshUnread() async {
    final count = await HeartbeatService.getUnread();
    state = state.copyWith(unreadCount: count);
  }

  /// 清零未读（进入简报中心时调）。
  void clearUnread() {
    state = state.copyWith(unreadCount: 0);
  }
}

final heartbeatProvider =
    StateNotifierProvider<HeartbeatNotifier, HeartbeatState>(
        (ref) => HeartbeatNotifier());
