import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'package:hotwave_app/src/config/api.dart';
import 'package:hotwave_app/src/utils/http_util.dart';
import 'package:hotwave_app/src/utils/device_info.dart';

/// 配对连接：主机地址 + 设备密钥（扫码兑换后持久化）。
///
/// 手机与主机通过 Tailscale 连通，主机侧 `tailscale serve` 终结 TLS；
/// 因此手机端走系统信任链，无需自签证书。
class PairingStore {
  static const String _kHost = 'CONNECTION_HOST';
  static const String _kSecret = 'DEVICE_SECRET';
  static const String _kDeviceName = 'DEVICE_NAME';

  static String? _deviceName;

  static Future<void> load() async {
    final prefs = await SharedPreferences.getInstance();
    final host = prefs.getString(_kHost) ?? '';
    final secret = prefs.getString(_kSecret) ?? '';
    _deviceName = prefs.getString(_kDeviceName);
    if (host.isNotEmpty) Api.setHost(host);
    if (secret.isNotEmpty) HttpUtil.setDeviceSecret(secret);
  }

  /// 配对成功：保存主机与设备密钥
  static Future<void> savePairing({
    required String host,
    required String secret,
    String? deviceName,
  }) async {
    final h = normalize(host);
    if (h.isEmpty || secret.isEmpty) return;
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_kHost, h);
    await prefs.setString(_kSecret, secret);
    if (deviceName != null && deviceName.isNotEmpty) {
      await prefs.setString(_kDeviceName, deviceName);
      _deviceName = deviceName;
    }
    Api.setHost(h);
    HttpUtil.setDeviceSecret(secret);
    HttpUtil.refreshToken();
  }

  /// 解绑/清除连接
  static Future<void> clear() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove(_kHost);
    await prefs.remove(_kSecret);
    await prefs.remove(_kDeviceName);
    _deviceName = null;
    Api.setHost('');
    HttpUtil.setDeviceSecret(null);
    HttpUtil.refreshToken();
  }

  static String? get deviceName => _deviceName;

  /// 是否已完成配对（有主机 + 设备密钥）
  static bool get paired => Api.configured && (HttpUtil.getCachedSecret()?.isNotEmpty ?? false);

  /// 规范化：补协议、去末尾斜杠、剥离 /api 后缀、去空格
  static String normalize(String raw) {
    var h = raw.trim();
    if (h.isEmpty) return '';
    if (!h.startsWith('http://') && !h.startsWith('https://')) {
      h = h.contains(':8443') ? 'http://$h' : 'https://$h';
    }
    while (h.endsWith('/')) {
      h = h.substring(0, h.length - 1);
    }
    final apiIdx = h.indexOf('/api');
    if (apiIdx > 0) h = h.substring(0, apiIdx);
    return h;
  }

  /// 连通性探测：GET <host>/api/health（免鉴权）
  static Future<ProbeResult> probe(String raw) async {
    final host = normalize(raw);
    if (host.isEmpty) {
      return const ProbeResult(ok: false, message: '请输入主机地址');
    }
    final dio = Dio(BaseOptions(
      connectTimeout: const Duration(milliseconds: 6000),
      receiveTimeout: const Duration(milliseconds: 6000),
    ));
    try {
      final resp = await dio.get('$host/api/health');
      final data = resp.data;
      if (data is Map && data['ok'] == true) {
        final version = (data['payload']?['version'] ?? '').toString();
        return ProbeResult(
            ok: true,
            host: host,
            message: version.isEmpty ? '连接成功' : '连接成功 · v$version');
      }
      return ProbeResult(ok: false, host: host, message: '主机返回异常响应');
    } on DioException catch (e) {
      final msg = switch (e.type) {
        DioExceptionType.connectionTimeout => '连接超时，请确认主机在线且 Tailscale 已连接',
        DioExceptionType.receiveTimeout => '响应超时，主机可能繁忙',
        DioExceptionType.connectionError => '无法连接（域名解析或网络不通）。已尝试 $host',
        _ => '连接失败：${e.type.name}',
      };
      return ProbeResult(ok: false, host: host, message: msg);
    } catch (_) {
      return ProbeResult(ok: false, host: host, message: '连接失败，请检查地址');
    }
  }

  /// 解析二维码内容：`https://host/pair#t=<ticket>`
  static PairLink? parsePairLink(String raw) {
    final text = raw.trim();
    if (text.isEmpty) return null;
    try {
      final uri = Uri.parse(text);
      if (uri.scheme != 'http' && uri.scheme != 'https') return null;
      final fragment = uri.fragment;
      final qp = Uri.splitQueryString(fragment.contains('=') ? fragment : 't=$fragment');
      final ticket = (qp['t'] ?? '').trim();
      if (ticket.isEmpty) return null;
      final host = '${uri.scheme}://${uri.host}${uri.hasPort ? ':${uri.port}' : ''}';
      return PairLink(host: host, ticket: ticket);
    } catch (_) {
      return null;
    }
  }

  /// 用票据兑换设备密钥
  static Future<PairResult> redeem(PairLink link, {String? deviceName}) async {
    final dio = Dio(BaseOptions(
      baseUrl: normalize(link.host),
      connectTimeout: const Duration(milliseconds: 8000),
      receiveTimeout: const Duration(milliseconds: 12000),
      contentType: 'application/json; charset=utf-8',
    ));
    final resp = await dio.post('/api/pair/redeem', data: jsonEncode({
      'ticket': link.ticket,
      'deviceName': deviceName ?? '手机',
      'platform': DeviceInfo.platform,
    }));
    final data = resp.data;
    if (data is! Map || data['ok'] != true || data['payload'] is! Map) {
      throw Exception(data is Map ? (data['error'] ?? '配对失败') : '配对失败');
    }
    final payload = Map<String, dynamic>.from(data['payload'] as Map);
    final secret = (payload['deviceSecret'] ?? '').toString();
    if (secret.isEmpty) throw Exception('主机未返回设备密钥');
    await savePairing(host: link.host, secret: secret, deviceName: deviceName);
    return PairResult(
      host: normalize(link.host),
      deviceId: (payload['deviceId'] ?? '').toString(),
      deviceSecret: secret,
      name: (payload['name'] ?? '').toString(),
    );
  }

  /// 主动解绑（调用主机接口，成功后清本地）
  static Future<String?> unpair() async {
    final secret = HttpUtil.getCachedSecret();
    if (secret == null || secret.isEmpty) {
      await clear();
      return null;
    }
    try {
      final resp = await HttpUtil.getInstance()?.post(Api.pairUnpair, {});
      final data = resp?.data;
      if (data is Map && data['ok'] == true) {
        await clear();
        return null;
      }
      return data is Map ? (data['error']?.toString() ?? '解绑失败') : '解绑失败';
    } catch (e) {
      return e.toString();
    }
  }

}

class PairLink {
  final String host;
  final String ticket;
  const PairLink({required this.host, required this.ticket});
}

class PairResult {
  final String host;
  final String deviceId;
  final String deviceSecret;
  final String name;
  const PairResult({required this.host, required this.deviceId, required this.deviceSecret, required this.name});
}

class ProbeResult {
  final bool ok;
  final String host;
  final String message;
  const ProbeResult({required this.ok, this.host = '', required this.message});
}

class ConnectionInfo {
  final String host;
  final bool configured;
  const ConnectionInfo({this.host = '', this.configured = false});
}

final connectionProvider =
    StateProvider<ConnectionInfo>((ref) => ConnectionInfo(
          host: Api.host,
          configured: PairingStore.paired,
        ));
