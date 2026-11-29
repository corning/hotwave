import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'package:hotwave_app/src/features/stock_chart/indicator_panel.dart';
import 'package:hotwave_app/src/store/global/index.dart';
import 'package:hotwave_app/src/features/stock_chart/indicators/indicator_models.dart';
import 'package:hotwave_app/src/features/stock_chart/kline_chart_widget.dart';
import 'package:hotwave_app/src/features/stock_chart/timeline_chart_widget.dart';
import 'package:hotwave_app/src/models/kline.dart';

class StockChartWidget extends ConsumerWidget {
  final KLinePeriod period;
  final List<KLinePoint> kline;
  final List<TimelinePoint> timeline;
  final double preClose;
  final StockSubIndicator indicator;
  final ValueChanged<StockSubIndicator> onIndicatorChanged;

  const StockChartWidget({
    super.key,
    required this.period,
    required this.kline,
    required this.timeline,
    required this.preClose,
    required this.indicator,
    required this.onIndicatorChanged,
  });

  bool get _isTimeline => period == KLinePeriod.minute || period == KLinePeriod.fiveDay;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final tc = ref.watch(themeColors);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        if (!_isTimeline) ...[
          IndicatorPanel(value: indicator, onChanged: onIndicatorChanged),
          const SizedBox(height: 8),
        ],
        DecoratedBox(
          decoration: BoxDecoration(
            color: tc.card,
            borderRadius: BorderRadius.circular(12),
          ),
          child: Padding(
            padding: const EdgeInsets.all(8),
            child: _isTimeline
                ? TimelineChartWidget(points: timeline, preClose: preClose, period: period)
                : KlineChartWidget(points: kline, indicator: indicator, period: period),
          ),
        ),
      ],
    );
  }
}
