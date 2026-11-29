import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import 'package:hotwave_app/src/store/global/index.dart';
import 'package:hotwave_app/src/store/stock/index.dart';

class StockSearchPage extends ConsumerStatefulWidget {
  const StockSearchPage({super.key});

  @override
  ConsumerState<StockSearchPage> createState() => _StockSearchPageState();
}

class _StockSearchPageState extends ConsumerState<StockSearchPage> {
  final _controller = TextEditingController();

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final tc = ref.watch(themeColors);
    final state = ref.watch(stockProvider);
    return Scaffold(
      backgroundColor: tc.surface,
      appBar: AppBar(
        title: const Text('搜索股票'),
        backgroundColor: tc.appBar,
        elevation: 0,
      ),
      body: Column(
        children: [
          Padding(
            padding: const EdgeInsets.all(16),
            child: TextField(
              controller: _controller,
              autofocus: true,
              style: TextStyle(color: tc.textPrimary),
              decoration: InputDecoration(
                hintText: '输入股票名称/代码/拼音',
                hintStyle: TextStyle(color: tc.textHint),
                prefixIcon: Icon(Icons.search, color: tc.textSecondary),
                filled: true,
                fillColor: tc.card,
                border: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: BorderSide.none),
              ),
              onChanged: (value) => ref.read(stockProvider.notifier).search(value),
              onSubmitted: (value) => ref.read(stockProvider.notifier).search(value),
            ),
          ),
          if (state.searching) const LinearProgressIndicator(minHeight: 2),
          Expanded(
            child: ListView.separated(
              padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
              itemCount: state.searchResults.length,
              separatorBuilder: (_, __) => const SizedBox(height: 8),
              itemBuilder: (context, index) {
                final item = state.searchResults[index];
                return ListTile(
                  tileColor: tc.card,
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                  title: Text(item.name, style: TextStyle(color: tc.textPrimary, fontWeight: FontWeight.w600)),
                  subtitle: Text(item.tsCode.isNotEmpty ? item.tsCode : item.symbol, style: TextStyle(color: tc.textSecondary)),
                  trailing: Icon(Icons.chevron_right, color: tc.textTertiary),
                  onTap: () => context.push('/stock/detail?symbol=${Uri.encodeComponent(item.symbol)}&name=${Uri.encodeComponent(item.name)}'),
                );
              },
            ),
          ),
        ],
      ),
    );
  }
}
