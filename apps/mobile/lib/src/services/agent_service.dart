import 'package:hotwave_app/src/models/agent.dart';

/// 单用户独立端只有一个本地 Agent：保留原有接口，供驾驶舱组件复用。
/// 不再查询远端的多 Agent 列表（该能力属于旧多用户后端）。
class AgentService {
  static final Agent _local = Agent(
    id: 'main',
    name: '热浪 Agent',
    description: '已配对的本地 Agent',
    isDefault: true,
    connected: true,
  );

  static Future<List<Agent>> getAgentList() async => [_local];

  static Future<bool> connectAgent(String agentId) async => true;

  static Future<bool> disconnectAgent(String agentId) async => true;

  static Future<bool> checkAgentStatus(String agentId) async => true;
}
