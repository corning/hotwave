import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'package:hotwave_app/src/config/api.dart';
import 'package:hotwave_app/src/utils/http_util.dart';
import 'package:hotwave_app/src/utils/device_info.dart';
import 'package:hotwave_app/src/utils/secure_store.dart';

/// 配对连接：主机地址 + 设备密钥（扫码兑换后持久化）。
///
/// 手机与主机通过 Tailscale 连通，主机侧 `tailscale serve` 终结 TLS；
/// 因此手机端走系统信任链，无需自签证书。
///
/// 设备密钥优先存入系统安全存储（SecureStore：Android Keystore / iOS Keychain），
/// OHOS 无插件实现时降级 SharedPreferences；主机地址等非敏感配置仍用 SharedPreferences。
class PairingStore {
  static const String _kHost = 'CONNECTION_HOST';
  static const String _kSecret = SecureStore.deviceSecretKey;
  static const String _kDeviceName = 'DEVICE_NAME';

  static String? _deviceName;

  static Future<void> load() async {
    final prefs = await SharedPreferences.getInstance();
    final host = prefs.getString(_kHost) ?? '';
    _deviceName = prefs.getString(_kDeviceName);

    var secret = await SecureStore.read(_kSecret) ?? '';
    // 旧版本把 DEVICE_SECRET 明文存在 SharedPreferences：
    // - 安全存储可用（Android/iOS）：重新写入安全存储并删除旧明文；
    // - OHOS 降级场景（usingSecureStorage=false）：旧值仍被读取使用，不能删除，
    //   否则下次启动密钥丢失（SecureStore.write 会返回 false）。
    final legacy = prefs.getString(_kSecret) ?? '';
    if (legacy.isNotEmpty && SecureStore.usingSecureStorage) {
      final migrated = await SecureStore.write(
        _kSecret,
        secret.isNotEmpty ? secret : legacy,
      );
      if (migrated) await prefs.remove(_kSecret);
      if (secret.isEmpty) secret = legacy;
    }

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
    final storedSecurely = await SecureStore.write(_kSecret, secret);
    if (storedSecurely) await prefs.remove(_kSecret);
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
    await SecureStore.delete(_kSecret);
    await prefs.remove(_kDeviceName);
    _deviceName = null;
    Api.setHost('');
    HttpUtil.setDeviceSecret(null);
    HttpUtil.refreshToken();
  }

  static String? get deviceName => _deviceName;

  /// 是否已完成配对（有主机 + 设备密钥）
  static bool get paired =>
      Api.configured && (HttpUtil.getCachedSecret()?.isNotEmpty ?? false);

  /// 规范化：去空格、补协议、去末尾斜杠、剥离 /api 后缀。
  ///
  /// 协议规则（修复旧实现把 `:8443` 一律强制成 http 的问题；
  /// Tailscale MagicDNS 的 8443 通常由 `tailscale serve` 终结 TLS，应为 https）：
  /// - 用户显式写 http:// / https:// → 尊重用户选择；
  /// - localhost / 127.0.0.0/8 / RFC1918 局域网 IP → 默认 http（本机/内网直连）；
  /// - 其余域名 → 默认 https（含 `xxx.tailnet.ts.net:8443`）。
  static String normalize(String raw) {
    var h = raw.trim();
    if (h.isEmpty) return '';
    while (h.endsWith('/')) {
      h = h.substring(0, h.length - 1);
    }
    final apiIdx = h.indexOf('/api');
    if (apiIdx > 0) h = h.substring(0, apiIdx);

    final hasScheme = h.startsWith('http://') || h.startsWith('https://');
    if (!hasScheme) {
      final authority = h.split('/').first;
      final hostname = _hostnameOf(authority);
      final useHttp = _isLocalHost(hostname);
      h = '${useHttp ? 'http' : 'https'}://$h';
    }
    return h;
  }

  /// 鸿蒙端是否默认使用明文 HTTP。
  static bool get _preferCleartext => DeviceInfo.platform == 'ohos';

  /// 协议降级候选：先按原地址连，失败后再试同主机的明文 8791。
  ///
  /// 背景：鸿蒙端的 HTTPS 依赖系统证书链，`tailscale serve` 的证书在部分设备上
  /// 校验失败（HandshakeException / CERTIFICATE_VERIFY_FAILED），表现为"连不上"。
  /// 运行时现在监听 0.0.0.0:8791，因此同主机/同 tailnet IP 的明文地址可直接降级。
  static List<String> _hostCandidates(String raw) {
    final primary = normalize(raw);
    if (primary.isEmpty) return const <String>[];
    final list = <String>[primary];
    if (!_preferCleartext) return list;
    final uri = Uri.tryParse(primary);
    if (uri == null || uri.scheme != 'https' || uri.host.isEmpty) return list;
    final fallback = 'http://${uri.host}:8791';
    if (fallback != primary) list.add(fallback);
    return list;
  }

  /// 是否属于"网络/证书层失败"（只有这类失败才值得换协议重试）。
  static bool _isTransportFailure(Object error) {
    if (error is DioException) {
      switch (error.type) {
        case DioExceptionType.connectionError:
        case DioExceptionType.connectionTimeout:
        case DioExceptionType.sendTimeout:
        case DioExceptionType.receiveTimeout:
        case DioExceptionType.transformTimeout:
        case DioExceptionType.unknown:
          return true;
        case DioExceptionType.badCertificate:
          return true;
        case DioExceptionType.badResponse:
        case DioExceptionType.cancel:
          return false;
      }
    }
    return false;
  }

