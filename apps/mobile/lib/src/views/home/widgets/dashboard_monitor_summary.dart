import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:hotwave_app/src/models/monitor_alert.dart';
import 'package:hotwave_app/src/services/monitor_service.dart';
import 'package:hotwave_app/src/store/global/index.dart';

/// 驾驶舱「实时监控」模块。
/// 展示：引擎状态、监控的股票/指数、监控设置（标的数 + 时段）、最近告警记录；
/// 点击进入完整监控页面 /monitor。
class DashboardMonitorSummaryCard extends ConsumerStatefulWidget {
  const DashboardMonitorSummaryCard({super.key});

  @override
  ConsumerState<DashboardMonitorSummaryCard> createState() =>
      _DashboardMonitorSummaryCardState();
}

class _DashboardMonitorSummaryCardState
    extends ConsumerState<DashboardMonitorSummaryCard> {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      ref.read(monitorServiceProvider.notifier).connect();
    });
  }

  @override
  Widget build(BuildContext context) {
    final tc = ref.watch(themeColors);
    final accent = ref.watch(brandColor);
    final monitor = ref.watch(monitorServiceProvider);

    final engineOk = monitor.connected && monitor.engineRunning;
    final stocks = monitor.monitoredItems.where((i) => i.type == 'stock').toList();
    final indices = monitor.monitoredItems.where((i) => i.type == 'index').toList();
    final recentAlerts = monitor.alerts.take(2).toList();

    return InkWell(
      onTap: () => context.push('/monitor'),
      borderRadius: BorderRadius.circular(16),
      child: Container(
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
          color: tc.card,
          borderRadius: BorderRadius.circular(16),
          boxShadow: [
            BoxShadow(
              color: Colors.black.withOpacity(0.05),
              blurRadius: 12,
              offset: const Offset(0, 4),
            ),
          ],
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            // 标题 + 引擎状态
            Row(
              children: [
                Text(
                  '实时监控',
                  style: TextStyle(
                    fontSize: 15,
                    fontWeight: FontWeight.w700,
                    color: tc.textPrimary,
                  ),
                ),
                const SizedBox(width: 8),
                _EngineTag(ok: engineOk, tc: tc),
                const Spacer(),
                Icon(Icons.chevron_right, size: 18, color: tc.textTertiary),
              ],
            ),
            const SizedBox(height: 14),
            // 监控设置概览：标的数 / 今日告警 / 交易时段
            Row(
              children: [
                _Stat(label: '监控标的', value: '${monitor.itemCount}', tc: tc),
                _Divider(tc: tc),
                _Stat(label: '今日告警', value: '${monitor.alertsToday}', tc: tc, valueColor: monitor.alertsToday > 0 ? tc.error : null),
                _Divider(tc: tc),
                _Stat(label: '交易时段', value: monitor.tradingSession, tc: tc),
              ],
            ),
            const SizedBox(height: 14),
            // 监控的指数
            if (indices.isNotEmpty) ...[
              _SectionLabel(text: '监控指数', tc: tc),
              const SizedBox(height: 6),
              Wrap(
                spacing: 8,
                runSpacing: 6,
                children: indices.map((i) => _Tag(
                  text: i.name ?? i.symbol,
                  color: accent,
                  tc: tc,
                )).toList(),
              ),
              const SizedBox(height: 12),
            ],
            // 监控的股票
            if (stocks.isNotEmpty) ...[
              _SectionLabel(text: '监控股票', tc: tc),
              const SizedBox(height: 6),
              Wrap(
                spacing: 8,
                runSpacing: 6,
                children: stocks.take(8).map((i) => _Tag(
                  text: i.name?.isNotEmpty == true ? '${i.name}' : i.symbol,
                  color: tc.textSecondary,
                  tc: tc,
                  plain: true,
                )).toList(),
              ),
              if (stocks.length > 8)
                Padding(
                  padding: const EdgeInsets.only(top: 6),
                  child: Text(
                    '等 ${stocks.length} 只股票',
                    style: TextStyle(fontSize: 11, color: tc.textTertiary),
                  ),
                ),
              const SizedBox(height: 12),
            ],
            // 最近告警记录
            _SectionLabel(text: '监控记录', tc: tc),
            const SizedBox(height: 6),
            if (recentAlerts.isEmpty)
              Text(
                '暂无告警',
                style: TextStyle(fontSize: 12, color: tc.textTertiary),
              )
            else
              Column(
                children: recentAlerts.map((a) => _AlertRow(alert: a, tc: tc)).toList(),
              ),
          ],
        ),
      ),
    );
  }
}

