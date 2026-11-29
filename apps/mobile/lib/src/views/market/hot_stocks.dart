import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import 'package:hotwave_app/src/models/watchlist.dart';
import 'package:hotwave_app/src/store/global/index.dart';
import 'package:hotwave_app/src/store/watchlist/index.dart';

class HotStocksPage extends ConsumerStatefulWidget {
  const HotStocksPage({super.key});

  @override
  ConsumerState<HotStocksPage> createState() => _HotStocksPageState();
}

class _HotStocksPageState extends ConsumerState<HotStocksPage> {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      ref.read(watchlistProvider.notifier).load();
    });
  }

  @override
  Widget build(BuildContext context) {
    final tc = ref.watch(themeColors);
    final watchlist = ref.watch(watchlistProvider);
    return Scaffold(
      backgroundColor: tc.surface,
      // 搜索框固定顶部不随列表滚动；下方自选列表可独立滚动/下拉刷新。
      body: SafeArea(
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 16, 16, 8),
              child: _SearchEntry(onTap: () => context.push('/stock/search')),
            ),
            Expanded(
              child: RefreshIndicator(
                onRefresh: () => ref.read(watchlistProvider.notifier).load(),
                child: ListView(
                  padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
                  children: [
                    _SectionTitle(title: '我的自选', action: watchlist.loading ? '同步中' : '${watchlist.items.length}只'),
                    const SizedBox(height: 8),
                    if (watchlist.items.isEmpty)
                      _EmptyWatchlist(onTap: () => context.push('/stock/search'))
                    else
                      ...watchlist.items.map((item) => Padding(
                            padding: const EdgeInsets.only(bottom: 8),
                            child: _WatchlistTile(item: item),
                          )),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _SearchEntry extends ConsumerWidget {
  final VoidCallback onTap;
  const _SearchEntry({required this.onTap});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final tc = ref.watch(themeColors);
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(14),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
        decoration: BoxDecoration(color: tc.card, borderRadius: BorderRadius.circular(14)),
        child: Row(
          children: [
            Icon(Icons.search, color: tc.textSecondary),
            const SizedBox(width: 10),
            Text('搜索股票名称/代码', style: TextStyle(color: tc.textHint)),
          ],
        ),
      ),
    );
  }
}

class _SectionTitle extends ConsumerWidget {
  final String title;
  final String action;
  const _SectionTitle({required this.title, this.action = ''});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final tc = ref.watch(themeColors);
    return Row(
      children: [
        Text(title, style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold, color: tc.textPrimary)),
        const Spacer(),
        if (action.isNotEmpty) Text(action, style: TextStyle(color: tc.textTertiary, fontSize: 12)),
      ],
    );
  }
}

class _EmptyWatchlist extends ConsumerWidget {
  final VoidCallback onTap;
  const _EmptyWatchlist({required this.onTap});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final tc = ref.watch(themeColors);
    return Container(
      padding: const EdgeInsets.all(18),
      decoration: BoxDecoration(color: tc.card, borderRadius: BorderRadius.circular(14)),
      child: Column(
        children: [
          Icon(Icons.star_border, color: tc.textTertiary, size: 32),
          const SizedBox(height: 8),
          Text('还没有自选股票', style: TextStyle(color: tc.textSecondary)),
          const SizedBox(height: 10),
          OutlinedButton(onPressed: onTap, child: const Text('去添加')),
        ],
      ),
    );
  }
}

class _WatchlistTile extends ConsumerWidget {
  final WatchlistItem item;
  const _WatchlistTile({required this.item});

  /// 格式化为「代码.市场」展示，如 sz000001 → 000001.SZ；market 为空则退回纯代码。
  static String _formatCodeMarket(String symbol, String market) {
    final code = symbol.replaceAll(RegExp(r'^(sh|sz|bj)', caseSensitive: false), '');
    final m = market.toUpperCase();
    if (m.isEmpty) return code.toUpperCase();
    return '$code.$m';
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    return _StockTile(
      name: item.name.isEmpty ? item.symbol : item.name,
      symbol: item.symbol,
      subtitle: _formatCodeMarket(item.symbol, item.market),
      onTap: () => context.push('/stock/detail?symbol=${Uri.encodeComponent(item.symbol)}&name=${Uri.encodeComponent(item.name)}'),
      trailing: IconButton(
        icon: const Icon(Icons.star, color: Color(0xFFF5BA18)),
        onPressed: () => ref.read(watchlistProvider.notifier).remove(item.symbol),
      ),
    );
  }
}

class _StockTile extends ConsumerWidget {
  final String name;
  final String symbol;
  final String subtitle;
  final VoidCallback onTap;
  final Widget? trailing;

  const _StockTile({required this.name, required this.symbol, required this.subtitle, required this.onTap, this.trailing});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final tc = ref.watch(themeColors);
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(12),
      child: Container(
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(color: tc.card, borderRadius: BorderRadius.circular(12)),
        child: Row(
          children: [
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(name.isEmpty ? symbol : name, style: TextStyle(color: tc.textPrimary, fontSize: 16, fontWeight: FontWeight.w600)),
                const SizedBox(height: 4),
                Text(subtitle.isEmpty ? symbol : subtitle, style: TextStyle(color: tc.textSecondary, fontSize: 12)),
              ]),
            ),
            trailing ?? Icon(Icons.chevron_right, color: tc.textTertiary),
          ],
        ),
      ),
    );
  }
}
