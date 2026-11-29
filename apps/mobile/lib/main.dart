import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:hotwave_app/src/app.dart';
import 'package:hotwave_app/src/store/global/index.dart';
import 'package:hotwave_app/src/utils/http_util.dart';
import 'package:hotwave_app/src/store/connection/index.dart';

void main() async {
  WidgetsFlutterBinding.ensureInitialized();
  // 先加载配对配置（host + 设备密钥），再初始化网络层
  await PairingStore.load();
  await HttpUtil.init();
  final savedTheme = await getThemeMode();
  runApp(
    ProviderScope(
      overrides: [
        themeMode.overrideWith((ref) => savedTheme),
      ],
      child: App(theme: savedTheme),
    ),
  );
  SystemChrome.setSystemUIOverlayStyle(
    const SystemUiOverlayStyle(
      statusBarColor: Colors.transparent,
      systemNavigationBarColor: Colors.transparent,
      systemNavigationBarDividerColor: Colors.transparent,
    ),
  );
}
