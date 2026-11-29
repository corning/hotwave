import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:hotwave_app/src/store/global/index.dart';

/// 主题设置页 — 集中管理主题切换，从「我的」页入口进入。
///
/// 每个主题项展示名称 + 配色预览（页面背景/卡片/品牌色/主文字色），
/// 选中后即时生效并持久化到 SharedPreferences。
class ThemeSettingsPage extends ConsumerWidget {
  const ThemeSettingsPage({super.key});

  // 主题中文显示名
  static const themeTitles = {
    'light': '默认',
    'default': '天雅蓝',
    'red': '中国红',
    'green': '葡萄绿',
    'night': '子夜黑',
  };

  // 主题简介
  static const themeDesc = {
    'light': '白色背景 · 黑灰字体',
    'default': '深蓝背景 · 浅蓝字体',
    'red': '暗红背景 · 暖色字体',
    'green': '暗绿背景 · 浅绿字体',
    'night': '纯黑背景 · 护眼夜间',
  };

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final tc = ref.watch(themeColors);
    final accent = ref.watch(brandColor);
    final allThemes = ref.watch(themeList);
    final currentTheme = ref.watch(themeMode);

    return Scaffold(
      backgroundColor: tc.surface,
      appBar: AppBar(
        title: const Text('主题设置'),
        centerTitle: true,
        backgroundColor: tc.appBar,
        foregroundColor: tc.textPrimary,
        elevation: 0,
      ),
      body: ListView.separated(
        padding: const EdgeInsets.all(16),
        itemCount: allThemes.length,
        separatorBuilder: (_, __) => const SizedBox(height: 12),
        itemBuilder: (context, index) {
          final t = allThemes[index];
          final selected = currentTheme == t;
          return _ThemeCard(
            key: ValueKey(t),
            themeKey: t,
            title: themeTitles[t] ?? t,
            desc: themeDesc[t] ?? '',
            selected: selected,
            accent: accent,
            tc: tc,
            onTap: () {
              ref.read(themeMode.notifier).state = t;
              setThemeMode(t);
            },
          );
        },
      ),
    );
  }
}

class _ThemeCard extends StatelessWidget {
  final String themeKey;
  final String title;
  final String desc;
  final bool selected;
  final Color accent;
  final ThemeColors tc;
  final VoidCallback onTap;

  const _ThemeCard({
    super.key,
    required this.themeKey,
    required this.title,
    required this.desc,
    required this.selected,
    required this.accent,
    required this.tc,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(12),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
        decoration: BoxDecoration(
          color: tc.card,
          borderRadius: BorderRadius.circular(12),
          border: Border.all(
            color: selected ? accent : tc.divider,
            width: selected ? 1.5 : 0.5,
          ),
        ),
        child: Row(
          children: [
            // 配色预览
            _ThemePreview(themeKey: themeKey),
            const SizedBox(width: 14),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    title,
                    style: TextStyle(
                      fontSize: 16,
                      fontWeight: FontWeight.w600,
                      color: tc.textPrimary,
                    ),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    desc,
                    style: TextStyle(fontSize: 12, color: tc.textTertiary),
                  ),
                ],
              ),
            ),
            // 选中指示
            Container(
              width: 20,
              height: 20,
              decoration: BoxDecoration(
                shape: BoxShape.circle,
                border: Border.all(
                  color: selected ? accent : tc.textTertiary,
                  width: 2,
                ),
              ),
              child: selected
                  ? Center(
                      child: Container(
                        width: 10,
                        height: 10,
                        decoration: BoxDecoration(
                          color: accent,
                          shape: BoxShape.circle,
                        ),
                      ),
                    )
                  : null,
            ),
          ],
        ),
      ),
    );
  }
}

/// 主题配色预览：模拟一个迷你页面（背景 + 卡片 + 标题条 + 品牌点）。
class _ThemePreview extends StatelessWidget {
  final String themeKey;
  const _ThemePreview({required this.themeKey});

  @override
  Widget build(BuildContext context) {
    final p = _previewColors[themeKey] ?? _previewColors['light']!;
    return Container(
      width: 48,
      height: 48,
      decoration: BoxDecoration(
        color: p.surface,
        borderRadius: BorderRadius.circular(8),
        border: Border.all(color: const Color(0xFFE8E8E8), width: 0.5),
      ),
      padding: const EdgeInsets.all(6),
      child: Stack(
        children: [
          // 顶部标题条
          Align(
            alignment: Alignment.topLeft,
            child: Container(
              width: 18,
              height: 4,
              decoration: BoxDecoration(
                color: p.textPrimary,
                borderRadius: BorderRadius.circular(2),
              ),
            ),
          ),
          // 卡片
          Align(
            alignment: Alignment.bottomLeft,
            child: Container(
              width: 22,
              height: 12,
              decoration: BoxDecoration(
                color: p.card,
                borderRadius: BorderRadius.circular(2),
                border: Border.all(color: p.divider, width: 0.5),
              ),
            ),
          ),
          // 品牌色点
          Align(
            alignment: Alignment.bottomRight,
            child: Container(
              width: 8,
              height: 8,
              decoration: BoxDecoration(
                color: p.brand,
                shape: BoxShape.circle,
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _PreviewColors {
  final Color surface;
  final Color card;
  final Color textPrimary;
  final Color divider;
  final Color brand;
  const _PreviewColors(this.surface, this.card, this.textPrimary, this.divider, this.brand);
}

const _previewColors = <String, _PreviewColors>{
  'light': _PreviewColors(Color(0xFFFFFFFF), Color(0xFFF5F7FA), Color(0xFF1A1A1A), Color(0xFFE8E8E8), Color(0xFF0052D9)),
  'default': _PreviewColors(Color(0xFF1C2648), Color(0xFF2A3A60), Color(0xFFFFFFFF), Color(0xFF354070), Color(0xFF618DFF)),
  'red': _PreviewColors(Color(0xFF1A1010), Color(0xFF301A1A), Color(0xFFFFF8F8), Color(0xFF402020), Color(0xFFE34D59)),
  'green': _PreviewColors(Color(0xFF102C1E), Color(0xFF1E4230), Color(0xFFF0FFF2), Color(0xFF2A4A30), Color(0xFF2BA471)),
  'night': _PreviewColors(Color(0xFF0C0C14), Color(0xFF1A1A28), Color(0xFFF0F0FF), Color(0xFF282838), Color(0xFF7C8FFF)),
};
