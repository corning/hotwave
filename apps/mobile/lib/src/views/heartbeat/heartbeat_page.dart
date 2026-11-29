import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:hotwave_app/src/models/message.dart';
import 'package:hotwave_app/src/services/heartbeat_service.dart';
import 'package:hotwave_app/src/store/global/index.dart';
import 'package:hotwave_app/src/store/heartbeat/index.dart';
import 'package:hotwave_app/src/views/home/widgets/message_bubble.dart';
import 'package:tdesign_flutter/tdesign_flutter.dart';

/// LLM 决策记录中心：展示 heartbeat / alert / schedule 三类决策结论，
/// 按日期查看（右上角日历），不分页全量展示当天记录。
/// 每条卡片附 source 徽章 / symbol / token 用量 / 触发原因（含并发等待记录）。
class HeartbeatPage extends ConsumerStatefulWidget {
  const HeartbeatPage({super.key});

  @override
  ConsumerState<HeartbeatPage> createState() => _HeartbeatPageState();
}

class _HeartbeatPageState extends ConsumerState<HeartbeatPage> {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      ref.read(heartbeatProvider.notifier).load();
      // 进入简报中心即视为已读，清零红点并通知服务端
      ref.read(heartbeatProvider.notifier).clearUnread();
      HeartbeatService.markRead();
    });
  }

  String _fmtTime(DateTime dt) {
    String two(int n) => n.toString().padLeft(2, '0');
    final local = dt.toLocal();
    final now = DateTime.now();
    final isToday = local.year == now.year &&
        local.month == now.month &&
        local.day == now.day;
    if (isToday) return '今天 ${two(local.hour)}:${two(local.minute)}';
    return '${local.month}-${local.day} ${two(local.hour)}:${two(local.minute)}';
  }

  String _fmtTokens(int total) {
    if (total >= 1000000) {
      return '${(total / 1000000).toStringAsFixed(1)}M tokens';
    }
    if (total >= 1000) return '${(total / 1000).toStringAsFixed(1)}k tokens';
    return '$total tokens';
  }

  String _dateLabel(String date) {
    if (date.isEmpty) return '';
    final now = DateTime.now();
    final today =
        '${now.year}-${now.month.toString().padLeft(2, '0')}-${now.day.toString().padLeft(2, '0')}';
    if (date == today) return '今天 · $date';
    return date;
  }

  void _openCalendar() {
    final hbState = ref.read(heartbeatProvider);
    final initial = hbState.selectedDate.isNotEmpty
        ? DateTime.parse(hbState.selectedDate)
        : DateTime.now();
    final now = DateTime.now();
    final accent = ref.read(brandColor);
    final tc = ref.read(themeColors);
    // TDCalendar 默认背景取 TDTheme.of(context).whiteColor1，暗主题下解析为白色。
    // 显式传 TDCalendarStyle，全部用项目 tc 主题色，绕开 TDTheme 解析。
    final calStyle = TDCalendarStyle(
      decoration: BoxDecoration(
        color: tc.card,
        borderRadius: const BorderRadius.vertical(top: Radius.circular(12)),
      ),
      titleStyle: TextStyle(
          fontSize: 16, fontWeight: FontWeight.w600, color: tc.textPrimary),
      titleCloseColor: tc.textSecondary,
      weekdayStyle: TextStyle(fontSize: 13, color: tc.textTertiary),
      monthTitleStyle: TextStyle(fontSize: 13, color: tc.textSecondary),
      cellStyle: TextStyle(fontSize: 15, color: tc.textPrimary),
      centreColor: accent.withOpacity(0.12),
    );
    TDCalendarPopup(
      context,
      child: TDCalendar(
        title: '选择日期',
        value: [initial.millisecondsSinceEpoch],
        minDate: DateTime(2024, 1, 1).millisecondsSinceEpoch,
        maxDate: now.millisecondsSinceEpoch,
        type: CalendarType.single,
        style: calStyle,
      ),
      onClose: () {},
      onConfirm: (value) {
        if (value.isEmpty) return;
        final dt = DateTime.fromMillisecondsSinceEpoch(value[0]);
        final picked =
            '${dt.year}-${dt.month.toString().padLeft(2, '0')}-${dt.day.toString().padLeft(2, '0')}';
        ref.read(heartbeatProvider.notifier).selectDate(picked);
      },
    ).show();
  }

  @override
  Widget build(BuildContext context) {
    final state = ref.watch(heartbeatProvider);
    final tc = ref.watch(themeColors);
    final accent = ref.watch(brandColor);

    return Scaffold(
      backgroundColor: tc.surface,
      body: SafeArea(
        child: Column(
          children: [
            // 顶部导航
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
              decoration: BoxDecoration(
                color: tc.appBar,
                boxShadow: [
                  BoxShadow(
                    color: Colors.black.withOpacity(0.2),
                    blurRadius: 4,
                    offset: const Offset(0, 2),
                  ),
                ],
              ),
              child: Row(
                children: [
                  GestureDetector(
                    onTap: () => context.pop(),
                    child: Padding(
                      padding: const EdgeInsets.only(right: 8),
                      child: Icon(Icons.arrow_back,
                          color: tc.textSecondary, size: 24),
                    ),
                  ),
                  Expanded(
                    child: Text(
                      '定时简报',
                      style: TextStyle(
                        fontSize: 16,
                        fontWeight: FontWeight.w600,
                        color: tc.textPrimary,
                      ),
                    ),
                  ),
                  GestureDetector(
                    onTap: _openCalendar,
                    child: Padding(
                      padding: const EdgeInsets.only(left: 8),
                      child: Icon(Icons.calendar_today_outlined,
                          color: tc.textSecondary, size: 22),
                    ),
                  ),
                ],
              ),
            ),
            // 日期标签 + 当日总消耗 tokens（对当日所有简报任务的 totalTokens 求和），底部横线分隔
            Container(
              width: double.infinity,
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
              decoration: BoxDecoration(
                border: Border(
                  bottom: BorderSide(
                    color: tc.textTertiary.withOpacity(0.25),
                    width: 0.5,
                  ),
                ),
              ),
              child: Row(
                children: [
                  Expanded(
                    child: Text(
                      _dateLabel(state.selectedDate),
                      style: TextStyle(fontSize: 13, color: tc.textSecondary),
                    ),
                  ),
                  Text(
                    '总共 ${_fmtTokens(state.reports.fold<int>(0, (s, r) => s + (r.totalTokens > 0 ? r.totalTokens : 0)))}',
                    style: TextStyle(fontSize: 13, color: tc.textSecondary),
                  ),
                ],
              ),
            ),
            // 决策列表
            Expanded(
              child: state.loading
                  ? const Center(child: CircularProgressIndicator())
                  : state.reports.isEmpty
                      ? Center(
                          child: Column(
                            mainAxisAlignment: MainAxisAlignment.center,
                            children: [
                              Container(
                                width: 80,
                                height: 80,
                                decoration: BoxDecoration(
                                  color: accent.withOpacity(0.15),
                                  borderRadius: BorderRadius.circular(40),
                                ),
                                child: Icon(Icons.assignment_outlined,
                                    color: accent, size: 36),
                              ),
                              const SizedBox(height: 16),
                              Text('当日无决策记录',
                                  style: TextStyle(
                                      fontSize: 16, color: tc.textSecondary)),
                              const SizedBox(height: 8),
                              Text('交易时段内 LLM 心跳/告警决策将自动记录于此',
                                  style: TextStyle(
                                      fontSize: 13, color: tc.textTertiary)),
                            ],
                          ),
                        )
                      : RefreshIndicator(
                          onRefresh: () =>
                              ref.read(heartbeatProvider.notifier).load(),
                          child: ListView.builder(
                            padding: const EdgeInsets.symmetric(vertical: 12),
                            itemCount: state.reports.length,
                            itemBuilder: (context, index) {
                              final r = state.reports[index];
                              final isAlert = r.source == 'alert';
                              final isSchedule = r.source == 'schedule';
                              final srcColor = isAlert
                                  ? Colors.red
                                  : (isSchedule ? Colors.purple : Colors.blue);
                              final srcLabel =
                                  isAlert ? '告警' : (isSchedule ? '定时' : '心跳');
                              return Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  // meta 行：时间 + source 徽章 + symbol + token
                                  Padding(
                                    padding: const EdgeInsets.symmetric(
                                        horizontal: 16, vertical: 4),
                                    child: Row(
                                      children: [
                                        Text(_fmtTime(r.createdAt),
                                            style: TextStyle(
                                                fontSize: 11,
                                                color: tc.textTertiary)),
                                        const SizedBox(width: 8),
                                        Container(
                                          padding: const EdgeInsets.symmetric(
                                              horizontal: 6, vertical: 2),
                                          decoration: BoxDecoration(
                                            color: srcColor.withOpacity(0.15),
                                            borderRadius:
                                                BorderRadius.circular(4),
                                          ),
                                          child: Text(srcLabel,
                                              style: TextStyle(
                                                  fontSize: 10,
                                                  color: srcColor,
                                                  fontWeight: FontWeight.w600)),
                                        ),
                                        if (r.symbol != null &&
                                            r.symbol!.isNotEmpty) ...[
                                          const SizedBox(width: 6),
                                          Text(r.symbol!,
                                              style: TextStyle(
                                                  fontSize: 11,
                                                  color: tc.textSecondary)),
                                        ],
                                        const Spacer(),
                                        if (r.totalTokens > 0)
                                          Text(_fmtTokens(r.totalTokens),
                                              style: TextStyle(
                                                  fontSize: 10,
                                                  color: tc.textTertiary)),
                                      ],
                                    ),
                                  ),
                                  // 触发原因（含并发等待记录）
                                  if (r.triggerReason != null &&
                                      r.triggerReason!.isNotEmpty)
                                    Padding(
                                      padding: const EdgeInsets.only(
                                          left: 16, right: 16, bottom: 4),
                                      child: Text(r.triggerReason!,
                                          style: TextStyle(
                                              fontSize: 10,
                                              color: tc.textTertiary,
                                              fontStyle: FontStyle.italic)),
                                    ),
                                  MessageBubble(
                                    key: ValueKey(r.id),
                                    message: Message(
                                      id: r.id.toString(),
                                      content: r.content,
                                      role: 'assistant',
                                      agentId: '_heartbeat_',
                                      timestamp: r.createdAt,
                                    ),
                                  ),
                                ],
                              );
                            },
                          ),
                        ),
            ),
          ],
        ),
      ),
    );
  }
}
