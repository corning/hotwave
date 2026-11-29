/// A 股交易时段判断。
///
/// 交易时间：周一至周五 09:30-11:30、13:00-15:00（北京时间）。
/// 用于股票详情页定时轮询——仅在交易时段内每 2 秒拉取行情/分时/K线。
bool isTradingTime() {
  final now = DateTime.now();
  if (now.weekday == DateTime.saturday || now.weekday == DateTime.sunday) {
    return false;
  }
  final t = now.hour * 100 + now.minute;
  return (t >= 930 && t < 1130) || (t >= 1300 && t < 1500);
}
