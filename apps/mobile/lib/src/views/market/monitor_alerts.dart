import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:tdesign_flutter/tdesign_flutter.dart';
import 'package:hotwave_app/src/models/monitor_alert.dart';
import 'package:hotwave_app/src/services/monitor_service.dart';
import 'package:hotwave_app/src/store/global/index.dart';

class MonitorAlertsPage extends ConsumerStatefulWidget {
  const MonitorAlertsPage({super.key});

  @override
  ConsumerState<MonitorAlertsPage> createState() => _MonitorAlertsPageState();
}

class _MonitorAlertsPageState extends ConsumerState<MonitorAlertsPage> {
  int _tabIndex = 0;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      ref.read(monitorServiceProvider.notifier).connect();
    });
  }

  @override
  void dispose() {
    // 驾驶舱是常驻页面，监控页不再断开 SSE，
    // 避免返回驾驶舱后监控数据停止更新。
    super.dispose();
  }

  void _showAddStockSheet() {
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (ctx) => _StockSearchSheet(
        onSelect: (symbol) async {
          Navigator.pop(ctx);
          final ok = await ref.read(monitorServiceProvider.notifier).subscribe(symbol);
          if (ok && mounted) {
            TDToast.showText('已添加 $symbol 到监控', context: context);
          } else if (mounted) {
            TDToast.showText('添加 $symbol 失败', context: context);
          }
        },
      ),
    );
  }

  void _removeStock(MonitorItem item) async {
    final ok = await ref.read(monitorServiceProvider.notifier).unsubscribe(item.symbol);
    if (ok && mounted) {
      TDToast.showText('已移除 ${item.symbol}', context: context);
    } else if (mounted) {
      TDToast.showText('移除 ${item.symbol} 失败', context: context);
    }
  }

  @override
  Widget build(BuildContext context) {
    final monitor = ref.watch(monitorServiceProvider);
    final tc = ref.watch(themeColors);
    final accent = ref.watch(brandColor);

    final statusBarOk = monitor.connected && monitor.engineRunning;
    final statusBg = statusBarOk ? accent.withOpacity(0.1) : Colors.red.withOpacity(0.1);
    String statusText;
    if (statusBarOk) {
      statusText = '引擎运行中 · ${monitor.tradingSession} · ${monitor.alerts.length} 告警';
    } else if (monitor.connected) {
      statusText = monitor.errorMessage ?? '引擎离线';
    } else {
      statusText = monitor.errorMessage ?? '未连接';
    }
    final statusDotColor = statusBarOk ? Colors.green : Colors.red;

    return Scaffold(
      appBar: AppBar(
        title: const Text('市场监控'),
        centerTitle: true,
        backgroundColor: tc.appBar,
        elevation: 0,
        actions: [
          IconButton(
            icon: const Icon(Icons.refresh),
            onPressed: () {
              ref.read(monitorServiceProvider.notifier).connect();
            },
          ),
        ],
      ),
      body: Column(
        children: [
          // Status bar
          Container(
            margin: const EdgeInsets.fromLTRB(16, 12, 16, 4),
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
            decoration: BoxDecoration(
              color: statusBg,
              borderRadius: BorderRadius.circular(10),
            ),
            child: Row(
              children: [
                Container(
                  width: 8, height: 8,
                  decoration: BoxDecoration(color: statusDotColor, shape: BoxShape.circle),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    statusText,
                    style: TextStyle(fontSize: 13, fontWeight: FontWeight.w500,
                        color: statusBarOk ? accent : Colors.red),
                  ),
                ),
                // Show reconnect button when not connected
                if (!monitor.connected)
                  TextButton(
                    onPressed: () => ref.read(monitorServiceProvider.notifier).connect(),
                    child: const Text('重连', style: TextStyle(fontSize: 12)),
                  ),
              ],
            ),
          ),

          // Tab bar: alerts | monitored items
          Container(
            margin: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
            decoration: BoxDecoration(
              color: tc.card,
              borderRadius: BorderRadius.circular(10),
            ),
            child: Row(
              children: [
                Expanded(
                  child: GestureDetector(
                    onTap: () => setState(() => _tabIndex = 0),
                    child: Container(
                      padding: const EdgeInsets.symmetric(vertical: 10),
                      decoration: BoxDecoration(
                        color: _tabIndex == 0 ? accent.withOpacity(0.15) : Colors.transparent,
                        borderRadius: const BorderRadius.only(
                          topLeft: Radius.circular(10), bottomLeft: Radius.circular(10)),
                      ),
                      child: Text(
                        '告警 (${monitor.alerts.length})',
                        textAlign: TextAlign.center,
                        style: TextStyle(
                          fontSize: 14, fontWeight: FontWeight.w500,
                          color: _tabIndex == 0 ? accent : tc.textSecondary,
                        ),
                      ),
                    ),
                  ),
                ),
                Expanded(
                  child: GestureDetector(
                    onTap: () => setState(() => _tabIndex = 1),
                    child: Container(
                      padding: const EdgeInsets.symmetric(vertical: 10),
                      decoration: BoxDecoration(
                        color: _tabIndex == 1 ? accent.withOpacity(0.15) : Colors.transparent,
                        borderRadius: const BorderRadius.only(
                          topRight: Radius.circular(10), bottomRight: Radius.circular(10)),
                      ),
                      child: Text(
                        '监控标的 (${monitor.monitoredItems.length})',
                        textAlign: TextAlign.center,
                        style: TextStyle(
                          fontSize: 14, fontWeight: FontWeight.w500,
                          color: _tabIndex == 1 ? accent : tc.textSecondary,
                        ),
                      ),
                    ),
                  ),
                ),
              ],
            ),
          ),

          // Content area
          Expanded(child: _tabIndex == 0 ? _buildAlertsTab(monitor, tc) : _buildItemsTab(monitor, tc, accent)),
        ],
      ),
      floatingActionButton: FloatingActionButton(
        onPressed: _showAddStockSheet,
        child: const Icon(Icons.add),
      ),
    );
  }

  // ============== Alerts Tab ==============

  Widget _buildAlertsTab(MonitorState monitor, ThemeColors tc) {
    if (monitor.alerts.isEmpty) {
      return Center(
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Icon(Icons.monitor_heart_outlined, size: 64, color: tc.textTertiary),
            const SizedBox(height: 16),
            Text('等待告警推送...', style: TextStyle(fontSize: 16, color: tc.textSecondary)),
            if (monitor.errorMessage != null) ...[
              const SizedBox(height: 8),
              Text(monitor.errorMessage!, style: const TextStyle(fontSize: 13, color: Colors.red)),
            ],
          ],
        ),
      );
    }

    return ListView.builder(
      padding: const EdgeInsets.only(top: 4, bottom: 80),
      itemCount: monitor.alerts.length,
      itemBuilder: (context, index) => _buildAlertCard(monitor.alerts[index], tc),
    );
  }

  Widget _buildAlertCard(MonitorAlert alert, ThemeColors tc) {
    final levelColor = switch (alert.level) {
      'critical' => Colors.red,
      'warning' => Colors.orange,
      _ => Colors.blue,
    };

    return Container(
      margin: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: tc.card,
        borderRadius: BorderRadius.circular(12),
        border: Border(left: BorderSide(color: levelColor, width: 3)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Text(alert.symbolDisplay,
                style: TextStyle(fontSize: 16, fontWeight: FontWeight.w600, color: tc.textPrimary)),
              const SizedBox(width: 8),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                decoration: BoxDecoration(
                  color: levelColor.withOpacity(0.15), borderRadius: BorderRadius.circular(4)),
                child: Text(alert.level == 'critical' ? '严重' : alert.level == 'warning' ? '警告' : '提示',
                  style: TextStyle(fontSize: 11, fontWeight: FontWeight.w500, color: levelColor)),
              ),
              const Spacer(),
              Text(alert.timeStr, style: TextStyle(fontSize: 12, color: tc.textTertiary)),
            ],
          ),
          if (alert.message != null && alert.message!.isNotEmpty) ...[
            const SizedBox(height: 8),
            Text(alert.message!, style: TextStyle(fontSize: 14, color: tc.textSecondary)),
          ],
          if (alert.metrics.isNotEmpty) ...[
            const SizedBox(height: 8),
            Wrap(
              spacing: 8, runSpacing: 4,
              children: alert.metrics.entries.map((e) {
                return Container(
                  padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                  decoration: BoxDecoration(color: tc.bottomNav, borderRadius: BorderRadius.circular(4)),
                  child: Text('${e.key}: ${e.value is num ? e.value.toStringAsFixed(2) : e.value}',
                    style: TextStyle(fontSize: 12, color: tc.textSecondary)),
                );
              }).toList(),
            ),
          ],
        ],
      ),
    );
  }

  // ============== Monitored Items Tab (TDSwipeCell) ==============

  Widget _buildItemsTab(MonitorState monitor, ThemeColors tc, Color accent) {
    if (monitor.monitoredItems.isEmpty) {
      return Center(
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Icon(Icons.visibility_off_outlined, size: 64, color: tc.textTertiary),
            const SizedBox(height: 16),
            Text('暂无监控标的', style: TextStyle(fontSize: 16, color: tc.textSecondary)),
            const SizedBox(height: 8),
            Text('点击右下角 + 按钮添加', style: TextStyle(fontSize: 14, color: tc.textTertiary)),
          ],
        ),
      );
    }

    return ListView.builder(
      padding: const EdgeInsets.only(top: 4, bottom: 80),
      itemCount: monitor.monitoredItems.length,
      itemBuilder: (context, index) {
        final item = monitor.monitoredItems[index];

        final cellContent = Container(
          margin: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
          decoration: BoxDecoration(
            color: tc.card,
            borderRadius: BorderRadius.circular(12),
          ),
          child: Row(
            children: [
              Container(
                width: 40, height: 40,
                decoration: BoxDecoration(
                  color: accent.withOpacity(0.1),
                  borderRadius: BorderRadius.circular(8),
                ),
                child: Center(
                  child: Text(
                    item.type == 'stock' ? '股' : item.type == 'index' ? '指' : '资',
                    style: TextStyle(color: accent, fontWeight: FontWeight.w600, fontSize: 14),
                  ),
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      item.name ?? item.symbol,
                      style: TextStyle(fontSize: 16, fontWeight: FontWeight.w600, color: tc.textPrimary),
                    ),
                    Text(
                      item.name != null ? item.symbol : (item.type == 'stock' ? '股票' : item.type),
                      style: TextStyle(fontSize: 12, color: tc.textTertiary),
                    ),
                  ],
                ),
              ),
            ],
          ),
        );

        // 指数类型不可删除
        if (item.type == 'index') return cellContent;

        // 普通标的可滑动删除
        return TDSwipeCell(
          right: TDSwipeCellPanel(
            extentRatio: 80 / MediaQuery.of(context).size.width,
            children: [
              TDSwipeCellAction(
                backgroundColor: Colors.red,
                label: '删除',
                onPressed: (ctx) => _removeStock(item),
              ),
            ],
          ),
          cell: cellContent,
        );
      },
    );
  }
}

