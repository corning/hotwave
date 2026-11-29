import 'dart:io' show Platform;
import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:webview_flutter/webview_flutter.dart';

import 'package:hotwave_app/src/config/app_version.dart';
import 'package:hotwave_app/src/store/global/index.dart';
import 'package:hotwave_app/src/utils/webview_bridge.dart';

/// 公共 WebView 页面：加载远程 URL 或本地 asset HTML，并注入 HPBridge
/// 供在线 H5(mobile_h5) 调用原生能力（setTitle/close/checkUpdate/openWebview/getAppInfo）。
///
/// [source] 以 `http://` / `https://` 开头时按远程 URL 加载（`loadRequest`），
/// 否则按 Flutter asset 路径加载（`loadFlutterAsset`）。
///
/// 平台：android / ios / ohos 由 webview_flutter(openharmony-sig fork) 提供实现；
/// web 端 fork 未声明平台，用 [kIsWeb] 降级显示提示，不构造 controller。
class WebViewPage extends ConsumerStatefulWidget {
  final String title;
  final String source;

  const WebViewPage({
    super.key,
    required this.title,
    required this.source,
  });

  @override
  ConsumerState<WebViewPage> createState() => _WebViewPageState();
}

class _WebViewPageState extends ConsumerState<WebViewPage> {
  WebViewController? _controller;
  final WebviewBridge _bridge = WebviewBridge();
  int _progress = 0;
  bool _loaded = false;
  String? _error;
  late String _title;

  bool get _isRemote =>
      widget.source.startsWith('http://') ||
      widget.source.startsWith('https://');

  @override
  void initState() {
    super.initState();
    _title = widget.title;
    // web 端无 webview 实现，降级处理；source 为空也无法加载。
    if (kIsWeb || widget.source.isEmpty) return;

    final controller = _bridge.setupController(
      initialUrl: _isRemote ? widget.source : null,
      initialAsset: _isRemote ? null : widget.source,
      onProgress: (p) {
        if (mounted) setState(() => _progress = p);
      },
      onPageStarted: () {
        if (mounted) setState(() => _loaded = false);
      },
      onPageFinished: () {
        if (mounted) {
          setState(() {
            _loaded = true;
            _error = null;
          });
        }
      },
      onError: (msg) {
        if (mounted) setState(() => _error = msg);
      },
    );

    // 注入原生能力供在线 H5(mobile_h5) 经 HPBridge 调用
    _bridge.registerDefaultHandlers(
      onSetTitle: (t) async {
        if (mounted) setState(() => _title = t);
      },
      onClose: () async {
        if (context.mounted) context.pop();
      },
      getAppInfo: () async {
        return <String, dynamic>{
          'appVersion': kAppVersion,
          'platform': _platformName(),
        };
      },
      onOpenWebview: (url, title) async {
        if (!context.mounted) return;
        context.push(
          '/webview?title=${Uri.encodeComponent(title ?? '')}&source=${Uri.encodeComponent(url)}',
        );
      },
    );

    _controller = controller;
  }

  String _platformName() {
    if (kIsWeb) return 'web';
    if (Platform.isIOS) return 'ios';
    if (Platform.isAndroid) return 'android';
    return 'ohos';
  }

  Future<void> _reload() async {
    if (_controller == null) return;
    setState(() => _error = null);
    await _controller!.reload();
  }

  @override
  Widget build(BuildContext context) {
    final tc = ref.watch(themeColors);
    final accent = ref.watch(brandColor);

    return Scaffold(
      backgroundColor: tc.surface,
      appBar: AppBar(
        title: Text(
          _title,
          style: TextStyle(color: tc.textPrimary, fontSize: 17),
        ),
        centerTitle: true,
        backgroundColor: tc.appBar,
        elevation: 0,
        leading: IconButton(
          icon: Icon(Icons.arrow_back, color: tc.textPrimary),
          onPressed: () => context.pop(),
        ),
      ),
      body: _buildBody(tc, accent),
    );
  }

  Widget _buildBody(ThemeColors tc, Color accent) {
    if (kIsWeb) {
      return _MessageView(
        tc: tc,
        accent: accent,
        icon: Icons.open_in_browser,
        message: 'Web 端暂不支持内嵌页面查看',
        hint: '请在手机 App 中打开此页面',
      );
    }
    if (widget.source.isEmpty) {
      return _MessageView(
        tc: tc,
        accent: accent,
        icon: Icons.error_outline,
        message: '页面地址为空',
        hint: '请返回重试',
      );
    }
    return Stack(
      children: [
        WebViewWidget(controller: _controller!),
        // 加载中：进度条 + 占位
        if (!_loaded && _error == null)
          _LoadingView(tc: tc, accent: accent, progress: _progress),
        if (_error != null)
          _MessageView(
            tc: tc,
            accent: accent,
            icon: Icons.cloud_off,
            message: '页面加载失败',
            hint: _error!,
            actionLabel: '点击重试',
            onAction: _reload,
          ),
      ],
    );
  }
}

/// 加载中视图：顶部线性进度条 + 居中占位。
class _LoadingView extends StatelessWidget {
  final ThemeColors tc;
  final Color accent;
  final int progress;

  const _LoadingView({
    required this.tc,
    required this.accent,
    required this.progress,
  });

  @override
  Widget build(BuildContext context) {
    return Stack(
      children: [
        Container(color: tc.surface),
        // 顶部进度条
        if (progress > 0)
          Positioned(
            top: 0,
            left: 0,
            right: 0,
            child: LinearProgressIndicator(
              value: progress / 100,
              minHeight: 2,
              backgroundColor: Colors.transparent,
              valueColor: AlwaysStoppedAnimation(accent),
            ),
          ),
        Center(
          child: SizedBox(
            width: 22,
            height: 22,
            child: CircularProgressIndicator(
              strokeWidth: 2,
              color: accent,
            ),
          ),
        ),
      ],
    );
  }
}

/// 通用提示视图（web 降级 / 错误 / 空地址）。
class _MessageView extends StatelessWidget {
  final ThemeColors tc;
  final Color accent;
  final IconData icon;
  final String message;
  final String hint;
  final String? actionLabel;
  final VoidCallback? onAction;

  const _MessageView({
    required this.tc,
    required this.accent,
    required this.icon,
    required this.message,
    required this.hint,
    this.actionLabel,
    this.onAction,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      color: tc.surface,
      child: Center(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(icon, size: 40, color: tc.textTertiary),
            const SizedBox(height: 12),
            Text(
              message,
              style: TextStyle(fontSize: 15, color: tc.textSecondary),
            ),
            const SizedBox(height: 6),
            Text(
              hint,
              style: TextStyle(fontSize: 13, color: tc.textTertiary),
            ),
            if (actionLabel != null && onAction != null) ...[
              const SizedBox(height: 14),
              GestureDetector(
                onTap: onAction,
                child: Container(
                  padding:
                      const EdgeInsets.symmetric(horizontal: 18, vertical: 8),
                  decoration: BoxDecoration(
                    color: accent.withOpacity(0.12),
                    borderRadius: BorderRadius.circular(18),
                  ),
                  child: Text(
                    actionLabel!,
                    style: TextStyle(
                      fontSize: 13,
                      color: accent,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }
}
