import 'package:flutter/material.dart';
import 'package:hotwave_app/src/features/stock_chart/indicators/indicator_models.dart';

class IndicatorPanel extends StatelessWidget {
  final StockSubIndicator value;
  final ValueChanged<StockSubIndicator> onChanged;

  const IndicatorPanel({super.key, required this.value, required this.onChanged});

  @override
  Widget build(BuildContext context) {
    return Row(
      children: StockSubIndicator.values.map((indicator) {
        final selected = indicator == value;
        return Padding(
          padding: const EdgeInsets.only(right: 8),
          child: GestureDetector(
            onTap: () => onChanged(indicator),
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
              decoration: BoxDecoration(
                color: selected ? const Color(0xFFE34D59) : const Color(0xFF22252D),
                borderRadius: BorderRadius.circular(14),
              ),
              child: Text(
                indicator.label,
                style: TextStyle(
                  color: selected ? Colors.white : const Color(0xFFB6BBC6),
                  fontSize: 12,
                  fontWeight: selected ? FontWeight.w600 : FontWeight.normal,
                ),
              ),
            ),
          ),
        );
      }).toList(),
    );
  }
}
