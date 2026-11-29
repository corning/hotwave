import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'package:hotwave_app/src/models/account_summary.dart';
import 'package:hotwave_app/src/services/account_service.dart';

const _kAccountModeKey = 'account_mode'; // paper | live

class AccountState {
  final bool loading;
  final String? error;
  final String mode; // paper | live
  final AccountSummary? summary;

  const AccountState({
    this.loading = false,
    this.error,
    this.mode = 'paper',
    this.summary,
  });

  AccountState copyWith({
    bool? loading,
    String? error,
    bool clearError = false,
    String? mode,
    AccountSummary? summary,
  }) {
    return AccountState(
      loading: loading ?? this.loading,
      error: clearError ? null : error ?? this.error,
      mode: mode ?? this.mode,
      summary: summary ?? this.summary,
    );
  }
}

class AccountNotifier extends StateNotifier<AccountState> {
  AccountNotifier() : super(const AccountState());

  Future<void> init() async {
    final prefs = await SharedPreferences.getInstance();
    final savedMode = prefs.getString(_kAccountModeKey) ?? 'paper';
    state = state.copyWith(
      mode: savedMode,
      clearError: true,
    );
    await loadSummary();
  }

  Future<void> loadSummary() async {
    state = state.copyWith(loading: true, clearError: true);
    try {
      final summary = await AccountService.getSummary(mode: state.mode);
      state = state.copyWith(loading: false, summary: summary);
    } catch (e) {
      state = state.copyWith(loading: false, error: e.toString());
    }
  }

  /// 切换账户模式并重新拉取对应模式的资产。
  /// 即使 mode 与当前相同（如外部同步触发），也强制重拉，确保显示的是该账户实际资产。
  Future<void> switchMode(String mode) async {
    final changed = mode != state.mode;
    if (changed) {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setString(_kAccountModeKey, mode);
      state = state.copyWith(mode: mode, summary: null, clearError: true);
    }
    await loadSummary();
  }

}

final accountProvider =
    StateNotifierProvider<AccountNotifier, AccountState>((ref) {
  return AccountNotifier();
});
