import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import 'package:hotwave_app/src/store/connection/index.dart';
import 'package:hotwave_app/src/store/global/index.dart';

/// 启动页：本地品牌动画 → 按配对状态进入首页或扫码配对页。
/// 不再请求任何服务端启动配置（单用户独立端无后台）。
class SplashScreen extends ConsumerStatefulWidget {
  const SplashScreen({super.key});

  @override
  ConsumerState<SplashScreen> createState() => _SplashScreenState();
}

class _SplashScreenState extends ConsumerState<SplashScreen> {
  Timer? _timer;

  @override
  void initState() {
    super.initState();
    _timer = Timer(const Duration(milliseconds: 1200), () {
      if (!mounted) return;
      context.go(PairingStore.paired ? '/home' : '/connect');
    });
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final tc = ref.watch(themeColors);
    final accent = ref.watch(brandColor);

    return Scaffold(
      backgroundColor: tc.surface,
      body: Center(
        child: TweenAnimationBuilder<double>(
          tween: Tween(begin: 0.0, end: 1.0),
          duration: const Duration(milliseconds: 900),
          curve: Curves.easeOutCubic,
          builder: (context, t, child) => Opacity(
            opacity: t,
            child: Transform.scale(scale: 0.92 + 0.08 * t, child: child),
          ),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Container(
                width: 76,
                height: 76,
                decoration: BoxDecoration(
                  color: accent.withOpacity(0.14),
                  shape: BoxShape.circle,
                ),
                child: Icon(Icons.bolt_rounded, size: 40, color: accent),
              ),
              const SizedBox(height: 18),
              Text(
                '热浪金融',
                style: TextStyle(
                  fontSize: 22,
                  fontWeight: FontWeight.w700,
                  letterSpacing: 2,
                  color: tc.textPrimary,
                ),
              ),
              const SizedBox(height: 8),
              Text(
                'A 股 AI 交易终端',
                style: TextStyle(fontSize: 12, color: tc.textTertiary),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
