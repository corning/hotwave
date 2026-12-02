import 'package:flutter_test/flutter_test.dart';
import 'package:hotwave_app/src/models/kline.dart';

void main() {
  test('KLinePeriod.apiValue 与服务端 period 参数映射一致', () {
    expect(KLinePeriod.minute.apiValue, '1d');
    expect(KLinePeriod.fiveDay.apiValue, '5d');
    expect(KLinePeriod.day.apiValue, 'day');
    expect(KLinePeriod.week.apiValue, 'week');
    expect(KLinePeriod.month.apiValue, 'month');
    expect(KLinePeriod.quarter.apiValue, 'quarter');
    expect(KLinePeriod.year.apiValue, 'year');
  });
}
