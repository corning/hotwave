import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:tdesign_flutter/tdesign_flutter.dart';
import 'package:hotwave_app/src/services/stock_service.dart';
import 'package:hotwave_app/src/store/global/index.dart';

/// 热门榜单完整列表页（前 100）。
/// source: eastmoney | 10jqka | rising
class HotRankPage extends ConsumerStatefulWidget {
  final String source;
  const HotRankPage({super.key, required this.source});

  @override
  ConsumerState<HotRankPage> createState() => _HotRankPageState();
}

/// 显示为 000001.SZ 格式：优先 tsCode，否则从 sh/sz/bj 前缀转换。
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

class _HotRankPageState extends ConsumerState<HotRankPage> {
  bool _loading = true;
  List<StockSearchResult> _list = [];
  String? _error;

  static const _titles = {
    'eastmoney': '东财热门 · 前100',
    '10jqka': '同花顺热门 · 前100',
    'rising': '排名快速上升 · 前100',
  };

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final list = await StockService.getHotStocks(source: widget.source);
      if (mounted) setState(() => _list = list);
    } catch (e) {
      if (mounted) setState(() => _error = '$e');
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final tc = ref.watch(themeColors);
    final accent = ref.watch(brandColor);

    return Scaffold(
      backgroundColor: tc.surface,
      appBar: AppBar(
        title: Text(_titles[widget.source] ?? '热门榜单'),
        centerTitle: true,
        backgroundColor: tc.appBar,
        elevation: 0,
        foregroundColor: tc.textPrimary,
      ),
      body: RefreshIndicator(
        color: accent,
        onRefresh: _load,
        child: _loading
            ? const Center(child: CircularProgressIndicator(strokeWidth: 2))
            : _error != null
                ? _Empty(text: '加载失败：$_error', onRetry: _load, tc: tc)
                : _list.isEmpty
                    ? _Empty(text: '暂无数据', onRetry: _load, tc: tc)
                    : ListView.separated(
                        padding: const EdgeInsets.symmetric(vertical: 8),
                        itemCount: _list.length,
                        separatorBuilder: (_, __) =>
                            Divider(height: 1, color: tc.divider, indent: 60),
                        itemBuilder: (context, index) {
                          final stock = _list[index];
                          return InkWell(
                            onTap: () => context.push(
                              '/stock/detail?symbol=${Uri.encodeComponent(stock.symbol)}&name=${Uri.encodeComponent(stock.name)}',
                            ),
                            child: Padding(
                              padding: const EdgeInsets.symmetric(
                                  horizontal: 16, vertical: 12),
                              child: Row(
                                children: [
                                  _RankBadge(rank: index + 1, accent: accent, tc: tc),
                                  const SizedBox(width: 12),
                                  Expanded(
                                    child: Column(
                                      crossAxisAlignment: CrossAxisAlignment.start,
                                      children: [
                                        Text(
                                          stock.name.isEmpty ? stock.symbol : stock.name,
                                          style: TextStyle(
                                            fontSize: 15,
                                            fontWeight: FontWeight.w600,
                                            color: tc.textPrimary,
                                          ),
                                        ),
                                        const SizedBox(height: 2),
                                        Text(
                                          _displayCode(stock),
                                          style: TextStyle(
                                            fontSize: 12,
                                            color: tc.textTertiary,
                                          ),
                                        ),
                                      ],
                                    ),
                                  ),
                                  Icon(TDIcons.chevron_right,
                                      size: 18, color: tc.textTertiary),
                                ],
                              ),
                            ),
                          );
                        },
                      ),
      ),
    );
  }
}

class _RankBadge extends StatelessWidget {
  final int rank;
  final Color accent;
  final ThemeColors tc;
  const _RankBadge({required this.rank, required this.accent, required this.tc});

  @override
  Widget build(BuildContext context) {
    final top3 = rank <= 3;
    return Container(
      width: 26,
      height: 26,
      alignment: Alignment.center,
      decoration: BoxDecoration(
        color: top3 ? accent : accent.withOpacity(0.08),
        borderRadius: BorderRadius.circular(8),
      ),
      child: Text(
        '$rank',
        style: TextStyle(
          fontSize: 13,
          fontWeight: FontWeight.w700,
          color: top3 ? Colors.white : accent,
        ),
      ),
    );
  }
}

class _Empty extends StatelessWidget {
  final String text;
  final VoidCallback onRetry;
  final ThemeColors tc;
  const _Empty({required this.text, required this.onRetry, required this.tc});

  @override
  Widget build(BuildContext context) {
    return ListView(
      children: [
        const SizedBox(height: 120),
        Center(
          child: Column(
            children: [
              Icon(Icons.trending_up_outlined, size: 56, color: tc.textTertiary),
              const SizedBox(height: 12),
              Text(text, style: TextStyle(fontSize: 14, color: tc.textSecondary)),
              const SizedBox(height: 16),
              TextButton(onPressed: onRetry, child: const Text('重试')),
            ],
          ),
        ),
      ],
    );
  }
}
