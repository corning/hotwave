import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:hotwave_app/src/services/agent_service.dart';
import 'package:hotwave_app/src/store/account/index.dart';
import 'package:hotwave_app/src/store/agent/index.dart';
import 'package:hotwave_app/src/store/global/index.dart';
import 'package:hotwave_app/src/store/heartbeat/index.dart';
import 'widgets/dashboard_current_agent.dart';
import 'widgets/dashboard_heartbeat.dart';
import 'widgets/dashboard_market_index.dart';
import 'widgets/dashboard_hot_stocks.dart';
import 'widgets/dashboard_monitor_summary.dart';

class HomePage extends ConsumerStatefulWidget {
  const HomePage({super.key});

  @override
  ConsumerState<HomePage> createState() => _HomePageState();
}

class _HomePageState extends ConsumerState<HomePage> {
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _init();
  }

  Future<void> _init() async {
    await ref.read(accountProvider.notifier).init();
    final serverAgents = await AgentService.getAgentList();
    if (mounted) {
      if (serverAgents.isNotEmpty) {
        ref.read(agentList.notifier).loadServerAgents(serverAgents);
      }
      // 拉取定时简报未读数，驱动驾驶舱简报卡片红点
      ref.read(heartbeatProvider.notifier).refreshUnread();
      setState(() => _loading = false);
    }
  }

  String _greeting() {
    final h = DateTime.now().hour;
    if (h < 5) return '夜深了';
    if (h < 11) return '早上好';
    if (h < 13) return '中午好';
    if (h < 18) return '下午好';
    return '晚上好';
  }

  @override
  Widget build(BuildContext context) {
    final tc = ref.watch(themeColors);
    final accent = ref.watch(brandColor);

    return Scaffold(
      backgroundColor: tc.surface,
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : SafeArea(
              top: true,
              child: SingleChildScrollView(
                padding: const EdgeInsets.fromLTRB(16, 10, 16, 16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    // 顶部问候头
                    Padding(
                      padding: const EdgeInsets.only(left: 4, bottom: 14),
                      child: Row(
                        crossAxisAlignment: CrossAxisAlignment.center,
                        children: [
                          Container(
                            width: 4,
                            height: 18,
                            decoration: BoxDecoration(
                              color: accent,
                              borderRadius: BorderRadius.circular(2),
                            ),
                          ),
                          const SizedBox(width: 8),
                          Text(
                            '${_greeting()}，欢迎回到驾驶舱',
                            style: TextStyle(
                              fontSize: 17,
                              fontWeight: FontWeight.w700,
                              color: tc.textPrimary,
                            ),
                          ),
                        ],
                      ),
                    ),
                    const DashboardCurrentAgentCard(),
                    const SizedBox(height: 16),
                    const DashboardHeartbeatCard(),
                    const SizedBox(height: 16),
                    const DashboardMarketIndexCard(),
                    const SizedBox(height: 16),
                    const DashboardMonitorSummaryCard(),
                    const SizedBox(height: 16),
                    const DashboardHotStocksCard(),
                  ],
                ),
              ),
            ),
    );
  }
}
