import 'dart:developer' as developer;

import 'package:dio/dio.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:hotwave_app/src/config/api.dart';
import 'package:hotwave_app/src/utils/device_info.dart';

class HttpUtil {
  static HttpUtil? _instance;
  static String? _cachedToken;
  Dio? dio;
  BaseOptions? options;

  /// 鉴权失效（401）全局回调：由 App 注册，触发清登录态并跳转登录页。
  /// 在 onError 拦截到 401 时调用。
  static void Function()? onAuthExpired;

  /// 应用启动时调用，预加载设备密钥到缓存 + 设备信息注入
  static Future<void> init() async {
    final prefs = await SharedPreferences.getInstance();
    _cachedToken = prefs.getString('DEVICE_SECRET');
    // 确保 device_id 已生成并持久化（设备头注入前提）
    await DeviceInfo.ensureInitialized();
    if (_instance != null) {
      _applyToken();
      _applyDeviceHeaders();
    }
  }

  /// 配对/解绑时更新设备密钥（兼容旧调用名 updateToken）
  static void setDeviceSecret(String? secret) => updateToken(secret);

  static String? getCachedSecret() => _cachedToken;

  static void updateToken(String? token) {
    _cachedToken = token;
    if (_instance != null) {
      _applyToken();
    }
  }

  static void _applyToken() {
    if (_cachedToken != null) {
      _instance?.dio?.options.headers['Authorization'] = 'Bearer $_cachedToken';
    } else {
      _instance?.dio?.options.headers.remove('Authorization');
    }
  }

  /// 注入设备识别请求头（埋点 / 黑白名单 / 设备维度统计）。device_id 就绪后才注入。
  static void _applyDeviceHeaders() {
    if (!DeviceInfo.isReady) return;
    final headers = _instance?.dio?.options.headers;
    if (headers == null) return;
    headers['X-Device-Id'] = DeviceInfo.deviceId;
    headers['X-Device-Model'] = DeviceInfo.deviceModel;
    headers['X-Device-OS'] = DeviceInfo.osVersion;
    headers['X-App-Version'] = DeviceInfo.appVersion;
    headers['X-Platform'] = DeviceInfo.platform;
  }

  static HttpUtil? getInstance() {
    if (_instance == null) {
      _instance = HttpUtil();
      _applyToken();
      _applyDeviceHeaders();
    }
    return _instance;
  }

  static void refreshToken() {
    _instance = null;
    getInstance();
  }

  /// 获取当前缓存的设备密钥（旧名 getCachedToken 保留兼容）
  static String? getCachedToken() => _cachedToken;

  HttpUtil() {
    options = BaseOptions(
      baseUrl: Api.baseUrl,
      connectTimeout: const Duration(milliseconds: 6000),
      receiveTimeout: const Duration(milliseconds: 9000),
      headers: {"version": "1.0.0"},
      contentType: "application/json; charset=utf-8",
      responseType: ResponseType.json,
    );
    dio = Dio(options);
    dio?.interceptors.add(LogInterceptor());
    dio?.interceptors.add(InterceptorsWrapper(
      onRequest: (options, handler) {
        return handler.next(options);
      },
      onResponse: (response, handler) {
        return handler.next(response);
      },
      onError: (DioException e, handler) {
        // 401 鉴权失效：通知上层清登录态并跳登录页（token 过期/无效/用户被删）
        if (e.response?.statusCode == 401) {
          onAuthExpired?.call();
        }
        return handler.next(e);
      },
    ));
  }

  Future<Response?> get(String url, Map<String, dynamic> params) async {
    try {
      final response = await dio?.get(url, queryParameters: params);
      return response;
    } on DioException catch (e) {
      _formatError(e);
      // badResponse（4xx/5xx）返回 response，让调用方能提取 hotwave_server 返回的 error 透传给用户；
      // 其他网络异常（超时/连接失败/取消）无 response body，返回 null。
      if (e.type == DioExceptionType.badResponse) return e.response;
      return null;
    }
  }

  Future<Response?> post(String url, Map<String, dynamic> params) async {
    try {
      final response = await dio?.post(url, data: params);
      return response;
    } on DioException catch (e) {
      _formatError(e);
      // badResponse（4xx/5xx）返回 response，让调用方能提取 hotwave_server 返回的 error 透传给用户；
      // 其他网络异常（超时/连接失败/取消）无 response body，返回 null。
      if (e.type == DioExceptionType.badResponse) return e.response;
      return null;
    }
  }

  /// multipart/form-data 上传（头像等文件）。Dio 检测到 FormData 会自动设置 boundary。
  Future<Response?> postMultipart(String url, FormData formData) async {
    try {
      final response = await dio?.post(url, data: formData);
      return response;
    } on DioException catch (e) {
      _formatError(e);
      // badResponse（4xx/5xx）返回 response，让调用方能提取 hotwave_server 返回的 error 透传给用户；
      // 其他网络异常（超时/连接失败/取消）无 response body，返回 null。
      if (e.type == DioExceptionType.badResponse) return e.response;
      return null;
    }
  }

  Future<Response?> put(String url, Map<String, dynamic> params) async {
    try {
      final response = await dio?.put(url, data: params);
      return response;
    } on DioException catch (e) {
      _formatError(e);
      // badResponse（4xx/5xx）返回 response，让调用方能提取 hotwave_server 返回的 error 透传给用户；
      // 其他网络异常（超时/连接失败/取消）无 response body，返回 null。
      if (e.type == DioExceptionType.badResponse) return e.response;
      return null;
    }
  }

  Future<Response?> delete(String url, Map<String, dynamic> params) async {
    try {
      final response = await dio?.delete(url, queryParameters: params);
      return response;
    } on DioException catch (e) {
      _formatError(e);
      // badResponse（4xx/5xx）返回 response，让调用方能提取 hotwave_server 返回的 error 透传给用户；
      // 其他网络异常（超时/连接失败/取消）无 response body，返回 null。
      if (e.type == DioExceptionType.badResponse) return e.response;
      return null;
    }
  }

  /// 提取 hotwave_server 错误响应的 error 文案（统一格式 `{ ok, error }`），供 service 层
  /// throw 时透传具体原因（如「当前非 A 股交易时段...禁止清仓」）；无 error 则回退 fallback。
  static String serverError(Response? response, String fallback) {
    final err = response?.data?['error'];
    return err is String && err.isNotEmpty ? err : fallback;
  }

  void _formatError(DioException e) {
    switch (e.type) {
      case DioExceptionType.connectionTimeout:
        developer.log('连接超时');
        break;
      case DioExceptionType.sendTimeout:
        developer.log('请求超时');
        break;
      case DioExceptionType.receiveTimeout:
        developer.log('响应超时');
        break;
      case DioExceptionType.badResponse:
        developer.log('服务器异常: ${e.response?.statusCode}');
        break;
      case DioExceptionType.cancel:
        developer.log('请求取消');
        break;
      default:
        developer.log('网络异常: ${e.message}');
    }
  }

}
