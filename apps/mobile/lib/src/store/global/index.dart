import 'dart:async';
import 'dart:ui';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:hotwave_app/src/utils/http_util.dart';

// ============================================================
// ThemeColors — 语义化主题配色
// ============================================================
class ThemeColors {
  final Color surface;         // 页面背景
  final Color card;            // 卡片/容器背景
  final Color appBar;          // AppBar 背景
  final Color bottomNav;       // 底部导航背景
  final Color textPrimary;     // 主文字色
  final Color textSecondary;   // 次要文字色
  final Color textTertiary;    // 辅助文字色
  final Color textHint;        // 提示文字色
  final Color divider;         // 分割线
  final Color disabled;        // 禁用/占位
  final Color success;         // 成功/涨
  final Color error;           // 错误/跌
  final Color warning;         // 警告
  final Color markdownCodeBg;  // Markdown 代码块背景
  final Color markdownBorder;  // Markdown 边框
  final Color agentItemBg;     // Agent 项未选中背景

  const ThemeColors({
    required this.surface,
    required this.card,
    required this.appBar,
    required this.bottomNav,
    required this.textPrimary,
    required this.textSecondary,
    required this.textTertiary,
    required this.textHint,
    required this.divider,
    required this.disabled,
    required this.success,
    required this.error,
    required this.warning,
    required this.markdownCodeBg,
    required this.markdownBorder,
    required this.agentItemBg,
  });
}

/// 主题配色定义
const _themePalettes = <String, ThemeColors>{
  // 默认（白色主题）：浅灰页面背景 + 纯白卡片，靠明度差区分层次
  'light': ThemeColors(
    surface: Color(0xFFF5F7FA),
    card: Color(0xFFFFFFFF),
    appBar: Color(0xFFFFFFFF),
    bottomNav: Color(0xFFFFFFFF),
    textPrimary: Color(0xFF1A1A1A),
    textSecondary: Color(0xFF595959),
    textTertiary: Color(0xFF8C8C8C),
    textHint: Color(0xFFBFBFBF),
    divider: Color(0xFFE8E8E8),
    disabled: Color(0xFFC5C5C5),
    success: Color(0xFF2BA471),
    error: Color(0xFFE34D59),
    warning: Color(0xFFED7B2F),
    markdownCodeBg: Color(0xFFF5F5F5),
    markdownBorder: Color(0xFFE8E8E8),
    agentItemBg: Color(0xFFEEF1F6),
  ),
  'default': ThemeColors(
    surface: Color(0xFF1C2648),
    card: Color(0xFF2A3A60),
    appBar: Color(0xFF131C38),
    bottomNav: Color(0xFF131C38),
    textPrimary: Color(0xFFFFFFFF),
    textSecondary: Color(0xFF8899CC),
    textTertiary: Color(0xFF5A6A9A),
    textHint: Color(0xFF4A5A78),
    divider: Color(0xFF354070),
    disabled: Color(0xFF444460),
    success: Color(0xFF2BA471),
    error: Color(0xFFE34D59),
    warning: Color(0xFFED7B2F),
    markdownCodeBg: Color(0xFF141E36),
    markdownBorder: Color(0xFF2C3A58),
    agentItemBg: Color(0xFF1E1E32),
  ),
  'red': ThemeColors(
    surface: Color(0xFF1A1010),
    card: Color(0xFF301A1A),
    appBar: Color(0xFF140808),
    bottomNav: Color(0xFF140808),
    textPrimary: Color(0xFFFFF8F8),
    textSecondary: Color(0xFFB89090),
    textTertiary: Color(0xFF886060),
    textHint: Color(0xFF684848),
    divider: Color(0xFF402020),
    disabled: Color(0xFF4A4A4A),
    success: Color(0xFF4CAF50),
    error: Color(0xFFE34D59),
    warning: Color(0xFFFF9800),
    markdownCodeBg: Color(0xFF140808),
    markdownBorder: Color(0xFF333333),
    agentItemBg: Color(0xFF2C2C2C),
  ),
  'green': ThemeColors(
    surface: Color(0xFF102C1E),
    card: Color(0xFF1E4230),
    appBar: Color(0xFF081C12),
    bottomNav: Color(0xFF081C12),
    textPrimary: Color(0xFFF0FFF2),
    textSecondary: Color(0xFF8DC08D),
    textTertiary: Color(0xFF5A8A5A),
    textHint: Color(0xFF3E6A3E),
    divider: Color(0xFF2A4A30),
    disabled: Color(0xFF344534),
    success: Color(0xFF2BA471),
    error: Color(0xFFE34D59),
    warning: Color(0xFFED7B2F),
    markdownCodeBg: Color(0xFF06180E),
    markdownBorder: Color(0xFF1A2E1E),
    agentItemBg: Color(0xFF1A2E1E),
  ),
  'night': ThemeColors(
    surface: Color(0xFF0C0C14),
    card: Color(0xFF1A1A28),
    appBar: Color(0xFF06060C),
    bottomNav: Color(0xFF06060C),
    textPrimary: Color(0xFFF0F0FF),
    textSecondary: Color(0xFF9A9AA8),
    textTertiary: Color(0xFF666678),
    textHint: Color(0xFF444454),
    divider: Color(0xFF282838),
    disabled: Color(0xFF3A3A3A),
    success: Color(0xFF4CAF50),
    error: Color(0xFFE34D59),
    warning: Color(0xFFFF9800),
    markdownCodeBg: Color(0xFF060610),
    markdownBorder: Color(0xFF222222),
    agentItemBg: Color(0xFF1A1A1A),
  ),
};

// 各主题对应的品牌色
const _brandColors = {
  'light': Color(0xFF0052D9),
  'red': Color(0xFFE34D59),
  'default': Color(0xFF618DFF),
  'green': Color(0xFF2BA471),
  'night': Color(0xFF7C8FFF),
};

/// 当前主题的完整配色，切换主题时自动变更
final themeColors = Provider<ThemeColors>((ref) {
  final theme = ref.watch(themeMode);
  return _themePalettes[theme] ?? _themePalettes['light']!;
});

/// 当前主题的品牌色，切换主题时自动变更
final brandColor = Provider<Color>((ref) {
  final theme = ref.watch(themeMode);
  return _brandColors[theme] ?? const Color(0xFF0052D9);
});

final themeMode = StateProvider<String>((ref) => 'light');

final themeList = StateProvider<List<String>>((ref) => ['light', 'default', 'red', 'green', 'night']);

final userToken = StateProvider<String?>((ref) => null);

final isLoggedIn = StateProvider<bool>((ref) => false);

Future<String> getThemeMode() async {
  SharedPreferences prefs = await SharedPreferences.getInstance();
  String? themeMode = prefs.getString('themeMode');
  return themeMode ?? 'light';
}

Future<bool> setThemeMode(String mode) async {
  SharedPreferences prefs = await SharedPreferences.getInstance();
  return await prefs.setString('themeMode', mode);
}

Future<String?> getToken() async {
  SharedPreferences prefs = await SharedPreferences.getInstance();
  return prefs.getString('USER_TOKEN');
}

Future<bool> setToken(String token) async {
  HttpUtil.updateToken(token);
  SharedPreferences prefs = await SharedPreferences.getInstance();
  return await prefs.setString('USER_TOKEN', token);
}

Future<bool> removeToken() async {
  HttpUtil.updateToken(null);
  SharedPreferences prefs = await SharedPreferences.getInstance();
  return await prefs.remove('USER_TOKEN');
}
