import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:tdesign_flutter/tdesign_flutter.dart';

import 'package:hotwave_app/src/services/agent_control_service.dart';
import 'package:hotwave_app/src/store/global/index.dart';

/// 审批中心（P2）：Agent 执行敏感工具前需人工批准。
/// 轮询 GET /api/approvals（3s），决策后立即刷新。
class ApprovalCenterPage extends ConsumerStatefulWidget {
  const ApprovalCenterPage({super.key});

  @override
  ConsumerState<ApprovalCenterPage> createState() => _ApprovalCenterPageState();
}

class _ApprovalCenterPageState extends ConsumerState<ApprovalCenterPage> {
  final List<Map<String, dynamic>> _items = [];
  Timer? _timer;
  bool _loading = true;
  bool _acting = false;

  @override
  void initState() {
    super.initState();
    _refresh();
    _timer = Timer.periodic(const Duration(seconds: 3), (_) => _refresh());
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  Future<void> _refresh() async {
    final list = await AgentControlService.listApprovals();
    if (!mounted) return;
    setState(() {
      _items
        ..clear()
        ..addAll(list);
      _loading = false;
    });
  }

  Future<void> _decide(String requestId, String decision) async {
    if (_acting) return;
    setState(() => _acting = true);
    final ok = await AgentControlService.decide(requestId, decision);
    if (!mounted) return;
    setState(() => _acting = false);
    TDToast.showText(ok ? '已提交审批结果' : '该审批已失效', context: context);
    await _refresh();
  }

  String _summary(Object? args) {
    if (args == null) return '无参数';
    try {
      final s = jsonEncode(args);
      return s.length > 160 ? '${s.substring(0, 160)}…' : s;
    } catch (_) {
      return args.toString();
    }
  }

  @override
  Widget build(BuildContext context) {
    final tc = ref.watch(themeColors);
    return Scaffold(
      backgroundColor: tc.surface,
      appBar: AppBar(
        backgroundColor: tc.appBar,
        elevation: 0,
        centerTitle: true,
        title: Text('审批中心', style: TextStyle(color: tc.textPrimary, fontSize: 17)),
        leading: IconButton(
          icon: Icon(Icons.arrow_back, color: tc.textPrimary),
          onPressed: () => context.pop(),
        ),
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : _items.isEmpty
              ? Center(
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Icon(Icons.verified_outlined, size: 48, color: tc.textTertiary),
                      const SizedBox(height: 12),
                      Text('暂无待审批操作',
                          style: TextStyle(fontSize: 14, color: tc.textSecondary)),
                      const SizedBox(height: 6),
                      Text('Agent 触发敏感工具时会在此出现',
                          style: TextStyle(fontSize: 12, color: tc.textTertiary)),
                    ],
                  ),
                )
              : ListView.separated(
                  padding: const EdgeInsets.all(16),
                  itemCount: _items.length,
                  separatorBuilder: (_, __) => const SizedBox(height: 12),
                  itemBuilder: (context, index) {
                    final item = _items[index];
                    final requestId = (item['requestId'] ?? '').toString();
                    final toolName = (item['toolName'] ?? '').toString();
                    final expiresAt = item['expiresAt'];
                    final left = expiresAt is int
                        ? ((expiresAt - DateTime.now().millisecondsSinceEpoch) / 1000).ceil()
                        : null;
                    return Container(
                      padding: const EdgeInsets.all(14),
                      decoration: BoxDecoration(
                        color: tc.card,
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            children: [
                              const Icon(Icons.gpp_maybe_outlined,
                                  size: 18, color: Color(0xFFE34D59)),
                              const SizedBox(width: 6),
                              Expanded(
                                child: Text(
                                  toolName,
                                  style: TextStyle(
                                      fontSize: 15,
                                      fontWeight: FontWeight.w600,
                                      color: tc.textPrimary),
                                ),
                              ),
                              if (left != null)
                                Text('剩余 $left 秒',
                                    style: TextStyle(
                                        fontSize: 11, color: tc.textTertiary)),
                            ],
                          ),
                          const SizedBox(height: 10),
                          Text(
                            _summary(item['args']),
                            style: TextStyle(
                                fontSize: 12,
                                color: tc.textSecondary,
                                height: 1.5,
                                fontFamily: 'monospace'),
                          ),
                          const SizedBox(height: 14),
                          Row(
                            children: [
                              Expanded(
                                child: TDButton(
                                  text: '拒绝',
                                  theme: TDButtonTheme.light,
                                  onTap: _acting ? null : () => _decide(requestId, 'deny'),
                                ),
                              ),
                              const SizedBox(width: 8),
                              Expanded(
                                child: TDButton(
                                  text: '本秒允许',
                                  theme: TDButtonTheme.light,
                                  onTap: _acting
                                      ? null
                                      : () => _decide(requestId, 'allow-once'),
                                ),
                              ),
                              const SizedBox(width: 8),
                              Expanded(
                                child: TDButton(
                                  text: '总是允许',
                                  theme: TDButtonTheme.primary,
                                  onTap: _acting
                                      ? null
                                      : () => _decide(requestId, 'allow-always'),
                                ),
                              ),
                            ],
                          ),
                        ],
                      ),
                    );
                  },
                ),
    );
  }
}
