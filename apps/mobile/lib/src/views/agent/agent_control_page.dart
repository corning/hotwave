import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:tdesign_flutter/tdesign_flutter.dart';

import 'package:hotwave_app/src/services/agent_control_service.dart';
import 'package:hotwave_app/src/store/global/index.dart';

/// Agent 控制台（P2）：状态卡 + 中断 + 重启 + 审批入口。
/// 5s 轮询 agent/state；hotwave 离线时显示"未运行"。
class AgentControlPage extends ConsumerStatefulWidget {
  const AgentControlPage({super.key});

  @override
  ConsumerState<AgentControlPage> createState() => _AgentControlPageState();
}

class _AgentControlPageState extends ConsumerState<AgentControlPage> {
  Map<String, dynamic>? _state;
  Timer? _timer;
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    _refresh();
    _timer = Timer.periodic(const Duration(seconds: 5), (_) => _refresh());
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  Future<void> _refresh() async {
    final s = await AgentControlService.getState();
    if (!mounted) return;
    setState(() => _state = s);
  }

  Future<void> _abort() async {
    setState(() => _busy = true);
    final ok = await AgentControlService.abort();
    if (!mounted) return;
    setState(() => _busy = false);
    TDToast.showText(ok ? '已发送中断请求' : '中断失败，Agent 可能已空闲', context: context);
    await _refresh();
  }

  String _statusText() {
    final s = (_state?['status'] ?? 'offline').toString();
    switch (s) {
      case 'running':
        return '运行中';
      case 'waiting_approval':
        return '等待审批';
      case 'idle':
        return '空闲';
      default:
        return 'Agent 未连接';
    }
  }

  Color _statusColor(ThemeColors tc) {
    final s = (_state?['status'] ?? 'offline').toString();
    switch (s) {
      case 'running':
        return tc.success;
      case 'waiting_approval':
        return const Color(0xFFF5BA18);
      case 'idle':
        return tc.textSecondary;
      default:
        return const Color(0xFFE34D59);
    }
  }

  @override
  Widget build(BuildContext context) {
    final tc = ref.watch(themeColors);
    final accent = ref.watch(brandColor);
    final pending = (_state?['pendingApprovals'] ?? 0) as int;

    return Scaffold(
      backgroundColor: tc.surface,
      appBar: AppBar(
        backgroundColor: tc.appBar,
        elevation: 0,
        centerTitle: true,
        title: Text('Agent 控制台', style: TextStyle(color: tc.textPrimary, fontSize: 17)),
        leading: IconButton(
          icon: Icon(Icons.arrow_back, color: tc.textPrimary),
          onPressed: () => context.pop(),
        ),
        actions: [
          IconButton(
            icon: Icon(Icons.refresh, color: tc.textSecondary, size: 20),
            onPressed: _refresh,
          ),
        ],
      ),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(color: tc.card, borderRadius: BorderRadius.circular(12)),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Container(
                      width: 8,
                      height: 8,
                      decoration: BoxDecoration(
                        color: _statusColor(tc),
                        shape: BoxShape.circle,
                      ),
                    ),
                    const SizedBox(width: 8),
                    Text(_statusText(),
                        style: TextStyle(
                            fontSize: 17, fontWeight: FontWeight.w600, color: tc.textPrimary)),
                    const Spacer(),
                    Text('单用户独立端', style: TextStyle(fontSize: 12, color: tc.textTertiary)),
                  ],
                ),
                const SizedBox(height: 14),
                _kv(tc, '待审批', pending.toString()),
                _kv(tc, '当前 run', (_state?['runId'] ?? '-').toString()),
                _kv(tc, '会话', (_state?['sessionKey'] ?? 'main').toString()),
                _kv(tc, '工具数', (_state?['tools'] ?? '-').toString()),
              ],
            ),
          ),
          const SizedBox(height: 16),
          TDButton(
            text: '中断当前运行',
            theme: TDButtonTheme.light,
            onTap: _busy ? null : _abort,
          ),
          const SizedBox(height: 20),
          Container(
            decoration: BoxDecoration(color: tc.card, borderRadius: BorderRadius.circular(12)),
            child: ListTile(
              leading: Icon(Icons.verified_user_outlined, color: accent),
              title: Text('审批中心', style: TextStyle(fontSize: 15, color: tc.textPrimary)),
              subtitle: Text(
                pending > 0 ? '有 $pending 项待处理' : '暂无待审批',
                style: TextStyle(fontSize: 12, color: tc.textSecondary),
              ),
              trailing: Icon(Icons.chevron_right, color: tc.textTertiary),
              onTap: () => context.push('/approvals'),
            ),
          ),
          const SizedBox(height: 16),
          Text(
            '提示：进程生命周期由主机侧的 launchd / systemd 管理；'
            '审批需设置 APPROVAL_MODE=guarded 才会触发。',
            style: TextStyle(fontSize: 11, color: tc.textTertiary, height: 1.6),
          ),
        ],
      ),
    );
  }

  Widget _kv(ThemeColors tc, String k, String v) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: Row(
        children: [
          SizedBox(
            width: 76,
            child: Text(k, style: TextStyle(fontSize: 12, color: tc.textTertiary)),
          ),
          Expanded(
            child: Text(
              v,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(fontSize: 12, color: tc.textSecondary),
            ),
          ),
        ],
      ),
    );
  }
}