class _EngineTag extends StatelessWidget {
  final bool ok;
  final ThemeColors tc;
  const _EngineTag({required this.ok, required this.tc});

  @override
  Widget build(BuildContext context) {
    final color = ok ? tc.success : tc.error;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
      decoration: BoxDecoration(
        color: color.withOpacity(0.12),
        borderRadius: BorderRadius.circular(4),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Container(
            width: 6,
            height: 6,
            decoration: BoxDecoration(color: color, shape: BoxShape.circle),
          ),
          const SizedBox(width: 4),
          Text(
            ok ? '引擎运行中' : (ok ? '' : '引擎离线'),
            style: TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: color),
          ),
        ],
      ),
    );
  }
}

class _Stat extends StatelessWidget {
  final String label;
  final String value;
  final ThemeColors tc;
  final Color? valueColor;
  const _Stat({required this.label, required this.value, required this.tc, this.valueColor});

  @override
  Widget build(BuildContext context) {
    return Expanded(
      child: Column(
        children: [
          Text(
            value,
            style: TextStyle(
              fontSize: 18,
              fontWeight: FontWeight.w700,
              color: valueColor ?? tc.textPrimary,
            ),
          ),
          const SizedBox(height: 3),
          Text(
            label,
            style: TextStyle(fontSize: 11, color: tc.textTertiary),
          ),
        ],
      ),
    );
  }
}

class _Divider extends StatelessWidget {
  final ThemeColors tc;
  const _Divider({required this.tc});
  @override
  Widget build(BuildContext context) {
    return Container(width: 0.5, height: 28, color: tc.divider);
  }
}

class _SectionLabel extends StatelessWidget {
  final String text;
  final ThemeColors tc;
  const _SectionLabel({required this.text, required this.tc});
  @override
  Widget build(BuildContext context) {
    return Text(
      text,
      style: TextStyle(
        fontSize: 12,
        fontWeight: FontWeight.w600,
        color: tc.textTertiary,
      ),
    );
  }
}

class _Tag extends StatelessWidget {
  final String text;
  final Color color;
  final ThemeColors tc;
  final bool plain;
  const _Tag({required this.text, required this.color, required this.tc, this.plain = false});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 4),
      decoration: BoxDecoration(
        color: plain ? tc.surface : color.withOpacity(0.12),
        borderRadius: BorderRadius.circular(6),
        border: Border.all(color: plain ? tc.divider : Colors.transparent, width: 0.5),
      ),
      child: Text(
        text,
        style: TextStyle(
          fontSize: 12,
          fontWeight: FontWeight.w500,
          color: plain ? tc.textSecondary : color,
        ),
        maxLines: 1,
        overflow: TextOverflow.ellipsis,
      ),
    );
  }
}

class _AlertRow extends StatelessWidget {
  final MonitorAlert alert;
  final ThemeColors tc;
  const _AlertRow({required this.alert, required this.tc});

  @override
  Widget build(BuildContext context) {
    final levelColor = switch (alert.level) {
      'critical' => tc.error,
      'warning' => tc.warning,
      _ => const Color(0xFF0052D9),
    };
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 5),
      child: Row(
        children: [
          Container(
            width: 6,
            height: 6,
            decoration: BoxDecoration(color: levelColor, shape: BoxShape.circle),
          ),
          const SizedBox(width: 8),
          Expanded(
            child: Text(
              alert.message?.isNotEmpty == true
                  ? alert.message!
                  : alert.symbolDisplay,
              style: TextStyle(fontSize: 13, color: tc.textPrimary),
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
            ),
          ),
          const SizedBox(width: 8),
          Text(
            alert.timeStr,
            style: TextStyle(fontSize: 11, color: tc.textTertiary),
          ),
        ],
      ),
    );
  }
}
