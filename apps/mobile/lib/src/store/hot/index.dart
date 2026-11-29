import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:hotwave_app/src/models/news_item.dart';
import 'package:hotwave_app/src/services/news_service.dart';

/// 热点页状态：仅东财 7×24 资讯分页（sortEnd 游标）。
class HotPageState {
  final bool loading; // 首次加载
  final String? error;
  final List<NewsItem> news;
  final String? newsSortEnd;
  final bool newsHasMore;
  final bool newsLoadingMore;

  const HotPageState({
    this.loading = false,
    this.error,
    this.news = const [],
    this.newsSortEnd,
    this.newsHasMore = false,
    this.newsLoadingMore = false,
  });

  HotPageState copyWith({
    bool? loading,
    String? error,
    bool clearError = false,
    List<NewsItem>? news,
    String? newsSortEnd,
    bool? newsHasMore,
    bool? newsLoadingMore,
  }) {
    return HotPageState(
      loading: loading ?? this.loading,
      error: clearError ? null : error ?? this.error,
      news: news ?? this.news,
      // sortEnd 为 null 时保留旧值——此时 hasMore 必为 false（不再 loadMore），保留无害。
      newsSortEnd: newsSortEnd ?? this.newsSortEnd,
      newsHasMore: newsHasMore ?? this.newsHasMore,
      newsLoadingMore: newsLoadingMore ?? this.newsLoadingMore,
    );
  }
}

class HotPageNotifier extends StateNotifier<HotPageState> {
  HotPageNotifier() : super(const HotPageState());

  static const int _pageSize = 10;

  /// 下拉刷新：重置并拉第一页。
  Future<void> load() async {
    state = const HotPageState(loading: true);
    try {
      final newsPage = await NewsService.fetchEastmoneyNews(size: _pageSize);
      state = HotPageState(
        loading: false,
        news: newsPage.rows,
        newsSortEnd: newsPage.sortEnd,
        newsHasMore: newsPage.hasMore,
      );
    } catch (e) {
      state = HotPageState(loading: false, error: e.toString());
    }
  }

  /// 资讯上拉加载更多：用当前 sortEnd 游标拉下一页并追加。
  Future<void> loadMoreNews() async {
    if (!state.newsHasMore || state.newsLoadingMore) return;
    state = state.copyWith(newsLoadingMore: true, clearError: true);
    try {
      final page = await NewsService.fetchEastmoneyNews(
        size: _pageSize,
        sortEnd: state.newsSortEnd,
      );
      state = state.copyWith(
        newsLoadingMore: false,
        news: [...state.news, ...page.rows],
        newsSortEnd: page.sortEnd,
        newsHasMore: page.hasMore,
      );
    } catch (e) {
      state = state.copyWith(newsLoadingMore: false, error: e.toString());
    }
  }
}

final hotPageProvider =
    StateNotifierProvider<HotPageNotifier, HotPageState>((ref) {
  return HotPageNotifier();
});
