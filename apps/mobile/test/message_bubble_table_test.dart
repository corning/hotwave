import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:hotwave_app/src/models/message.dart';
import 'package:hotwave_app/src/views/home/widgets/message_bubble.dart';

void main() {
  testWidgets('Markdown 表格超宽时提供横向滚动', (WidgetTester tester) async {
    tester.view.physicalSize = const Size(390, 844);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    final header = '| ${List.generate(8, (c) => '列${c + 1}').join(' | ')} |';
    final divider = '|${List.generate(8, (_) => '---').join('|')}|';
    final row =
        '| ${List.generate(8, (c) => '内容比较长的单元格$c').join(' | ')} |';
    final markdown = '$header\n$divider\n$row';
    final message = Message(
      id: '1',
      content: markdown,
      role: 'assistant',
      agentId: 'test',
      timestamp: DateTime(2026, 1, 1),
    );

    await tester.pumpWidget(
      ProviderScope(
        child: MaterialApp(
          home: Scaffold(
            body: SingleChildScrollView(
              child: MessageBubble(message: message),
            ),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();

    final scrollables = tester.widgetList<SingleChildScrollView>(
      find.byType(SingleChildScrollView),
    );
    final horizontal = scrollables.where(
      (s) => s.scrollDirection == Axis.horizontal,
    );
    expect(
      horizontal.isNotEmpty,
      isTrue,
      reason: 'Markdown 表格应被包裹在横向 SingleChildScrollView 中',
    );
    expect(
      horizontal.first.padding?.horizontal ?? 0,
      greaterThan(0),
      reason: '横向滚动容器需保留水平内边距，避免左右外边框被裁剪',
    );
  });
}
