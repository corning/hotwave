import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:hotwave_app/src/models/agent.dart';

// 预设 Agent 列表（后端仅 hotwave 一个真实 agent）
final defaultAgents = [
  Agent(
    id: 'hotwave',
    name: 'HotWave',
    description: '专业量化交易Agent',
    isDefault: true,
  ),
];

class AgentListNotifier extends StateNotifier<List<Agent>> {
  AgentListNotifier() : super(defaultAgents);

  /// 从服务端加载 agent 列表（覆盖默认列表）
  void loadServerAgents(List<Agent> serverAgents) {
    state = serverAgents;
  }
}

// Agent 列表 (default / server)
final agentList = StateNotifierProvider<AgentListNotifier, List<Agent>>((ref) {
  return AgentListNotifier();
});

// 当前选中的 Agent
final selectedAgent = StateProvider<Agent?>((ref) => null);

// Agent 连接状态 Map (agentId -> connected)
final agentConnectionStatus = StateProvider<Map<String, bool>>((ref) => {});

// Agent 加载状态
final agentLoading = StateProvider<bool>((ref) => false);
