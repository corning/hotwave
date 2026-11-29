import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:tdesign_flutter/tdesign_flutter.dart';
import 'package:hotwave_app/src/services/stock_service.dart';
import 'package:hotwave_app/src/store/global/index.dart';

/// 显示为 000001.SZ 格式：优先用 tsCode，否则从 sh/sz/bj 前缀符号转换。
String _displayCode(StockSearchResult s) {
  if (s.tsCode.isNotEmpty) return s.tsCode;
  final sym = s.symbol;
  if (sym.length >= 8) {
    final prefix = sym.substring(0, 2).toLowerCase();
    final code = sym.substring(2);
    final market = switch (prefix) {
      'sh' => 'SH',
      'sz' => 'SZ',
      'bj' => 'BJ',
      _ => prefix.toUpperCase(),
    };
    return '$code.$market';
  }
  return sym;
}

/// 驾驶舱「实时热门」模块。
/// TDesign Tab 分东财热门 / 同花顺热门 / 排名快速上升；
/// 卡片内仅预览前 5 名，点击「查看前100」进入完整榜单页。
class DashboardHotStocksCard extends ConsumerStatefulWidget {
  const DashboardHotStocksCard({super.key});

  @override
  ConsumerState<DashboardHotStocksCard> createState() =>
      _DashboardHotStocksCardState();
}

class _DashboardHotStocksCardState extends ConsumerState<DashboardHotStocksCard>
    with SingleTickerProviderStateMixin {
  late TabController _tabController;
  final Map<String, List<StockSearchResult>> _cache = {};
  final Map<String, bool> _loading = {};

  static const _tabs = <Map<String, String>>[
    {'label': '东财热门', 'source': 'eastmoney'},
    {'label': '同花顺热门', 'source': '10jqka'},
    {'label': '排名上升', 'source': 'rising'},
  ];

  @override
  void initState() {
    super.initState();
    _tabController = TabController(length: _tabs.length, vsync: this);
    _tabController.addListener(_onTabChanged);
    _loadSource(_tabs[0]['source']!);
  }

  @override
  void dispose() {
    _tabController.removeListener(_onTabChanged);
    _tabController.dispose();
    super.dispose();
  }

  void _onTabChanged() {
    if (!_tabController.indexIsChanging) {
      _loadSource(_tabs[_tabController.index]['source']!);
    }
  }

  Future<void> _loadSource(String source) async {
    if (_cache.containsKey(source)) return;
    setState(() => _loading[source] = true);
    try {
      final list = await StockService.getHotStocks(source: source);
      if (mounted) setState(() => _cache[source] = list);
    } catch (e) {
      // ignore
    } finally {
      if (mounted) setState(() => _loading[source] = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final tc = ref.watch(themeColors);
    final accent = ref.watch(brandColor);

    return Container(
      padding: const EdgeInsets.fromLTRB(16, 14, 16, 8),
      decoration: BoxDecoration(
        color: tc.card,
        borderRadius: BorderRadius.circular(16),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withOpacity(0.05),
            blurRadius: 12,
            offset: const Offset(0, 4),
          ),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Text(
                '实时热门',
                style: TextStyle(
                  fontSize: 15,
                  fontWeight: FontWeight.w700,
                  color: tc.textPrimary,
                ),
              ),
              const Spacer(),
              AnimatedBuilder(
                animation: _tabController,
                builder: (context, _) {
                  final source = _tabs[_tabController.index]['source']!;
                  return GestureDetector(
                    onTap: () => context.push('/hot-rank?source=$source'),
                    child: Row(
                      children: [
                        Text(
                          '查看前100',
                          style: TextStyle(
                            fontSize: 12,
                            color: accent,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                        Icon(TDIcons.chevron_right,
                            size: 16, color: accent),
                      ],
                    ),
                  );
                },
              ),
            ],
          ),
          const SizedBox(height: 12),
          TDTabBar(
            tabs: _tabs.map((t) => TDTab(text: t['label']!)).toList(),
            controller: _tabController,
            outlineType: TDTabBarOutlineType.capsule,
            showIndicator: false,
            dividerHeight: 0,
            height: 42,
            labelStyle: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600),
            unselectedLabelStyle: const TextStyle(fontSize: 13),
            labelColor: Colors.white,
            unselectedLabelColor: tc.textSecondary,
            selectedBgColor: accent,
            unSelectedBgColor: tc.agentItemBg,
            backgroundColor: Colors.transparent,
          ),
          const SizedBox(height: 6),
          AnimatedBuilder(
            animation: _tabController,
            builder: (context, _) {
              final source = _tabs[_tabController.index]['source']!;
              final list = _cache[source] ?? [];
              final loading = _loading[source] == true;
              return _Preview(
                loading: loading,
                list: list,
                accent: accent,
                tc: tc,
                onMore: () => context.push('/hot-rank?source=$source'),
              );
            },
          ),
        ],
      ),
    );
  }
}

