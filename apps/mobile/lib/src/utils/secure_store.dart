import 'package:flutter/foundation.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// 设备密钥安全存储。
///
/// 优先使用系统安全存储：
/// - Android：Keystore（EncryptedSharedPreferences）
/// - iOS/macOS：Keychain
/// - Web：插件自带的安全存储实现
///
/// OHOS（flutter_ohos 3.22.1）目前没有 flutter_secure_storage 的平台实现，
/// 调用会抛出 MissingPluginException / PlatformException。此处捕获异常并
/// 降级到 SharedPreferences，保证配对与鉴权流程不被阻断；安全性弱于
/// Keystore/Keychain，属于 OHOS 无插件可用时的明确降级（注释即说明）。
///
/// 接口：read / write / delete。
class SecureStore {
  SecureStore._();

  /// 设备密钥的存储键（与历史 SharedPreferences 键保持同名，便于迁移）。
  static const String deviceSecretKey = 'DEVICE_SECRET';

  static const FlutterSecureStorage _storage = FlutterSecureStorage(
    aOptions: AndroidOptions(encryptedSharedPreferences: true),
  );

  /// 当前会话内安全存储是否可用。首次调用失败后置 false，后续直接走
  /// SharedPreferences，避免每读写一次都触发一次平台异常（OHOS 场景）。
  static bool _secureAvailable = true;

  /// 是否正在使用系统安全存储；false 表示已降级到 SharedPreferences。
  /// 仅在尝试过至少一次安全存储操作后才有意义（PairingStore.load 会先 read）。
  static bool get usingSecureStorage => _secureAvailable;

  /// 读取值：优先安全存储；不可用时读 SharedPreferences（含旧版明文密钥）。
  static Future<String?> read(String key) async {
    if (_secureAvailable) {
      try {
        final value = await _storage.read(key: key);
        if (value != null && value.isNotEmpty) return value;
      } catch (e) {
        _degrade(e);
      }
    }
    final legacy = await _readPrefs(key);
    return legacy.isEmpty ? null : legacy;
  }

  /// 写入值：优先安全存储，返回 true 表示已写入安全存储。
  /// 返回 false 表示已降级写入 SharedPreferences（OHOS 无插件实现场景）。
  static Future<bool> write(String key, String value) async {
    if (_secureAvailable) {
      try {
        await _storage.write(key: key, value: value);
        return true;
      } catch (e) {
        _degrade(e);
      }
    }
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(key, value);
    return false;
  }

  /// 删除值：安全存储与 SharedPreferences 旧值都清理，兼容迁移前后的数据。
  static Future<void> delete(String key) async {
    if (_secureAvailable) {
      try {
        await _storage.delete(key: key);
      } catch (e) {
        _degrade(e);
      }
    }
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove(key);
  }

  static Future<String> _readPrefs(String key) async {
    final prefs = await SharedPreferences.getInstance();
    return prefs.getString(key) ?? '';
  }

  static void _degrade(Object error) {
    // 只在 debug 输出降级原因：release 包不打印任何密钥/异常内容。
    if (kDebugMode) {
      debugPrint('SecureStore 不可用，降级 SharedPreferences: $error');
    }
    _secureAvailable = false;
  }
}
