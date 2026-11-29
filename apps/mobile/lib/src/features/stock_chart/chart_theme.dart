import 'package:flutter/material.dart';

class StockChartTheme {
  final Color background;
  final Color grid;
  final Color text;
  final Color up;
  final Color down;
  final Color line;

  const StockChartTheme({
    this.background = const Color(0xFF111318),
    this.grid = const Color(0xFF252A33),
    this.text = const Color(0xFFB6BBC6),
    this.up = const Color(0xFFE34D59),
    this.down = const Color(0xFF00A870),
    this.line = const Color(0xFFF5BA18),
  });
}
