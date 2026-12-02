import 'package:hotwave_app/src/config/api.dart';
import 'package:hotwave_app/src/utils/http_util.dart';

/// Agent 控制面服务（P2）：状态 / 中断。
///
/// 审批已彻底移除：量化交易时间敏感，风险在交易前知悉即可，不再需要人工审批。
/// 进程托管（supervisor）已移除：单用户独立端不再由后端托管进程，
/// 主机侧请用 launchd/systemd 管理 hotwave 运行时。
class AgentControlService {
  /// Agent 运行态：{status: idle|running|offline, runId}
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

}
