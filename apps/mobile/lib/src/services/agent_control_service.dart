import 'package:hotwave_app/src/config/api.dart';
import 'package:hotwave_app/src/utils/http_util.dart';

/// Agent 控制面服务（P2）：状态 / 中断 / 审批 / 进程托管。
class AgentControlService {
  /// Agent 运行态：{status: idle|running|waiting_approval|offline, runId, pendingApprovals}
  static Future<Map<String, dynamic>?> getState({String sessionKey = 'main'}) async {
    final res = await HttpUtil.getInstance()
        ?.get(Api.agentState, {'sessionKey': sessionKey});
    final data = res?.data;
    if (data is Map && data['ok'] == true) {
      return Map<String, dynamic>.from((data['payload'] ?? {}) as Map);
    }
    // hotwave 离线时服务端仍返回 ok:false + payload.status=offline
    if (data is Map && data['payload'] is Map) {
      return Map<String, dynamic>.from((data['payload'] as Map));
    }
    return null;
  }

  /// 中断当前 run：保留已生成内容
  static Future<bool> abort({String sessionKey = 'main'}) async {
    final res = await HttpUtil.getInstance()
        ?.post(Api.chatAbort, {'sessionKey': sessionKey});
    final data = res?.data;
    return data is Map && data['ok'] == true;
  }

  /// 待审批列表
  static Future<List<Map<String, dynamic>>> listApprovals() async {
    final res = await HttpUtil.getInstance()?.get(Api.approvals, {});
    final data = res?.data;
    if (data is Map && data['payload'] is Map) {
      final list = (data['payload'] as Map)['approvals'];
      if (list is List) {
        return list.map((e) => Map<String, dynamic>.from(e as Map)).toList();
      }
    }
    return const [];
  }

  /// 审批决策：allow-once | allow-always | deny
  static Future<bool> decide(String requestId, String decision) async {
    final res = await HttpUtil.getInstance()
        ?.post('${Api.approvals}/$requestId', {'decision': decision});
    final data = res?.data;
    return data is Map && data['ok'] == true;
  }

  // 进程托管（supervisor）已移除：单用户独立端不再由后端托管进程。
  // 主机侧请用 launchd/systemd 管理 hotwave 运行时。
}
