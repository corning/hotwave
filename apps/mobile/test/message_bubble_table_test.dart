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

    final horizontalScroller = find.byWidgetPredicate(
      (w) => w is SingleChildScrollView && w.scrollDirection == Axis.horizontal,
    );
    expect(horizontalScroller, findsOneWidget, reason: 'Markdown 表格应可横向滚动');

    // 外层容器固定绘制左右边框，滚动时始终可见
    final containers = tester.widgetList<Container>(find.byType(Container));
    final hasOuterFrame = containers.any((c) {
      final decoration = c.decoration;
      if (decoration is! BoxDecoration) return false;
      final border = decoration.border;
      return border is Border &&
          border.left.width > 0 &&
          border.right.width > 0 &&
          border.left.style != BorderStyle.none &&
          border.right.style != BorderStyle.none;
    });
    expect(hasOuterFrame, isTrue, reason: '表格外层容器应绘制左右边框');

    // 内层 Table 不再绘制最左/最右边框，避免重复线条与滚动时被裁剪
    final table = tester.widget<Table>(find.byType(Table));
    final border = table.border as TableBorder;
    expect(border.left.style, BorderStyle.none);
    expect(border.left.width, 0);
    expect(border.right.style, BorderStyle.none);
    expect(border.right.width, 0);
    expect(border.verticalInside, isNotNull);
    expect(border.horizontalInside, isNotNull);
    expect(table.children.length, 2);
    expect(table.children.first.children.length, 8);
  });
}
