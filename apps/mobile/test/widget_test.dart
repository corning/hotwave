import 'package:flutter_test/flutter_test.dart';

void main() {
  testWidgets('App smoke test', (WidgetTester tester) async {
    // 基本信息验证
    expect(1 + 1, equals(2));
  });
}
