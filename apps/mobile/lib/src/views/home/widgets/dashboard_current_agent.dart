import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:hotwave_app/src/models/agent.dart';
import 'package:hotwave_app/src/services/agent_service.dart';
import 'package:hotwave_app/src/services/monitor_service.dart';
import 'package:hotwave_app/src/store/account/index.dart';
import 'package:hotwave_app/src/store/agent/index.dart';
import 'package:hotwave_app/src/store/chat/index.dart';
import 'package:hotwave_app/src/store/global/index.dart';

/// 驾驶舱顶部「当前 Agent」模块。
/// 展示：Agent 名称、交易模式、交易账号、运行状态（实时监控中/思考分析中/运行中/空闲）、进入对话按钮。
class DashboardCurrentAgentCard extends ConsumerStatefulWidget {
  const DashboardCurrentAgentCard({super.key});

  @override
  ConsumerState<DashboardCurrentAgentCard> createState() =>
      _DashboardCurrentAgentCardState();
}

class _DashboardCurrentAgentCardState extends ConsumerState<DashboardCurrentAgentCard>
    with SingleTickerProviderStateMixin {
  bool _connected = false;
  late final AnimationController _pulse;

  @override
  void initState() {
    super.initState();
    _pulse = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 1400),
    )..repeat();
    _checkStatus();
  }

  @override
  void dispose() {
    _pulse.dispose();
    super.dispose();
  }

  Future<void> _checkStatus() async {
    final ok = await AgentService.checkAgentStatus('hotwave');
    if (mounted) setState(() => _connected = ok);
  }

  @override
  Widget build(BuildContext context) {
    final accent = ref.watch(brandColor);
    final tc = ref.watch(themeColors);
    final account = ref.watch(accountProvider);
    final agents = ref.watch(agentList);
    final monitor = ref.watch(monitorServiceProvider);
    final thinking = ref.watch(isThinking);

    final agent = agents.firstWhere(
      (a) => a.id == 'hotwave',
      orElse: () => Agent(
        id: 'hotwave',
        name: 'Hotwave（热浪）',
        description: '专业量化交易 Agent',
        isDefault: true,
      ),
    );

    const tradingModeText = 'AI托管';
    final accountModeText = account.mode == 'live' ? '真实账户' : '模拟账户';

    // 运行状态优先级：思考分析中 > 实时监控中 > 运行中 > 空闲
    final String statusText;
    final bool active;
    if (thinking) {
      statusText = '思考分析中';
      active = true;
    } else if (monitor.connected && monitor.engineRunning) {
      statusText = '实时监控中';
      active = true;
    } else if (_connected || agent.connected) {
      statusText = '运行中';
      active = false;
    } else {
      statusText = '空闲';
      active = false;
    }

    // 与其它卡片一致的样式：纯色背景 + 圆角 + 轻阴影，无渐变。
    return Container(
      padding: const EdgeInsets.all(16),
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
            crossAxisAlignment: CrossAxisAlignment.center,
            children: [
              Container(
                width: 48,
                height: 48,
                decoration: BoxDecoration(
                  color: accent.withOpacity(0.12),
                  borderRadius: BorderRadius.circular(14),
                ),
                child: Center(
                  child: Text(
                    'H',
                    style: TextStyle(
                      color: accent,
                      fontWeight: FontWeight.bold,
                      fontSize: 20,
                    ),
                  ),
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      agent.name,
                      style: TextStyle(
                        fontSize: 16,
                        fontWeight: FontWeight.w700,
                        color: tc.textPrimary,
                      ),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                    ),
                    const SizedBox(height: 8),
                    Wrap(
                      spacing: 8,
                      runSpacing: 6,
                      children: [
                        _Chip(text: tradingModeText, accent: accent, tc: tc),
                        _Chip(text: accountModeText, accent: accent, tc: tc),
                      ],
                    ),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 14),
          // 运行状态条
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 9),
            decoration: BoxDecoration(
              color: (active ? tc.success : tc.textTertiary).withOpacity(0.10),
              borderRadius: BorderRadius.circular(10),
            ),
            child: Row(
              children: [
                _LiveDot(active: active, controller: _pulse, tc: tc),
                const SizedBox(width: 8),
                Text(
                  statusText,
                  style: TextStyle(
                    fontSize: 13,
                    fontWeight: FontWeight.w600,
                    color: active ? tc.success : tc.textSecondary,
                  ),
                ),
                const Spacer(),
                Text(
                  'Agent 状态',
                  style: TextStyle(
                    fontSize: 11,
                    color: tc.textTertiary,
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 12),
          SizedBox(
            width: double.infinity,
            height: 42,
            child: ElevatedButton.icon(
              onPressed: () => context.push('/chat', extra: agent),
              style: ElevatedButton.styleFrom(
                backgroundColor: accent,
                foregroundColor: Colors.white,
                elevation: 0,
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(12),
                ),
              ),
              icon: const Icon(Icons.chat_bubble_outline, size: 18),
              label: const Text(
                '进入对话',
                style: TextStyle(fontSize: 15, fontWeight: FontWeight.w600),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _Chip extends StatelessWidget {
  final String text;
  final Color accent;
  final ThemeColors tc;
  const _Chip({required this.text, required this.accent, required this.tc});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 3),
      decoration: BoxDecoration(
        color: accent.withOpacity(0.10),
        borderRadius: BorderRadius.circular(6),
      ),
      child: Text(
        text,
        style: TextStyle(
          fontSize: 11,
          fontWeight: FontWeight.w500,
          color: accent,
        ),
      ),
    );
  }
}

class _LiveDot extends StatelessWidget {
  final bool active;
  final AnimationController controller;
  final ThemeColors tc;
  const _LiveDot({required this.active, required this.controller, required this.tc});

  @override
  Widget build(BuildContext context) {
    if (!active) {
      return Container(
        width: 8,
        height: 8,
        decoration: BoxDecoration(
          color: tc.textTertiary.withOpacity(0.5),
          shape: BoxShape.circle,
        ),
      );
    }
    final color = tc.success;
    return AnimatedBuilder(
      animation: controller,
      builder: (context, _) {
        return Container(
          width: 8,
          height: 8,
          decoration: BoxDecoration(
            color: color,
            shape: BoxShape.circle,
            boxShadow: [
              BoxShadow(
                color: color.withOpacity(0.7 * controller.value),
                blurRadius: 7 * controller.value,
                spreadRadius: 1,
              ),
            ],
          ),
        );
      },
    );
  }
}
