import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:tdesign_flutter/tdesign_flutter.dart';

import 'package:hotwave_app/src/store/connection/index.dart';
import 'package:hotwave_app/src/store/global/index.dart';
import 'package:hotwave_app/src/theme/td_theme.dart';
import 'package:hotwave_app/src/utils/http_util.dart';
import 'router/config.dart';

/// 应用根：单用户 + 设备配对模式。
/// 401（设备密钥失效/被解绑）→ 清本地配对并回到扫码配对页。
class App extends ConsumerStatefulWidget {
  final String theme;
  const App({super.key, required this.theme});

  @override
  ConsumerState<App> createState() => _AppState();
}

class _AppState extends ConsumerState<App> {
  bool _handlingExpired = false;

  @override
  void initState() {
    super.initState();
    HttpUtil.onAuthExpired = _handleAuthExpired;
  }

  @override
  void dispose() {
    HttpUtil.onAuthExpired = null;
    super.dispose();
  }

  void _handleAuthExpired() {
    if (_handlingExpired) return;
    _handlingExpired = true;
    _clearPairingAndGoConnect();
  }

  Future<void> _clearPairingAndGoConnect() async {
    await PairingStore.clear();
    if (!mounted) {
      _handlingExpired = false;
      return;
    }
    ref.read(connectionProvider.notifier).state =
        const ConnectionInfo(host: '', configured: false);
    // 推迟到当前帧结束后再导航，避免 build 期间触发路由跳转
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) {
        _handlingExpired = false;
        return;
      }
      routers.go('/connect');
      _handlingExpired = false;
    });
  }

  @override
  Widget build(BuildContext context) {
    TDTheme.needMultiTheme();
    String theTheme = ref.watch(themeMode);
    if (theTheme.isEmpty) theTheme = widget.theme;

    final themeData = TDThemeData.fromJson(theTheme, TDThemes.themeConfig) ??
        TDThemeData.fromJson('default', TDThemes.themeConfig) ??
        TDThemeData.defaultData();

    final tc = ref.watch(themeColors);

    return MaterialApp.router(
      routerConfig: routers,
      title: '热浪金融',
      theme: ThemeData.dark().copyWith(
        scaffoldBackgroundColor: tc.surface,
        cardColor: tc.card,
        appBarTheme: AppBarTheme(
          backgroundColor: tc.appBar,
          foregroundColor: tc.textPrimary,
          elevation: 0,
        ),
        bottomNavigationBarTheme: BottomNavigationBarThemeData(
          backgroundColor: tc.bottomNav,
          selectedItemColor: ref.watch(brandColor),
          unselectedItemColor: tc.textTertiary,
          type: BottomNavigationBarType.fixed,
        ),
        dividerColor: tc.divider,
        disabledColor: tc.disabled,
        textTheme: TextTheme(
          bodyLarge: TextStyle(color: tc.textPrimary),
          bodyMedium: TextStyle(color: tc.textPrimary),
          bodySmall: TextStyle(color: tc.textSecondary),
        ),
        extensions: [themeData],
      ),
      darkTheme: ThemeData.dark().copyWith(
        scaffoldBackgroundColor: tc.surface,
        cardColor: tc.card,
        appBarTheme: AppBarTheme(
          backgroundColor: tc.appBar,
          foregroundColor: tc.textPrimary,
          elevation: 0,
        ),
        bottomNavigationBarTheme: BottomNavigationBarThemeData(
          backgroundColor: tc.bottomNav,
          selectedItemColor: ref.watch(brandColor),
          unselectedItemColor: tc.textTertiary,
          type: BottomNavigationBarType.fixed,
        ),
        dividerColor: tc.divider,
        disabledColor: tc.disabled,
        textTheme: TextTheme(
          bodyLarge: TextStyle(color: tc.textPrimary),
          bodyMedium: TextStyle(color: tc.textPrimary),
          bodySmall: TextStyle(color: tc.textSecondary),
        ),
        extensions: [themeData],
      ),
      themeMode: ThemeMode.dark,
      debugShowCheckedModeBanner: false,
    );
  }
}
