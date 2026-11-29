import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:hotwave_app/src/models/news_item.dart';
import 'package:hotwave_app/src/store/global/index.dart';
import 'package:hotwave_app/src/store/hot/index.dart';

class StockNewsPage extends ConsumerStatefulWidget {
  const StockNewsPage({super.key});

  @override
  ConsumerState<StockNewsPage> createState() => _StockNewsPageState();
}

class _StockNewsPageState extends ConsumerState<StockNewsPage> {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      ref.read(hotPageProvider.notifier).load();
    });
  }

  @override
  Widget build(BuildContext context) {
    final tc = ref.watch(themeColors);
    return Scaffold(
      backgroundColor: tc.surface,
      body: const SafeArea(child: _NewsTab()),
    );
  }
}

/// 时事资讯 tab：点击卡片跳详情，上拉加载更多（sortEnd 游标分页）。
class _NewsTab extends ConsumerStatefulWidget {
  const _NewsTab();
  @override
  ConsumerState<_NewsTab> createState() => _NewsTabState();
}

class _NewsTabState extends ConsumerState<_NewsTab> {
  final ScrollController _controller = ScrollController();

  @override
  void initState() {
    super.initState();
    _controller.addListener(_onScroll);
  }

  void _onScroll() {
    if (!_controller.hasClients) return;
    final pos = _controller.position;
    if (pos.pixels >= pos.maxScrollExtent - 200) {
      ref.read(hotPageProvider.notifier).loadMoreNews();
    }
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final tc = ref.watch(themeColors);
    final hot = ref.watch(hotPageProvider);
    return RefreshIndicator(
      onRefresh: () => ref.read(hotPageProvider.notifier).load(),
      child: ListView(
        controller: _controller,
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 16),
        children: [
          if (hot.loading && hot.news.isEmpty)
            const _Loading()
          else if (hot.news.isEmpty)
            const _Empty(text: '暂无资讯')
          else ...[
            ...hot.news.map((n) => GestureDetector(
                  onTap: () => context.push('/news/detail', extra: n),
                  child: Padding(
                    padding: const EdgeInsets.only(bottom: 8),
                    child: _NewsCard(item: n, tc: tc),
                  ),
                )),
            _ListFooter(
              loadingMore: hot.newsLoadingMore,
              hasMore: hot.newsHasMore,
              tc: tc,
            ),
          ],
        ],
      ),
    );
  }
}


class _Loading extends StatelessWidget {
  const _Loading();
  @override
  Widget build(BuildContext context) {
    return const Padding(
      padding: EdgeInsets.symmetric(vertical: 40),
      child: Center(
        child: SizedBox(
          width: 22,
          height: 22,
          child: CircularProgressIndicator(strokeWidth: 2),
        ),
      ),
    );
  }
}

class _Empty extends StatelessWidget {
  final String text;
  const _Empty({required this.text});
  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 40),
      child: Center(
          child: Text(text, style: const TextStyle(fontSize: 13, color: Colors.grey))),
    );
  }
}

/// 列表底部：加载中 / 没有更多。
class _ListFooter extends StatelessWidget {
  final bool loadingMore;
  final bool hasMore;
  final ThemeColors tc;
  const _ListFooter(
      {required this.loadingMore, required this.hasMore, required this.tc});

  @override
  Widget build(BuildContext context) {
    if (loadingMore) {
      return const Padding(
        padding: EdgeInsets.symmetric(vertical: 16),
        child: Center(
          child: SizedBox(
            width: 18,
            height: 18,
            child: CircularProgressIndicator(strokeWidth: 2),
          ),
        ),
      );
    }
    if (!hasMore) {
      return Padding(
        padding: const EdgeInsets.symmetric(vertical: 16),
        child: Center(
          child: Text('没有更多了',
              style: TextStyle(fontSize: 12, color: tc.textTertiary)),
        ),
      );
    }
    return const SizedBox.shrink();
  }
}

/// 东财快讯卡片：标题 + 摘要 + 时间(北京时间截取) + 评论数。
class _NewsCard extends StatelessWidget {
  final NewsItem item;
  final ThemeColors tc;
  const _NewsCard({required this.item, required this.tc});

  @override
  Widget build(BuildContext context) {
    final timeStr =
        item.time.length >= 16 ? item.time.substring(5, 16) : item.time;
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: tc.card,
        borderRadius: BorderRadius.circular(12),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            item.title,
            maxLines: 2,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(
              fontSize: 15,
              fontWeight: FontWeight.w600,
              color: tc.textPrimary,
              height: 1.4,
            ),
          ),
          if (item.summary.isNotEmpty) ...[
            const SizedBox(height: 6),
            Text(
              item.summary,
              maxLines: 3,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(fontSize: 13, color: tc.textSecondary, height: 1.5),
            ),
          ],
          const SizedBox(height: 10),
          Row(
            children: [
              Icon(Icons.access_time, size: 13, color: tc.textTertiary),
              const SizedBox(width: 4),
              Text(timeStr, style: TextStyle(fontSize: 12, color: tc.textTertiary)),
              const Spacer(),
              Icon(Icons.chat_bubble_outline, size: 13, color: tc.textTertiary),
              const SizedBox(width: 4),
              Text('${item.commentCount}',
                  style: TextStyle(fontSize: 12, color: tc.textTertiary)),
            ],
          ),
        ],
      ),
    );
  }
}


