import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:hotwave_app/src/models/kline.dart';
import 'package:hotwave_app/src/models/stock.dart';
import 'package:hotwave_app/src/services/stock_service.dart';

class StockState {
  final bool loading;
  final bool searching;
  final String? error;
  final String currentSymbol;
  final KLinePeriod period;
  final StockBasic? detail;
  final StockQuote? quote;
  final List<KLinePoint> kline;
  final List<TimelinePoint> timeline;
  final List<TradeTick> trades;
  final StockF10? f10;
  final List<StockSearchResult> searchResults;
  final List<StockSearchResult> hotStocks;

  const StockState({
    this.loading = false,
    this.searching = false,
    this.error,
    this.currentSymbol = '',
    this.period = KLinePeriod.minute,
    this.detail,
    this.quote,
    this.kline = const [],
    this.timeline = const [],
    this.trades = const [],
    this.f10,
    this.searchResults = const [],
    this.hotStocks = const [],
  });

  StockState copyWith({
    bool? loading,
    bool? searching,
    String? error,
    bool clearError = false,
    String? currentSymbol,
    KLinePeriod? period,
    StockBasic? detail,
    StockQuote? quote,
    List<KLinePoint>? kline,
    List<TimelinePoint>? timeline,
    List<TradeTick>? trades,
    StockF10? f10,
    bool clearF10 = false,
    List<StockSearchResult>? searchResults,
    List<StockSearchResult>? hotStocks,
  }) {
    return StockState(
      loading: loading ?? this.loading,
      searching: searching ?? this.searching,
      error: clearError ? null : error ?? this.error,
      currentSymbol: currentSymbol ?? this.currentSymbol,
      period: period ?? this.period,
      detail: detail ?? this.detail,
      quote: quote ?? this.quote,
      kline: kline ?? this.kline,
      timeline: timeline ?? this.timeline,
      trades: trades ?? this.trades,
      f10: clearF10 ? null : f10 ?? this.f10,
      searchResults: searchResults ?? this.searchResults,
      hotStocks: hotStocks ?? this.hotStocks,
    );
  }
}

class StockNotifier extends StateNotifier<StockState> {
  StockNotifier() : super(const StockState());

  Future<void> loadStock(String symbol, {KLinePeriod period = KLinePeriod.minute}) async {
    if (symbol.isEmpty) return;
    state = state.copyWith(loading: true, currentSymbol: symbol, period: period, clearError: true, clearF10: true);
    try {
      final results = await Future.wait([
        StockService.getDetail(symbol),
        StockService.getQuote(symbol),
        StockService.getTrades(symbol),
        period == KLinePeriod.minute || period == KLinePeriod.fiveDay
            ? StockService.getTimeline(symbol, period)
            : StockService.getKline(symbol, period),
      ]);

      state = state.copyWith(
        loading: false,
        detail: results[0] as StockBasic?,
        quote: results[1] as StockQuote?,
        trades: results[2] as List<TradeTick>,
        timeline: period == KLinePeriod.minute || period == KLinePeriod.fiveDay ? results[3] as List<TimelinePoint> : const [],
        kline: period == KLinePeriod.minute || period == KLinePeriod.fiveDay ? const [] : results[3] as List<KLinePoint>,
      );
      // K 线模式懒加载 F10（分时模式不展示 F10）
      if (!(period == KLinePeriod.minute || period == KLinePeriod.fiveDay)) {
        _loadF10();
      }
    } catch (e) {
      state = state.copyWith(loading: false, error: e.toString());
    }
  }

  Future<void> _loadF10() async {
    if (state.currentSymbol.isEmpty) return;
    try {
      final f10 = await StockService.getF10(state.currentSymbol);
      if (f10 != null) state = state.copyWith(f10: f10);
    } catch (_) {
      // F10 加载失败静默（不阻断主流程）
    }
  }

  Future<void> refreshQuote() async {
    if (state.currentSymbol.isEmpty) return;
    try {
      final quote = await StockService.getQuote(state.currentSymbol);
      state = state.copyWith(quote: quote, detail: quote ?? state.detail, clearError: true);
    } catch (e) {
      state = state.copyWith(error: e.toString());
    }
  }

  /// 交易时段定时轮询：刷新盘口 + 成交明细 +（分时模式）分时。
  /// K线模式不轮询刷新 kline——K线图表在 source 变更时整体重建 controller，
  /// 每 2 秒重建会打断用户滑动；日K最后一根跳动价值低，由用户手动下拉刷新。
  /// 失败静默处理——轮询期间的网络抖动不应弹错误影响 UI。
  Future<void> pollRefresh() async {
    if (state.currentSymbol.isEmpty) return;
    final symbol = state.currentSymbol;
    final period = state.period;
    final isTimeline = period == KLinePeriod.minute || period == KLinePeriod.fiveDay;
    try {
      if (isTimeline) {
        final results = await Future.wait([
          StockService.getQuote(symbol),
          StockService.getTrades(symbol),
          StockService.getTimeline(symbol, period),
        ]);
        state = state.copyWith(
          quote: results[0] as StockQuote?,
          detail: (results[0] as StockQuote?) ?? state.detail,
          trades: results[1] as List<TradeTick>,
          timeline: results[2] as List<TimelinePoint>,
          clearError: true,
        );
      } else {
        // K 线模式不展示分时成交，仅刷新盘口（省请求）
        final quote = await StockService.getQuote(symbol);
        state = state.copyWith(
          quote: quote,
          detail: quote ?? state.detail,
          clearError: true,
        );
      }
    } catch (_) {
      // 静默失败
    }
  }

  Future<void> changePeriod(KLinePeriod period) async {
    if (state.currentSymbol.isEmpty) {
      state = state.copyWith(period: period);
      return;
    }
    state = state.copyWith(loading: true, period: period, clearError: true);
    try {
      if (period == KLinePeriod.minute || period == KLinePeriod.fiveDay) {
        final timeline = await StockService.getTimeline(state.currentSymbol, period);
        state = state.copyWith(loading: false, timeline: timeline, kline: const []);
      } else {
        final kline = await StockService.getKline(state.currentSymbol, period);
        state = state.copyWith(loading: false, kline: kline, timeline: const []);
        // K 线模式懒加载 F10（仅首次或换股后）
        if (state.f10 == null) _loadF10();
      }
    } catch (e) {
      state = state.copyWith(loading: false, error: e.toString());
    }
  }

  Future<void> search(String keyword) async {
    if (keyword.trim().isEmpty) {
      state = state.copyWith(searchResults: const []);
      return;
    }
    state = state.copyWith(searching: true, clearError: true);
    try {
      final results = await StockService.searchStocks(keyword.trim());
      state = state.copyWith(searching: false, searchResults: results);
    } catch (e) {
      state = state.copyWith(searching: false, error: e.toString());
    }
  }

  Future<void> loadHotStocks({String type = 'a'}) async {
    state = state.copyWith(loading: true, clearError: true);
    try {
      final hotStocks = await StockService.getHotStocks(type: type);
      state = state.copyWith(loading: false, hotStocks: hotStocks);
    } catch (e) {
      state = state.copyWith(loading: false, error: e.toString());
    }
  }
}

final stockProvider = StateNotifierProvider<StockNotifier, StockState>((ref) {
  return StockNotifier();
});
