import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:hotwave_app/src/models/watchlist.dart';
import 'package:hotwave_app/src/services/watchlist_service.dart';

class WatchlistState {
  final bool loading;
  final String? error;
  final List<WatchlistItem> items;

  const WatchlistState({
    this.loading = false,
    this.error,
    this.items = const [],
  });

  WatchlistState copyWith({
    bool? loading,
    String? error,
    bool clearError = false,
    List<WatchlistItem>? items,
  }) {
    return WatchlistState(
      loading: loading ?? this.loading,
      error: clearError ? null : error ?? this.error,
      items: items ?? this.items,
    );
  }

  bool contains(String symbol) => items.any((item) => item.symbol == symbol);
}

class WatchlistNotifier extends StateNotifier<WatchlistState> {
  WatchlistNotifier() : super(const WatchlistState());

  Future<void> load() async {
    state = state.copyWith(loading: true, clearError: true);
    try {
      final items = await WatchlistService.getWatchlist();
      state = state.copyWith(loading: false, items: items);
    } catch (e) {
      state = state.copyWith(loading: false, error: e.toString());
    }
  }

  Future<bool> add(String symbol, {String name = '', String market = '', String type = 'stock', String note = ''}) async {
    if (symbol.isEmpty) return false;
    state = state.copyWith(loading: true, clearError: true);
    try {
      final item = await WatchlistService.add(symbol, name: name, market: market, type: type, note: note);
      if (item == null) {
        state = state.copyWith(loading: false, error: '添加自选失败');
        return false;
      }
      final others = state.items.where((e) => e.symbol != item.symbol).toList();
      state = state.copyWith(loading: false, items: [item, ...others]);
      return true;
    } catch (e) {
      state = state.copyWith(loading: false, error: e.toString());
      return false;
    }
  }

  Future<bool> remove(String symbol) async {
    if (symbol.isEmpty) return false;
    state = state.copyWith(loading: true, clearError: true);
    try {
      final ok = await WatchlistService.remove(symbol);
      if (ok) {
        state = state.copyWith(loading: false, items: state.items.where((item) => item.symbol != symbol).toList());
        return true;
      }
      state = state.copyWith(loading: false, error: '移除自选失败');
      return false;
    } catch (e) {
      state = state.copyWith(loading: false, error: e.toString());
      return false;
    }
  }

  Future<bool> toggle(String symbol, {String name = '', String market = '', String type = 'stock'}) async {
    if (state.contains(symbol)) {
      return remove(symbol);
    }
    return add(symbol, name: name, market: market, type: type);
  }
}

final watchlistProvider = StateNotifierProvider<WatchlistNotifier, WatchlistState>((ref) {
  return WatchlistNotifier();
});