  /// 从 `host[:port]` / `[IPv6][:port]` 中取主机名（小写）。
  static String _hostnameOf(String authority) {
    var host = authority;
    if (host.startsWith('[')) {
      final end = host.indexOf(']');
      if (end > 0) host = host.substring(1, end);
    } else {
      final colon = host.indexOf(':');
      if (colon > 0) host = host.substring(0, colon);
    }
    return host.toLowerCase();
  }

  /// localhost / 回环 / RFC1918 私有网段。
  static bool _isLocalHost(String hostname) {
    if (hostname == 'localhost' || hostname == '::1') return true;
    final match = RegExp(r'^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$')
        .firstMatch(hostname);
    if (match == null) return false;
    final a = int.parse(match.group(1)!);
    final b = int.parse(match.group(2)!);
    if (a == 127) return true; // 回环
    if (a == 10) return true; // 10.0.0.0/8
    if (a == 192 && b == 168) return true; // 192.168.0.0/16
    if (a == 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
    return false;
  }

  /// 连通性探测：GET <host>/api/health（免鉴权）
  ///
  /// 鸿蒙端会自动做协议降级：https 失败后改试 `http://<host>:8791`。
  static Future<ProbeResult> probe(String raw) async {
    final candidates = _hostCandidates(raw);
    if (candidates.isEmpty) {
      return const ProbeResult(ok: false, message: '请输入主机地址');
    }
    ProbeResult? last;
    for (final host in candidates) {
      final result = await _probeOne(host);
      if (result.ok) return result;
      last = result;
    }
    return last!;
  }

  static Future<ProbeResult> _probeOne(String host) async {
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
        DioExceptionType.connectionTimeout => '连接超时，请确认主机在线且网络互通',
        DioExceptionType.receiveTimeout => '响应超时，主机可能繁忙',
        DioExceptionType.badCertificate => '证书校验失败（鸿蒙端 HTTPS 受限，请改用 http 地址）',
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
      final qp = Uri.splitQueryString(
          fragment.contains('=') ? fragment : 't=$fragment');
      final ticket = (qp['t'] ?? '').trim();
      if (ticket.isEmpty) return null;
      final host =
          '${uri.scheme}://${uri.host}${uri.hasPort ? ':${uri.port}' : ''}';
      return PairLink(host: host, ticket: ticket);
    } catch (_) {
      return null;
    }
  }

  /// 用票据兑换设备密钥（鸿蒙端 https 失败时自动降级到 http:8791）
  static Future<PairResult> redeem(PairLink link, {String? deviceName}) async {
    Object? lastError;
    for (final base in _hostCandidates(link.host)) {
      try {
        return await _redeemAt(base, link.ticket, deviceName);
      } catch (e) {
        lastError = e;
        // 票据无效 / 已配对等业务错误不再换地址重试（票据也已被消耗）
        if (!_isTransportFailure(e)) rethrow;
      }
    }
    throw lastError ?? Exception('配对失败');
  }

  static Future<PairResult> _redeemAt(
      String base, String ticket, String? deviceName) async {
    final dio = Dio(BaseOptions(
      baseUrl: base,
      connectTimeout: const Duration(milliseconds: 8000),
      receiveTimeout: const Duration(milliseconds: 12000),
      contentType: 'application/json; charset=utf-8',
    ));
    final resp = await dio.post('/api/pair/redeem',
        data: jsonEncode({
          'ticket': ticket,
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
    await savePairing(host: base, secret: secret, deviceName: deviceName);
    return PairResult(
      host: normalize(base),
      deviceId: (payload['deviceId'] ?? '').toString(),
      deviceSecret: secret,
      name: (payload['name'] ?? '').toString(),
    );
  }

  /// 主动解绑：优先通知主机撤销设备，再清本地。
  ///
  /// 三种结果（避免"点了没反应/一直失败"）：
  /// - ok：主机已撤销（或主机返回 401 表示本来就不存在），本地已清空
  /// - hostError：主机可达但拒绝/异常，保留本地配对，便于重试
  /// - offline：主机连不上（换网/换地址/没开 Tailscale），由调用方询问是否强制本机解绑
  static Future<UnpairResult> unpair() async {
    final secret = HttpUtil.getCachedSecret();
    if (secret == null || secret.isEmpty) {
      await clear();
      return const UnpairResult(UnpairOutcome.ok);
    }
    Response? resp;
    try {
      resp = await HttpUtil.getInstance()?.post(Api.pairUnpair, {});
    } catch (e) {
      return UnpairResult(UnpairOutcome.offline, e.toString());
    }
    if (resp == null) {
      // HttpUtil 在连接失败/超时时返回 null
      return const UnpairResult(UnpairOutcome.offline, '主机不可达（网络未连通或地址已变）');
    }
    final data = resp.data;
    if (data is Map && data['ok'] == true) {
      await clear();
      return const UnpairResult(UnpairOutcome.ok);
    }
    if (resp.statusCode == 401) {
      // 主机侧已不存在该设备（被 hotwave unpair 过），本地清空即可
      await clear();
      return const UnpairResult(UnpairOutcome.ok, '主机侧配对已失效，已清除本机配对');
    }
    final error = data is Map ? (data['error']?.toString() ?? '') : '';
    return UnpairResult(
      UnpairOutcome.hostError,
      error.isEmpty ? '解绑失败（HTTP ${resp.statusCode}）' : error,
    );
  }

  /// 强制只清本机（主机不可达时使用）。主机侧仍保留旧设备，
  /// 重新配对前需要在主机执行 `hotwave unpair`。
  static Future<void> forceUnpairLocal() => clear();
}

enum UnpairOutcome { ok, hostError, offline }

class UnpairResult {
  final UnpairOutcome outcome;
  final String? message;
  const UnpairResult(this.outcome, [this.message]);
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
  const PairResult(
      {required this.host,
      required this.deviceId,
      required this.deviceSecret,
      required this.name});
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
