import 'package:flutter/material.dart';
import 'package:flutter_kline/widget/k_chart_widget.dart';

import 'package:hotwave_app/src/features/stock_chart/adapters/kline_adapter.dart';
import 'package:hotwave_app/src/features/stock_chart/indicators/indicator_models.dart';
import 'package:hotwave_app/src/models/kline.dart';

class KlineChartWidget extends StatelessWidget {
  final List<KLinePoint> points;
  final StockSubIndicator indicator;
  final KLinePeriod period;
  final double height;

  const KlineChartWidget({
    super.key,
    required this.points,
    required this.period,
    this.indicator = StockSubIndicator.vol,
    this.height = 360,
  });

  @override
  Widget build(BuildContext context) {
    if (points.isEmpty) return _empty('暂无K线数据');
    final source = StockKlineAdapter.toDataSource(points, indicator: indicator);
    return SizedBox(
      height: height,
      child: KChartWidget(
        // 周期/数据切换时 widget.source 是新对象，库 _KChartWidgetState.didUpdateWidget
        // 会识别 source 变更并重建 controller/gesture（重新绑定新 source、重算卷轴），
        // 无需 key 重建 State。
        source: source,
        chartNum: 2,
        showDataNum: 160,
        overlayEntryLocationKey: null,
        onTapIndicator: (_) {},
      ),
    );
  }

  Widget _empty(String text) {
    return SizedBox(
      height: height,
      child: Center(
        child: Text(text, style: const TextStyle(color: Color(0xFF8B909A), fontSize: 13)),
      ),
    );
  }
}
