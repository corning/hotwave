import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:tdesign_flutter/tdesign_flutter.dart';

import 'package:hotwave_app/src/config/api.dart';
import 'package:hotwave_app/src/config/url.dart';
import 'package:hotwave_app/src/services/trade_service.dart';
import 'package:hotwave_app/src/store/account/index.dart';
import 'package:hotwave_app/src/store/connection/index.dart';
import 'package:hotwave_app/src/store/global/index.dart';

class UserInfoPage extends ConsumerStatefulWidget {
  const UserInfoPage({super.key});

  @override
  ConsumerState<UserInfoPage> createState() => _UserInfoPageState();
}

class _UserInfoPageState extends ConsumerState<UserInfoPage> {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      ref.read(accountProvider.notifier).init();
    });
  }

  Future<void> _unpair() async {
    final accent = ref.read(brandColor);
    final tc = ref.read(themeColors);
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        backgroundColor: tc.card,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
        title: Text(
          '解除配对',
          style: TextStyle(color: tc.textPrimary, fontSize: 18),
        ),
        content: Text(
          '解除后本机将无法访问该 Agent，需重新扫码配对。确定继续？',
          style: TextStyle(color: tc.textSecondary, fontSize: 15),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(context).pop(false),
            child: Text('取消', style: TextStyle(color: tc.textTertiary)),
          ),
          TextButton(
            onPressed: () => Navigator.of(context).pop(true),
            child: Text('解除', style: TextStyle(color: accent)),
          ),
        ],
      ),
    );
    if (confirmed == true && mounted) {
      final error = await PairingStore.unpair();
      if (!mounted) return;
      if (error != null) {
        TDToast.showText('解绑失败：$error', context: context);
        return;
      }
      context.go('/connect');
    }
  }

  /// 当前主题中文名（与 ThemeSettingsPage.themeTitles 保持一致）
  static const _themeTitles = {
    'light': '默认',
    'default': '天雅蓝',
    'red': '中国红',
    'green': '葡萄绿',
    'night': '子夜黑',
  };

  static String _currentThemeTitle(String mode) => _themeTitles[mode] ?? mode;

  @override
  Widget build(BuildContext context) {
    final accent = ref.watch(brandColor);
    final tc = ref.watch(themeColors);

    final host = Api.host;

    return Scaffold(
      backgroundColor: tc.surface,
      body: SafeArea(
              top: true,
              child: ListView(
                padding: const EdgeInsets.fromLTRB(16, 14, 16, 32),
                children: [
                  // 配对信息（设备 + 主机）
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 16),
                    decoration: BoxDecoration(
                      color: tc.card,
                      borderRadius: BorderRadius.circular(12),
                    ),
                    child: Row(
                      children: [
                        Container(
                          width: 56,
                          height: 56,
                          decoration: BoxDecoration(
                            color: accent.withOpacity(0.14),
                            shape: BoxShape.circle,
                          ),
                          child: Icon(Icons.smartphone, color: accent, size: 28),
                        ),
                        const SizedBox(width: 16),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                PairingStore.deviceName ?? '已配对设备',
                                style: TextStyle(
                                  fontSize: 17,
                                  fontWeight: FontWeight.bold,
                                  color: tc.textPrimary,
                                ),
                              ),
                              const SizedBox(height: 4),
                              Text(
                                host,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: TextStyle(fontSize: 12, color: tc.textTertiary),
                              ),
                            ],
                          ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 12),
                  // 资产概览卡片
                  _AccountSummaryCard(),
                  const SizedBox(height: 12),
                  // 执行日志入口
                  _buildEntryTile(
                    context,
                    icon: Icons.format_list_bulleted,
                    title: '执行日志',
                    subtitle: '查看 AI 交易与决策执行记录',
                    onTap: () => context.push('/execution-logs'),
                  ),
                  const SizedBox(height: 12),
                  // 交易记录入口
                  _buildEntryTile(
                    context,
                    icon: Icons.show_chart,
                    title: '交易记录与分析',
                    subtitle: '模拟盘/实盘成交明细与收益分析',
                    onTap: () => context.push('/trades'),
                  ),

                  const SizedBox(height: 12),
                  // 主题设置入口
                  _buildEntryTile(
                    context,
                    icon: Icons.palette_outlined,
                    title: '主题设置',
                    trailing: Text(
                      _currentThemeTitle(ref.watch(themeMode)),
                      style: TextStyle(color: tc.textTertiary, fontSize: 13),
                    ),
                    onTap: () => context.push('/settings/theme'),
                  ),
                  const SizedBox(height: 12),
                  // Agent 控制台入口（P2：状态 / 中断 / 重启）
                  _buildEntryTile(
                    context,
                    icon: Icons.smart_toy_outlined,
                    title: 'Agent 控制台',
                    subtitle: '运行状态、中断当前任务、重启 Agent',
                    onTap: () => context.push('/agent'),
                  ),
                  const SizedBox(height: 12),
                  // 审批中心入口
                  _buildEntryTile(
                    context,
                    icon: Icons.verified_user_outlined,
                    title: '审批中心',
                    subtitle: '敏感工具执行前的远程审批',
                    onTap: () => context.push('/approvals'),
                  ),
                  const SizedBox(height: 12),
                  // 连接设置入口（私有部署：主机地址/Tailscale 域名）
                  _buildEntryTile(
                    context,
                    icon: Icons.dns_outlined,
                    title: '连接设置',
                    subtitle: Api.configured ? Api.host : '未配置主机地址',
                    onTap: () => context.push('/connect'),
                  ),

                  const SizedBox(height: 12),
                  // 帮助及常见问题入口（WebView 打开生产在线 H5，注入 HPBridge）
                  _buildEntryTile(
                    context,
                    icon: Icons.help_outline,
                    title: '帮助及常见问题',
                    subtitle: '查看使用说明与常见问题解答',
                    onTap: () => context.push(
                        '/webview?title=${Uri.encodeComponent('帮助及常见问题')}&source=${Uri.encodeComponent(AppUrls.help)}'),
                  ),
                  const SizedBox(height: 12),
                  // 关于入口（生产在线 H5：版本/协议/隐私/版权 + 检查更新经 HPBridge 委托原生）
                  _buildEntryTile(
                    context,
                    icon: Icons.info_outline,
                    title: '关于热浪金融',
                    subtitle: '版本信息、服务协议、隐私政策',
                    onTap: () => context.push(
                        '/webview?title=${Uri.encodeComponent('关于热浪金融')}&source=${Uri.encodeComponent(AppUrls.about)}'),
                  ),
                  const SizedBox(height: 32),
                  // Logout button
                  Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 16),
                    child: SizedBox(
                      width: double.infinity,
                      height: 48,
                      child: ElevatedButton(
                        onPressed: _unpair,
                        style: ElevatedButton.styleFrom(
                          backgroundColor: accent,
                          foregroundColor: Colors.white,
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(8),
                          ),
                        ),
                        child:
                            const Text('解除配对', style: TextStyle(fontSize: 16)),
                      ),
                    ),
                  ),
                  const SizedBox(height: 32),
                ],
              ),
            ),
    );
  }

  Widget _buildEntryTile(
    BuildContext context, {
    required IconData icon,
    required String title,
    String? subtitle,
    Widget? trailing,
    required VoidCallback onTap,
  }) {
    final tc = ref.watch(themeColors);
    final accent = ref.watch(brandColor);
    return Container(
      decoration: BoxDecoration(
        color: tc.card,
        borderRadius: BorderRadius.circular(12),
      ),
      clipBehavior: Clip.antiAlias,
      child: ListTile(
        leading: Icon(icon, color: accent),
        title: Text(
          title,
          style: TextStyle(
            color: tc.textPrimary,
            fontSize: 15,
            fontWeight: FontWeight.w500,
          ),
        ),
        subtitle: subtitle != null
            ? Text(
                subtitle,
                style: TextStyle(color: tc.textTertiary, fontSize: 12),
              )
            : null,
        trailing: trailing ?? Icon(Icons.chevron_right, color: tc.textTertiary),
        onTap: onTap,
      ),
    );
  }
}

