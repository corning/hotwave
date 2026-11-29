import 'dart:io' show Platform;
import 'dart:math';

import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:shared_preferences/shared_preferences.dart';

import 'package:hotwave_app/src/config/app_version.dart';

/// 设备识别与采集（供埋点统计 / 黑白名单 / 设备维度分析）。
///
/// 关键说明：
/// - [deviceId]：首次启动生成 UUID v4 并持久化（卸载重装则视为新设备）。
/// - 机型：device_info_plus 无 ohos 适配（openharmony-sig 未提供 fork，与
///   package_info_plus 同理，见 `app_version.dart`），故用 `dart:io Platform` +
///   系统版本号降级采集（形如 "android/14"），不引入额外依赖，保证
///   Android/iOS/HarmonyOS/Web 四端一致可用。
class DeviceInfo {
  DeviceInfo._();

  static const _kDeviceIdKey = 'DEVICE_ID';
  static const _kUuidChars = '0123456789abcdef';

  static String? _deviceId;
  static String _model = '';
  static String _osVersion = '';

  /// 是否已初始化（device_id 已就绪，请求头可注入）。
  static bool get isReady => _deviceId != null;

  /// 设备唯一 ID（UUID v4）。调用 [ensureInitialized] 后可用。
  static String get deviceId {
    assert(_deviceId != null, 'DeviceInfo 需先 ensureInitialized()');
    return _deviceId!;
  }

  /// 平台：android | ios | ohos | web。
  /// ohos embedder 为独立平台，isAndroid/isIOS 均为 false，兜底归 ohos。
  static String get platform {
    if (kIsWeb) return 'web';
    if (Platform.isAndroid) return 'android';
    if (Platform.isIOS) return 'ios';
    return 'ohos';
  }

  /// 设备型号（降级采集：平台 + 系统主版本，如 "android/14"、"ios/17"、"ohos/5"）。
  static String get deviceModel => _model;

  /// 系统版本（提取的纯版本号，如 "14"、"17.5"、"5.0.0"）。
  static String get osVersion => _osVersion;

  /// 应用版本号（package_info_plus 无 ohos 适配，用常量）。
  static String get appVersion => kAppVersion;

  /// 启动时调用：确保 device_id 已生成并持久化，采集设备信息（幂等）。
  static Future<void> ensureInitialized() async {
    if (_deviceId != null) return;
    final prefs = await SharedPreferences.getInstance();
    var id = prefs.getString(_kDeviceIdKey);
    if (id == null || id.isEmpty) {
      id = _generateUuidV4();
      await prefs.setString(_kDeviceIdKey, id);
    }
    _deviceId = id;
    _collectDeviceInfo();
  }

  /// 纯 Dart UUID v4（随机部分用 Random.secure()，不引 uuid 包，四端通用）。
  static String _generateUuidV4() {
    final rand = Random.secure();
    final bytes = List<int>.generate(16, (_) => rand.nextInt(256));
    bytes[6] = (bytes[6] & 0x0f) | 0x40; // version 4
    bytes[8] = (bytes[8] & 0x3f) | 0x80; // variant 10xx
    final hex = bytes
        .map((b) => _kUuidChars[(b >> 4) & 0xf] + _kUuidChars[b & 0xf])
        .join();
    return '${hex.substring(0, 8)}-${hex.substring(8, 12)}-'
        '${hex.substring(12, 16)}-${hex.substring(16, 20)}-${hex.substring(20)}';
  }

  static void _collectDeviceInfo() {
    if (kIsWeb) {
      // web 无 Platform（kIsWeb 先短路，避免 UnsupportedError）；机型信息意义有限，占位。
      _model = 'web';
      _osVersion = '';
      return;
    }
    // 提取首个版本号（如 "Android 14; ..." → "14"，"Version 17.5 (Build ...)" → "17.5"）
    final raw = Platform.operatingSystemVersion;
    final match = RegExp(r'\d+\.\d+(\.\d+)?').firstMatch(raw);
    _osVersion = match?.group(0) ?? '';
    _model = '$platform/$_osVersion';
  }
}
