// H5 <-> APP JS Bridge 通信库（APP 端）
//
// 通信协议（基于 Promise 的双向调用）：
//  1. H5 -> Native：H5 调 `window.HotWaveBridge.postMessage(jsonStr)`，
//     jsonStr = { id, method, params }，由 [setupController] 注册的
//     `HotWaveBridge` JS channel 接收，转发到 [WebviewBridge._onMessage]。
//  2. Native -> H5 回调：处理完成后调用
//     `runJavaScript("window.HPBridge._resolve(id, data)")` 或 `_reject(id, error)`，
//     触发 H5 端 `bridge.call()` 返回的 Promise。
//  3. Native -> H5 事件：[emit] 调用 `window.HPBridge._onEvent(event, data)`。
//
// 环境标记：[setupController] 在 onPageFinished 注入
// `window.__HP_BRIDGE_READY__ = true`，H5 据此判断是否在 APP 内。
//
// 集成方式（切到 mobile_h5 在线页面时）：
//   final bridge = WebviewBridge()
//     ..registerDefaultHandlers(
//       onSetTitle: (t) async => setState(() => _title = t),
//       onClose: () async => Navigator.of(context).maybePop(),
//       getAppInfo: () async => {'appVersion': '1.2.0', 'platform': 'android'},
//       onCheckUpdate: () async => _doCheckUpdate(),
//       onOpenWebview: (url, title) async => Navigator.push(
//         context, MaterialPageRoute(builder: (_) => WebViewPage(url, title)),
//       ),
//     );
//   final controller = bridge.setupController(
//     initialUrl: 'https://h5.example.com/#/about',
//     onPageFinished: () => setState(() {}),
//   );
//
// 当前 APP 帮助/关于页已接入 mobile_h5 在线页面（见 config/url.dart 的 AppUrls），
// 经 HPBridge 调用原生能力（setTitle/close/checkUpdate/openWebview/getAppInfo）。

import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:webview_flutter/webview_flutter.dart';

/// native 方法处理器：接收 H5 传入的 params，返回结果给 H5（抛异常则 reject）
typedef BridgeHandler = Future<dynamic> Function(Map<String, dynamic> params);

class WebviewBridge {
  WebViewController? _controller;
  final Map<String, BridgeHandler> _handlers = {};

  /// 注册 native 方法处理器
  void registerHandler(String method, BridgeHandler handler) {
    _handlers[method] = handler;
  }

  /// 创建并配置 WebViewController：注入 JS channel + 环境标记。
  ///
  /// [initialUrl] 远程地址 与 [initialAsset] 本地资源二选一。
  /// [onProgress] 加载进度(0-100)、[onPageStarted] 开始加载、
  /// [onPageFinished] 加载完成且 ready 标记注入后回调。
  /// [onError] webview 资源错误回调。
  WebViewController setupController({
    String? initialUrl,
    String? initialAsset,
    void Function(int progress)? onProgress,
    VoidCallback? onPageStarted,
    VoidCallback? onPageFinished,
    void Function(String message)? onError,
  }) {
    final controller = WebViewController()
      ..setJavaScriptMode(JavaScriptMode.unrestricted)
      ..addJavaScriptChannel(
        'HotWaveBridge',
        onMessageReceived: _onMessage,
      )
      ..setNavigationDelegate(
        NavigationDelegate(
          onProgress: onProgress != null ? (p) => onProgress(p) : null,
          onPageStarted: (_) => onPageStarted?.call(),
          onPageFinished: (_) {
            _injectReady();
            onPageFinished?.call();
          },
          onWebResourceError: (e) {
            final desc = e.description;
            onError?.call(desc.isEmpty ? '页面加载失败' : desc);
          },
        ),
      );
    if (initialUrl != null) {
      controller.loadRequest(Uri.parse(initialUrl));
    } else if (initialAsset != null) {
      controller.loadFlutterAsset(initialAsset);
    }
    _controller = controller;
    return controller;
  }

  /// 主动推送事件给 H5（H5 通过 bridge.on(event, cb) 订阅）
  void emit(String event, [dynamic data]) {
    _eval(
      'window.HPBridge && window.HPBridge._onEvent(${jsonEncode(event)}, '
      '${jsonEncode(data ?? <String, dynamic>{})})',
    );
  }

  /// JS channel 收到 H5 消息：解析 {id, method, params} 分发并回调
  void _onMessage(JavaScriptMessage message) async {
    String? id;
    try {
      final raw = jsonDecode(message.message);
      if (raw is! Map<String, dynamic>) return;
      id = raw['id']?.toString();
      final method = raw['method']?.toString() ?? '';
      final params =
          (raw['params'] as Map<String, dynamic>?) ?? <String, dynamic>{};
      final handler = _handlers[method];
      if (handler == null) {
        _reject(id ?? '', '未注册的方法: $method');
        return;
      }
      try {
        final result = await handler(params);
        _resolve(id ?? '', result);
      } catch (e) {
        _reject(id ?? '', e.toString());
      }
    } catch (_) {
      // 消息解析失败，无法拿到 id 故无法回调，仅忽略
    }
  }

  void _resolve(String id, dynamic data) {
    _eval(
      'window.HPBridge && window.HPBridge._resolve(${jsonEncode(id)}, '
      '${jsonEncode(data)})',
    );
  }

  void _reject(String id, String error) {
    _eval(
      'window.HPBridge && window.HPBridge._reject(${jsonEncode(id)}, '
      '${jsonEncode(error)})',
    );
  }

  void _injectReady() {
    _eval('window.__HP_BRIDGE_READY__ = true;');
  }

  void _eval(String js) {
    _controller?.runJavaScript(js);
  }

  /// 注册首批常用 handler（具体行为由调用方注入回调，未传的项不注册）
  void registerDefaultHandlers({
    Future<dynamic> Function(String title)? onSetTitle,
    Future<dynamic> Function()? onClose,
    Future<Map<String, dynamic>> Function()? getAppInfo,
    Future<dynamic> Function()? onCheckUpdate,
    Future<dynamic> Function(String url, String? title)? onOpenWebview,
  }) {
    if (onSetTitle != null) {
      registerHandler(
        'setTitle',
        (p) => onSetTitle(p['title']?.toString() ?? ''),
      );
    }
    if (onClose != null) {
      registerHandler('close', (_) => onClose());
    }
    if (getAppInfo != null) {
      registerHandler('getAppInfo', (_) => getAppInfo());
    }
    if (onCheckUpdate != null) {
      registerHandler('checkUpdate', (_) => onCheckUpdate());
    }
    if (onOpenWebview != null) {
      registerHandler('openWebview', (p) {
        final url = p['url']?.toString() ?? '';
        final title = p['title']?.toString();
        return onOpenWebview(url, title);
      });
    }
  }
}