// ============== Stock Search Bottom Sheet ==============

class _StockSearchSheet extends ConsumerStatefulWidget {
  final void Function(String symbol) onSelect;
  const _StockSearchSheet({required this.onSelect});

  @override
  ConsumerState<_StockSearchSheet> createState() => _StockSearchSheetState();
}

class _StockSearchSheetState extends ConsumerState<_StockSearchSheet> {
  final _controller = TextEditingController();
  List<StockSearchResult> _results = [];
  Timer? _debounce;
  bool _searching = false;

  @override
  void dispose() {
    _controller.dispose();
    _debounce?.cancel();
    super.dispose();
  }

  void _onSearchChanged(String value) {
    _debounce?.cancel();
    if (value.trim().isEmpty) {
      setState(() {
        _results = [];
        _searching = false;
      });
      return;
    }
    _debounce = Timer(const Duration(milliseconds: 300), () async {
      setState(() => _searching = true);
      final results = await ref.read(monitorServiceProvider.notifier).searchStocks(value);
      if (mounted) {
        setState(() {
          _results = results;
          _searching = false;
        });
      }
    });
  }

  @override
  Widget build(BuildContext context) {
    final tc = ref.watch(themeColors);
    final bottomInset = MediaQuery.of(context).viewInsets.bottom;

    return Container(
      height: MediaQuery.of(context).size.height * 0.65,
      decoration: BoxDecoration(
        color: tc.surface,
        borderRadius: const BorderRadius.vertical(top: Radius.circular(16)),
      ),
      padding: EdgeInsets.only(bottom: bottomInset),
      child: Column(
        children: [
          // Handle bar
          Container(
            margin: const EdgeInsets.symmetric(vertical: 10),
            width: 36, height: 4,
            decoration: BoxDecoration(
              color: tc.textTertiary.withOpacity(0.3),
              borderRadius: BorderRadius.circular(2),
            ),
          ),
          // Title
          Padding(
            padding: const EdgeInsets.fromLTRB(20, 4, 20, 12),
            child: Row(
              children: [
                Text('添加监控标的', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w600, color: tc.textPrimary)),
                const Spacer(),
                GestureDetector(
                  onTap: () => Navigator.pop(context),
                  child: Icon(TDIcons.close, color: tc.textSecondary),
                ),
              ],
            ),
          ),
          // Search input (TDInput)
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16),
            child: TDInput(
              controller: _controller,
              hintText: '输入股票代码或名称',
              leftLabel: '',
              needClear: true,
              textStyle: TextStyle(color: tc.textPrimary),
              hintTextStyle: TextStyle(color: tc.textTertiary),
              backgroundColor: tc.card,
              onChanged: _onSearchChanged,
            ),
          ),
          const SizedBox(height: 12),
          // Results
          Expanded(
            child: _searching
                ? const Center(child: TDLoading(size: TDLoadingSize.large, icon: TDLoadingIcon.circle))
                : _results.isEmpty
                    ? Center(
                        child: Text(
                          _controller.text.trim().isEmpty ? '输入关键字搜索股票' : '未找到匹配的股票',
                          style: TextStyle(fontSize: 14, color: tc.textTertiary),
                        ),
                      )
                    : ListView.separated(
                        padding: const EdgeInsets.symmetric(horizontal: 16),
                        itemCount: _results.length,
                        separatorBuilder: (_, __) => Divider(height: 1, color: tc.divider),
                        itemBuilder: (context, index) {
                          final stock = _results[index];
                          return InkWell(
                            onTap: () => widget.onSelect(stock.symbol),
                            child: Padding(
                              padding: const EdgeInsets.symmetric(vertical: 12),
                              child: Row(
                                children: [
                                  Container(
                                    width: 44, height: 44,
                                    decoration: BoxDecoration(
                                      color: Colors.blue.withOpacity(0.1),
                                      borderRadius: BorderRadius.circular(8),
                                    ),
                                    child: Center(
                                      child: Text(stock.symbol.substring(stock.symbol.length - 4),
                                        style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: Colors.blue)),
                                    ),
                                  ),
                                  const SizedBox(width: 12),
                                  Expanded(
                                    child: Column(
                                      crossAxisAlignment: CrossAxisAlignment.start,
                                      children: [
                                        Text(stock.name, style: TextStyle(fontSize: 15, fontWeight: FontWeight.w500, color: tc.textPrimary)),
                                        const SizedBox(height: 2),
                                        Text(stock.symbol, style: TextStyle(fontSize: 12, color: tc.textTertiary)),
                                      ],
                                    ),
                                  ),
                                  Icon(TDIcons.chevron_right, size: 18, color: tc.textTertiary),
                                ],
                              ),
                            ),
                          );
                        },
                      ),
          ),
        ],
      ),
    );
  }
}