/// 资产概览卡片：账户切换 + 资产三件套 + 交易模式切换。
class _AccountSummaryCard extends ConsumerStatefulWidget {
  @override
  ConsumerState<_AccountSummaryCard> createState() =>
      _AccountSummaryCardState();
}

class _AccountSummaryCardState extends ConsumerState<_AccountSummaryCard>
    with SingleTickerProviderStateMixin {
  late TabController _tabController;
  /// hotwave 实盘是否就绪（null=查询中）。仅「真实账户」清仓依赖此项。
  bool? _liveReady;

  @override
  void initState() {
    super.initState();
    _tabController = TabController(length: 2, vsync: this);
    _tabController.addListener(_onTabChanged);
    _loadLiveStatus();
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final mode = ref.read(accountProvider).mode;
    final index = mode == 'live' ? 1 : 0;
    if (_tabController.index != index && !_tabController.indexIsChanging) {
      _tabController.index = index;
    }
  }

  @override
  void dispose() {
    _tabController.removeListener(_onTabChanged);
    _tabController.dispose();
    super.dispose();
  }

  void _onTabChanged() {
    if (_tabController.indexIsChanging) return;
    final mode = _tabController.index == 1 ? 'live' : 'paper';
    final current = ref.read(accountProvider).mode;
    if (mode != current) {
      ref.read(accountProvider.notifier).switchMode(mode);
    }
  }

  /// 拉取 hotwave 实盘就绪状态（TRADE_MODE + LIVE_TRADE_ENABLED）。
  /// hotwave 配置固定，启动时拉一次即可。
  Future<void> _loadLiveStatus() async {
    try {
      final status = await TradeService.fetchTraderStatus();
      if (!mounted) return;
      setState(() => _liveReady = status['liveReady'] == true);
    } catch (_) {
      if (!mounted) return;
      setState(() => _liveReady = false);
    }
  }

  /// 清仓是否可点击：模拟账户始终可用；真实账户需 hotwave 实盘就绪。
  bool _canLiquidate(String mode) => mode != 'live' || _liveReady == true;

  Future<void> _liquidate() async {
    final mode = ref.read(accountProvider).mode;
    final isLive = mode == 'live';
    final accountLabel = isLive ? '真实账户' : '模拟账户';
    final tc = ref.read(themeColors);

    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => TDAlertDialog(
        backgroundColor: tc.card,
        title: '一键清仓',
        titleColor: tc.textPrimary,
        contentWidget: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(
              '确认卖出当前【$accountLabel】的所有持仓？',
              style: TextStyle(color: tc.textSecondary, fontSize: 16, height: 1.5),
              textAlign: TextAlign.center,
            ),
            if (isLive) ...[
              const SizedBox(height: 10),
              Text(
                '⚠️ 此操作将提交真实委托，立即成交且不可撤销！',
                style: TextStyle(color: tc.error, fontSize: 13),
                textAlign: TextAlign.center,
              ),
            ],
          ],
        ),
        leftBtn: TDDialogButtonOptions(
          title: '取消',
          theme: TDButtonTheme.light,
          action: () => Navigator.pop(ctx, false),
        ),
        rightBtn: TDDialogButtonOptions(
          title: '确认',
          theme: isLive ? TDButtonTheme.danger : TDButtonTheme.primary,
          action: () => Navigator.pop(ctx, true),
        ),
      ),
    );
    if (confirmed != true) return;

    try {
      final result = await TradeService.liquidate(mode);
      if (!mounted) return;
      if (isLive) {
        final submitted = (result['submitted'] as num?)?.toInt() ?? 0;
        final failed = (result['failed'] as List?)?.length ?? 0;
        TDToast.showText(
          '已提交 $submitted 只清仓委托（待成交确认）${failed > 0 ? '，失败 $failed 只' : ''}',
          context: context,
        );
      } else {
        final liquidated = (result['liquidated'] as List?) ?? [];
        final skipped = (result['skipped'] as List?) ?? [];
        final totalPnl = (result['totalPnl'] as num?)?.toDouble() ?? 0.0;
        final soldCount = liquidated.length;
        final skippedCount = skipped.length;
        String msg;
        if (soldCount == 0 && skippedCount > 0) {
          msg = '无可卖持仓：$skippedCount 只今日买入（T+1，次日开盘可卖）';
        } else if (skippedCount > 0) {
          msg =
              '清仓完成 $soldCount 只，总盈亏 ${totalPnl >= 0 ? '+' : ''}${totalPnl.toStringAsFixed(2)}；$skippedCount 只今日买入跳过（T+1）';
        } else {
          msg =
              '清仓完成 $soldCount 只，总盈亏 ${totalPnl >= 0 ? '+' : ''}${totalPnl.toStringAsFixed(2)}';
        }
        TDToast.showText(msg, context: context);
      }
      ref.read(accountProvider.notifier).loadSummary();
    } catch (e) {
      if (!mounted) return;
      TDToast.showText('清仓失败: $e', context: context);
    }
  }

  @override
  Widget build(BuildContext context) {
    final tc = ref.watch(themeColors);
    final accent = ref.watch(brandColor);
    final state = ref.watch(accountProvider);
    final summary = state.summary;

    // 监听外部 mode 变化（如初始化/切换）同步 tab index
    final expectedIndex = state.mode == 'live' ? 1 : 0;
    if (_tabController.index != expectedIndex &&
        !_tabController.indexIsChanging) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) _tabController.index = expectedIndex;
      });
    }

    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: tc.card,
        borderRadius: BorderRadius.circular(12),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          // 账户类型 Tab（TDesign 胶囊）
          TDTabBar(
            tabs: const [
              TDTab(text: '模拟账户'),
              TDTab(text: '真实账户'),
            ],
            controller: _tabController,
            outlineType: TDTabBarOutlineType.capsule,
            showIndicator: false,
            dividerHeight: 0,
            height: 42,
            labelStyle:
                const TextStyle(fontSize: 13, fontWeight: FontWeight.w600),
            unselectedLabelStyle: const TextStyle(fontSize: 13),
            labelColor: Colors.white,
            unselectedLabelColor: tc.textSecondary,
            selectedBgColor: accent,
            unSelectedBgColor: tc.agentItemBg,
            backgroundColor: Colors.transparent,
          ),
          const SizedBox(height: 20),
          // 资产展示
          if (state.loading)
            SizedBox(
              height: 96,
              child: Center(
                child: SizedBox(
                  width: 20,
                  height: 20,
                  child:
                      CircularProgressIndicator(strokeWidth: 2, color: accent),
                ),
              ),
            )
          else if (summary == null)
            _AccountErrorView(
              tc: tc,
              accent: accent,
              error: state.error,
              onRetry: () => ref.read(accountProvider.notifier).loadSummary(),
            )
          else
            Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                // 总资产单独一行，大字体，小数更小
                _totalAssetsItem(tc, summary.totalAssets),
                const SizedBox(height: 16),
                // 可用资金 + 持仓市值共占一行
                Row(
                  children: [
                    Expanded(
                      child: _assetItem(tc, '可用资金', summary.availableFunds),
                    ),
                    Container(
                      width: 0.5,
                      height: 36,
                      color: tc.divider,
                    ),
                    Expanded(
                      child:
                          _assetItem(tc, '持仓市值', summary.positionMarketValue),
                    ),
                  ],
                ),
              ],
            ),
          const SizedBox(height: 16),
          Divider(height: 1, color: tc.divider),
          const SizedBox(height: 12),
          // 交易模式
          Row(
            children: [
              Icon(Icons.auto_mode, size: 18, color: tc.textSecondary),
              const SizedBox(width: 8),
              Text(
                '交易模式  ',
                style: TextStyle(
                  color: tc.textSecondary,
                  fontSize: 14,
                ),
              ),
              Text(
                'AI 全自动',
                style: TextStyle(
                  color: tc.success,
                  fontSize: 12,
                  fontWeight: FontWeight.w600,
                ),
              ),
            ],
          ),
          Padding(
            padding: const EdgeInsets.only(top: 8, left: 26),
            child: Text(
              'AI 将自动执行买入/卖出，无需人工确认',
              style: TextStyle(color: tc.textTertiary, fontSize: 12),
            ),
          ),
          const SizedBox(height: 12),
          // 实盘未就绪警告（仅真实账户）
          if (state.mode == 'live' && _liveReady != true)
            Container(
              width: double.infinity,
              margin: const EdgeInsets.only(bottom: 8),
              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 6),
              decoration: BoxDecoration(
                color: tc.warning.withOpacity(0.10),
                borderRadius: BorderRadius.circular(6),
              ),
              child: Row(
                children: [
                  Icon(Icons.warning_amber_rounded,
                      size: 14, color: tc.warning),
                  const SizedBox(width: 6),
                  Expanded(
                    child: Text(
                      _liveReady == null
                          ? '正在检查实盘状态...'
                          : '实盘未配置，真实账户清仓暂不可用',
                      style: TextStyle(color: tc.warning, fontSize: 11),
                    ),
                  ),
                ],
              ),
            ),
          SizedBox(
            width: double.infinity,
            height: 36,
            child: OutlinedButton(
              onPressed: _canLiquidate(state.mode) ? _liquidate : null,
              style: OutlinedButton.styleFrom(
                // 启用态：红主题；禁用态：禁用态必须用 disabled* 系列显式指定，
                // 否则 Material 在 onPressed=null 时用默认 38% 灰覆盖文字，导致看不清。
                foregroundColor: tc.error,
                disabledForegroundColor: tc.textSecondary,
                backgroundColor: tc.error.withOpacity(0.10),
                disabledBackgroundColor: tc.agentItemBg,
                side: BorderSide(
                  color: _canLiquidate(state.mode)
                      ? tc.error.withOpacity(0.25)
                      : tc.divider,
                ),
                shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(8)),
              ),
              child: Text(
                _canLiquidate(state.mode) ? '一键清仓' : '实盘未配置',
                style: const TextStyle(
                    fontSize: 13, fontWeight: FontWeight.w600),
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _totalAssetsItem(ThemeColors tc, double value) {
    final parts = _fmtMoney(value).split('.');
    final main = parts[0];
    final decimal = parts.length > 1 ? '.${parts[1]}' : '.00';
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          '总资产',
          style: TextStyle(
            color: tc.textTertiary,
            fontSize: 12,
          ),
        ),
        const SizedBox(height: 6),
        Row(
          crossAxisAlignment: CrossAxisAlignment.baseline,
          textBaseline: TextBaseline.alphabetic,
          children: [
            Text(
              '¥',
              style: TextStyle(
                color: tc.textPrimary,
                fontSize: 20,
                fontWeight: FontWeight.bold,
              ),
            ),
            Text(
              main,
              style: TextStyle(
                color: tc.textPrimary,
                fontSize: 28,
                fontWeight: FontWeight.bold,
              ),
            ),
            Text(
              decimal,
              style: TextStyle(
                color: tc.textPrimary,
                fontSize: 18,
                fontWeight: FontWeight.bold,
              ),
            ),
          ],
        ),
      ],
    );
  }

  Widget _assetItem(ThemeColors tc, String label, double value) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.center,
      children: [
        Text(
          '¥${_fmtMoney(value)}',
          style: TextStyle(
            color: tc.textPrimary,
            fontSize: 17,
            fontWeight: FontWeight.bold,
          ),
        ),
        const SizedBox(height: 4),
        Text(
          label,
          style: TextStyle(
            color: tc.textTertiary,
            fontSize: 12,
          ),
        ),
      ],
    );
  }

  String _fmtMoney(double v) {
    return v.toStringAsFixed(2);
  }
}

/// 资产加载失败视图：真实账户未配置/网关不可达时硬失败的可见反馈。
class _AccountErrorView extends StatelessWidget {
  final ThemeColors tc;
  final Color accent;
  final String? error;
  final VoidCallback onRetry;

  const _AccountErrorView({
    required this.tc,
    required this.accent,
    required this.error,
    required this.onRetry,
  });

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      height: 96,
      child: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Icon(Icons.error_outline, size: 22, color: tc.textTertiary),
          const SizedBox(height: 6),
          Text(
            '资产加载失败',
            style: TextStyle(fontSize: 13, color: tc.textSecondary),
          ),
          const SizedBox(height: 4),
          GestureDetector(
            onTap: onRetry,
            child: Text(
              '点击重试',
              style: TextStyle(fontSize: 12, color: accent),
            ),
          ),
        ],
      ),
    );
  }
}