class _Preview extends StatelessWidget {
  final bool loading;
  final List<StockSearchResult> list;
  final Color accent;
  final ThemeColors tc;
  final VoidCallback onMore;

  const _Preview({
    required this.loading,
    required this.list,
    required this.accent,
    required this.tc,
    required this.onMore,
  });

  @override
  Widget build(BuildContext context) {
    if (loading) {
      return const SizedBox(
        height: 150,
        child: Center(child: CircularProgressIndicator(strokeWidth: 2)),
      );
    }
    if (list.isEmpty) {
      return SizedBox(
        height: 150,
        child: Center(
          child: Text('暂无数据', style: TextStyle(color: tc.textSecondary)),
        ),
      );
    }
    final preview = list.take(5).toList();
    return Column(
      children: [
        ...preview.asMap().entries.map((e) {
          final i = e.key;
          final stock = e.value;
          final isLast = i == preview.length - 1;
          return InkWell(
            onTap: () => context.push(
              '/stock/detail?symbol=${Uri.encodeComponent(stock.symbol)}&name=${Uri.encodeComponent(stock.name)}',
            ),
            child: Container(
              padding: const EdgeInsets.symmetric(vertical: 10),
              decoration: isLast
                  ? null
                  : BoxDecoration(
                      border: Border(
                        bottom: BorderSide(color: tc.divider, width: 0.5),
                      ),
                    ),
              child: Row(
                children: [
                  _Rank(rank: i + 1, accent: accent, tc: tc),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          stock.name.isEmpty ? stock.symbol : stock.name,
                          style: TextStyle(
                            fontSize: 14,
                            fontWeight: FontWeight.w500,
                            color: tc.textPrimary,
                          ),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                        ),
                        const SizedBox(height: 2),
                        Text(
                          _displayCode(stock),
                          style: TextStyle(fontSize: 11, color: tc.textTertiary),
                        ),
                      ],
                    ),
                  ),
                  Icon(TDIcons.chevron_right, size: 16, color: tc.textTertiary),
                ],
              ),
            ),
          );
        }),
        GestureDetector(
          onTap: onMore,
          child: Container(
            margin: const EdgeInsets.only(top: 4),
            padding: const EdgeInsets.symmetric(vertical: 9),
            decoration: BoxDecoration(
              color: accent.withOpacity(0.06),
              borderRadius: BorderRadius.circular(8),
            ),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Text(
                  '查看完整前 100 名榜单',
                  style: TextStyle(
                    fontSize: 12,
                    color: accent,
                    fontWeight: FontWeight.w600,
                  ),
                ),
                const SizedBox(width: 2),
                Icon(TDIcons.chevron_right, size: 14, color: accent),
              ],
            ),
          ),
        ),
      ],
    );
  }
}

class _Rank extends StatelessWidget {
  final int rank;
  final Color accent;
  final ThemeColors tc;
  const _Rank({required this.rank, required this.accent, required this.tc});

  @override
  Widget build(BuildContext context) {
    final top3 = rank <= 3;
    return Container(
      width: 22,
      height: 22,
      alignment: Alignment.center,
      decoration: BoxDecoration(
        color: top3 ? accent : accent.withOpacity(0.08),
        borderRadius: BorderRadius.circular(6),
      ),
      child: Text(
        '$rank',
        style: TextStyle(
          fontSize: 12,
          fontWeight: FontWeight.w700,
          color: top3 ? Colors.white : accent,
        ),
      ),
    );
  }
}
