import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:tdesign_flutter/tdesign_flutter.dart';

import 'package:hotwave_app/src/models/execution_log.dart';
import 'package:hotwave_app/src/store/account/index.dart';
import 'package:hotwave_app/src/store/execution_log/index.dart';
import 'package:hotwave_app/src/store/global/index.dart';

/// 执行日志页：按时间线展示 AI / 交易执行记录。
class ExecutionLogsPage extends ConsumerStatefulWidget {
  const ExecutionLogsPage({super.key});

  @override
  ConsumerState<ExecutionLogsPage> createState() => _ExecutionLogsPageState();
}

class _ExecutionLogsPageState extends ConsumerState<ExecutionLogsPage> {
  final ScrollController _scrollController = ScrollController();

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      final mode = ref.read(accountProvider).mode;
      ref.read(executionLogProvider.notifier).load(mode: mode);
    });
    _scrollController.addListener(_onScroll);
  }

  @override
  void dispose() {
    _scrollController.dispose();
    super.dispose();
  }

  void _onScroll() {
    if (!_scrollController.hasClients) return;
    final max = _scrollController.position.maxScrollExtent;
    final current = _scrollController.position.pixels;
    if (current >= max - 80) {
      final mode = ref.read(accountProvider).mode;
      ref.read(executionLogProvider.notifier).loadMore(mode: mode);
    }
  }

  @override
  Widget build(BuildContext context) {
    final tc = ref.watch(themeColors);
    final accent = ref.watch(brandColor);
    final state = ref.watch(executionLogProvider);
    final account = ref.watch(accountProvider);
    final accountLabel = account.mode == 'live' ? '真实账户' : '模拟账户';

    return Scaffold(
      backgroundColor: tc.surface,
      appBar: AppBar(
        title: const Text('执行日志'),
        centerTitle: true,
        backgroundColor: tc.appBar,
        elevation: 0,
        leading: IconButton(
          icon: Icon(Icons.arrow_back, color: tc.textPrimary),
          onPressed: () => context.pop(),
        ),
      ),
      body: Column(
        children: [
          // 当前账户类型提示
          Container(
            color: tc.appBar,
            padding:
                const EdgeInsets.only(left: 16, right: 16, bottom: 12, top: 12),
            child: Row(
              children: [
                Icon(Icons.account_balance_wallet_outlined,
                    size: 16, color: tc.textSecondary),
                const SizedBox(width: 6),
                Text(
                  '当前账户：$accountLabel',
                  style: TextStyle(color: tc.textSecondary, fontSize: 13),
                ),
              ],
            ),
          ),
          Expanded(
            child: state.loading && state.logs.isEmpty
                ? Center(
                    child: CircularProgressIndicator(color: accent),
                  )
                : state.logs.isEmpty
                    ? _empty(tc)
                    : RefreshIndicator(
                        onRefresh: () {
                          final mode = ref.read(accountProvider).mode;
                          return ref
                              .read(executionLogProvider.notifier)
                              .load(mode: mode);
                        },
                        child: ListView(
                          controller: _scrollController,
                          padding: const EdgeInsets.all(16),
                          children: [
                            _buildSteps(tc, state.logs),
                            if (state.loadingMore)
                              Padding(
                                padding:
                                    const EdgeInsets.symmetric(vertical: 16),
                                child: Center(
                                  child: SizedBox(
                                    width: 20,
                                    height: 20,
                                    child: CircularProgressIndicator(
                                      strokeWidth: 2,
                                      color: accent,
                                    ),
                                  ),
                                ),
                              )
                            else if (!state.hasMore && state.logs.isNotEmpty)
                              Padding(
                                padding:
                                    const EdgeInsets.symmetric(vertical: 24),
                                child: Center(
                                  child: Text(
                                    '没有更多了',
                                    style: TextStyle(
                                      color: tc.textTertiary,
                                      fontSize: 13,
                                    ),
                                  ),
                                ),
                              ),
                          ],
                        ),
                      ),
          ),
        ],
      ),
    );
  }

  Widget _buildSteps(ThemeColors tc, List<ExecutionLog> logs) {
    return TDSteps(
      steps: logs
          .map((log) => TDStepsItemData(
                // title 受 TDTheme 控制暗主题下显黑，置空；时间在 customContent 内用 tc 色显示
                title: '',
                content: log.title,
                customContent: _logItem(tc, log),
              ))
          .toList(),
      activeIndex: logs.length - 1,
      direction: TDStepsDirection.vertical,
      status: TDStepsStatus.success,
      readOnly: true,
    );
  }

  Widget _logItem(ThemeColors tc, ExecutionLog log) {
    final statusColor = _statusColor(tc, log.status);
    final statusText = _statusText(log.status);
    return Container(
      margin: const EdgeInsets.only(bottom: 4),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          // 时间：用 tc 主题色，避免 TDSteps title 受 TDTheme 控制导致暗主题黑字
          Text(
            _formatTime(log.createdAt),
            style: TextStyle(
              color: tc.textTertiary,
              fontSize: 12,
            ),
          ),
          const SizedBox(height: 4),
          Row(
            children: [
              Expanded(
                child: Text(
                  log.title,
                  style: TextStyle(
                    color: tc.textPrimary,
                    fontSize: 15,
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                decoration: BoxDecoration(
                  color: statusColor.withOpacity(0.12),
                  borderRadius: BorderRadius.circular(4),
                ),
                child: Text(
                  statusText,
                  style: TextStyle(
                    color: statusColor,
                    fontSize: 11,
                    fontWeight: FontWeight.w500,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 4),
          Text(
            log.description,
            style: TextStyle(
              color: tc.textSecondary,
              fontSize: 13,
              height: 1.4,
            ),
          ),
        ],
      ),
    );
  }

  Widget _empty(ThemeColors tc) {
    return ListView(
      children: [
        const SizedBox(height: 160),
        Center(
          child: Column(
            children: [
              Icon(Icons.format_list_bulleted,
                  size: 48, color: tc.textTertiary),
              const SizedBox(height: 12),
              Text(
                '暂无执行记录',
                style: TextStyle(color: tc.textTertiary, fontSize: 14),
              ),
            ],
          ),
        ),
      ],
    );
  }

  String _formatTime(DateTime dt) {
    final m = dt.month.toString().padLeft(2, '0');
    final d = dt.day.toString().padLeft(2, '0');
    final h = dt.hour.toString().padLeft(2, '0');
    final min = dt.minute.toString().padLeft(2, '0');
    return '$m-$d $h:$min';
  }

  Color _statusColor(ThemeColors tc, ExecutionLogStatus status) {
    switch (status) {
      case ExecutionLogStatus.success:
        return tc.success;
      case ExecutionLogStatus.failure:
        return tc.error;
      case ExecutionLogStatus.pending:
        return tc.warning;
      case ExecutionLogStatus.skipped:
        return tc.textTertiary;
    }
  }

  String _statusText(ExecutionLogStatus status) {
    switch (status) {
      case ExecutionLogStatus.success:
        return '成功';
      case ExecutionLogStatus.failure:
        return '失败';
      case ExecutionLogStatus.pending:
        return '等待';
      case ExecutionLogStatus.skipped:
        return '跳过';
    }
  }
}
