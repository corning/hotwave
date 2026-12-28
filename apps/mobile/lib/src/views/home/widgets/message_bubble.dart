import 'dart:convert';

import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_markdown/flutter_markdown.dart';
import 'package:markdown/markdown.dart' as md;
import 'package:go_router/go_router.dart';
import 'package:hotwave_app/src/models/message.dart';
import 'package:hotwave_app/src/store/global/index.dart';

class MessageBubble extends ConsumerWidget {
  final Message message;

  const MessageBubble({super.key, required this.message});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final isUser = message.role == 'user';
    final accent = ref.watch(brandColor);
    final tc = ref.watch(themeColors);
    final hasThinking = message.thinkingContent.isNotEmpty;
    final hasTools = message.toolHistory.isNotEmpty;

    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
      child: Row(
        mainAxisAlignment:
            isUser ? MainAxisAlignment.end : MainAxisAlignment.start,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Flexible(
            child: Container(
              constraints: BoxConstraints(
                  maxWidth: MediaQuery.of(context).size.width - 32),
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
              decoration: BoxDecoration(
                color: isUser ? accent : tc.card,
                borderRadius: BorderRadius.only(
                  topLeft: Radius.circular(isUser ? 16 : 0),
                  topRight: const Radius.circular(16),
                  bottomLeft: Radius.circular(isUser ? 16 : 4),
                  bottomRight: Radius.circular(isUser ? 4 : 16),
                ),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  // 思考/推理内容（可折叠，默认收起）
                  if (hasThinking) _buildThinkingSection(context, tc),
                  // 工具执行历史
                  if (hasTools) _buildToolHistory(context, accent, tc),
                  // 附件（图片缩略图 / 文件卡片）
                  if (message.attachments.isNotEmpty)
                    _buildAttachments(tc, isUser),
                  // Markdown 正文
                  _buildMarkdownBody(context, ref, message.content, tc,
                      isUser: isUser),
                  if (message.isStreaming)
                    Padding(
                      padding: const EdgeInsets.only(top: 4),
                      child: SizedBox(
                        width: 20,
                        height: 12,
                        child: Row(
                          mainAxisAlignment: MainAxisAlignment.spaceEvenly,
                          children: [
                            _dot(tc),
                            _dot(tc),
                            _dot(tc),
                          ],
                        ),
                      ),
                    ),
                  if (message.errorMessage != null)
                    Padding(
                      padding: const EdgeInsets.only(top: 4),
                      child: Text(
                        message.errorMessage!,
                        style: TextStyle(
                          fontSize: 12,
                          color: tc.error,
                        ),
                      ),
                    ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _dot(ThemeColors tc) {
    return Container(
      width: 4,
      height: 4,
      decoration: BoxDecoration(
        color: tc.textSecondary,
        shape: BoxShape.circle,
      ),
    );
  }

  Widget _buildAttachments(ThemeColors tc, bool isUser) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: Wrap(
        spacing: 6,
        runSpacing: 6,
        alignment: isUser ? WrapAlignment.end : WrapAlignment.start,
        children: message.attachments.map((a) {
          if (a.kind == 'image' && a.dataUrl != null) {
            try {
              final bytes = base64Decode(a.dataUrl!.split(',').last);
              return ClipRRect(
                borderRadius: BorderRadius.circular(8),
                child: Image.memory(
                  bytes,
                  width: 180,
                  height: 180,
                  fit: BoxFit.cover,
                  gaplessPlayback: true,
                ),
              );
            } catch (_) {
              /* 图片数据损坏时退化为文件卡片 */
            }
          }
          return Container(
            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 5),
            decoration: BoxDecoration(
              color:
                  isUser ? Colors.white.withOpacity(0.16) : tc.markdownCodeBg,
              borderRadius: BorderRadius.circular(8),
            ),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                Icon(
                  Icons.insert_drive_file_outlined,
                  size: 14,
                  color: isUser ? Colors.white70 : tc.textSecondary,
                ),
                const SizedBox(width: 4),
                ConstrainedBox(
                  constraints: const BoxConstraints(maxWidth: 160),
                  child: Text(
                    a.name,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      fontSize: 12,
                      color: isUser ? Colors.white : tc.textSecondary,
                    ),
                  ),
                ),
              ],
            ),
          );
        }).toList(),
      ),
    );
  }

  /// 可折叠的推理/思考内容区域
  Widget _buildThinkingSection(BuildContext context, ThemeColors tc) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: Container(
        decoration: BoxDecoration(
          color: tc.markdownCodeBg,
          borderRadius: BorderRadius.circular(8),
        ),
        child: Theme(
          data: Theme.of(context).copyWith(
            dividerColor: Colors.transparent,
            splashColor: Colors.transparent,
            highlightColor: Colors.transparent,
          ),
          child: ExpansionTile(
            tilePadding:
                const EdgeInsets.symmetric(horizontal: 10, vertical: 0),
            childrenPadding: const EdgeInsets.fromLTRB(10, 0, 10, 8),
            minTileHeight: 32,
            initiallyExpanded: false,
            iconColor: tc.textSecondary,
            collapsedIconColor: tc.textSecondary,
            leading: Icon(
              Icons.psychology_outlined,
              size: 16,
              color: tc.textSecondary,
            ),
            title: Text(
              '思考过程',
              style: TextStyle(
                fontSize: 12,
                color: tc.textSecondary,
              ),
            ),
            children: [
              Container(
                width: double.infinity,
                constraints: const BoxConstraints(maxHeight: 300),
                child: SingleChildScrollView(
                  child: Text(
                    message.thinkingContent,
                    style: TextStyle(
                      fontSize: 12,
                      color: tc.textSecondary,
                      fontFamily: 'monospace',
                      height: 1.5,
                    ),
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  /// 工具执行历史（紧凑行式列表）
  Widget _buildToolHistory(BuildContext context, Color accent, ThemeColors tc) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 6),
      child: Wrap(
        spacing: 6,
        runSpacing: 4,
        children: message.toolHistory.map((tool) {
          return _buildToolRow(tool, accent, tc);
        }).toList(),
      ),
    );
  }

  Widget _buildToolRow(ToolExecution tool, Color accent, ThemeColors tc) {
    IconData icon;
    Color iconColor;

    switch (tool.status) {
      case 'running':
        return Container(
          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
          decoration: BoxDecoration(
            color: accent.withOpacity(0.1),
            borderRadius: BorderRadius.circular(12),
            border: Border.all(color: accent.withOpacity(0.3)),
          ),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              SizedBox(
                width: 10,
                height: 10,
                child: CircularProgressIndicator(
                  strokeWidth: 1.5,
                  color: accent,
                ),
              ),
              const SizedBox(width: 4),
              Text(
                tool.toolName,
                style: TextStyle(
                  fontSize: 11,
                  color: accent,
                ),
              ),
            ],
          ),
        );
      case 'done':
        icon = Icons.check_circle;
        iconColor = tc.success;
        break;
      case 'error':
        icon = Icons.error;
        iconColor = tc.error;
        break;
      default:
        icon = Icons.help_outline;
        iconColor = tc.textSecondary;
    }

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(
        color: iconColor.withOpacity(0.1),
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: iconColor.withOpacity(0.3)),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 12, color: iconColor),
          const SizedBox(width: 4),
          Text(
            tool.toolName,
            style: TextStyle(
              fontSize: 11,
              color: iconColor,
            ),
          ),
        ],
      ),
    );
  }

  /// Using flutter_markdown for full Markdown rendering.
  /// Supports headings, bold, italic, code, lists, blockquotes, links, tables, etc.
  Widget _buildMarkdownBody(
      BuildContext context, WidgetRef ref, String text, ThemeColors tc,
      {bool isUser = false}) {
    if (text.isEmpty) return const SizedBox.shrink();
    final accent = ref.watch(brandColor);
    // 用户气泡为品牌色背景，文字需用白色保证对比度（浅主题下 textPrimary 是黑灰）
    final textColor = isUser ? Colors.white : tc.textPrimary;
    final secondaryTextColor = isUser ? Colors.white70 : tc.textSecondary;

    final styleSheet = MarkdownStyleSheet(
      p: TextStyle(fontSize: 15, color: textColor, height: 1.5),
      pPadding: EdgeInsets.zero,
      h1: TextStyle(
          fontSize: 22,
          fontWeight: FontWeight.bold,
          color: textColor,
          height: 1.4),
      h1Padding: EdgeInsets.zero,
      h2: TextStyle(
          fontSize: 19,
          fontWeight: FontWeight.bold,
          color: textColor,
          height: 1.4),
      h2Padding: EdgeInsets.zero,
      h3: TextStyle(
          fontSize: 17,
          fontWeight: FontWeight.bold,
          color: textColor,
          height: 1.4),
      h3Padding: EdgeInsets.zero,
      h4: TextStyle(
          fontSize: 16,
          fontWeight: FontWeight.bold,
          color: textColor,
          height: 1.4),
      h4Padding: EdgeInsets.zero,
      code: TextStyle(
        fontSize: 14,
        color: const Color(0xFFE6DB74),
        backgroundColor: tc.markdownCodeBg,
        fontFamily: 'monospace',
      ),
      codeblockDecoration: BoxDecoration(
        color: tc.markdownCodeBg,
        borderRadius: BorderRadius.circular(8),
      ),
      codeblockPadding: const EdgeInsets.all(8),
      blockquoteDecoration: BoxDecoration(
        color: tc.card,
        border: Border(left: BorderSide(color: accent, width: 3)),
      ),
      blockquotePadding: const EdgeInsets.fromLTRB(12, 4, 4, 4),
      listBullet: TextStyle(color: secondaryTextColor, fontSize: 15),
      listBulletPadding: const EdgeInsets.only(right: 8),
      listIndent: 24,
      strong: TextStyle(fontWeight: FontWeight.bold, color: textColor),
      em: TextStyle(fontStyle: FontStyle.italic, color: textColor),
      a: TextStyle(color: accent, decoration: TextDecoration.underline),
      horizontalRuleDecoration: BoxDecoration(
        border: Border(top: BorderSide(color: tc.divider)),
      ),
      blockSpacing: 8,
      // Table styling
      tableHead: TextStyle(
          fontWeight: FontWeight.bold, color: textColor, fontSize: 14),
      tableBody: TextStyle(color: textColor, fontSize: 14),
      tableBorder: TableBorder.all(color: tc.divider, width: 1),
      // 列宽按内容自适应，配合 flutter_markdown 内置的横向 SingleChildScrollView，
      // 多列或单元格内容较长时可左右滑动查看（否则 FlexColumnWidth 会把所有列压进屏幕宽度）。
      tableColumnWidth: const IntrinsicColumnWidth(),
      tableScrollbarThumbVisibility: true,
      // 横向滚动容器的内边距：给左右外边框留出空间，
      // 否则滚到最左/最右端时边框线会被 SingleChildScrollView 的裁剪边界切掉。
      tablePadding: const EdgeInsets.fromLTRB(2, 0, 2, 4),
      tableCellsPadding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
      // Delimiter styling
      del: TextStyle(
          decoration: TextDecoration.lineThrough, color: tc.textTertiary),
    );

    return SelectionArea(
      child: _buildMarkdownContent(
        context,
        text,
        styleSheet,
        textColor,
        tc,
        accent,
      ),
    );
  }

  /// 把 Markdown 拆成「普通 Markdown 片段」与「表格片段」，表格使用自定义渲染：
  /// 固定外层容器绘制左右边框，滚动区域内部只保留网格线，避免横向滚动时最左/最右边框被裁掉。
  Widget _buildMarkdownContent(
    BuildContext context,
    String text,
    MarkdownStyleSheet styleSheet,
    Color textColor,
    ThemeColors tc,
    Color accent,
  ) {
    Widget buildMarkdown(String data) => MarkdownBody(
          data: data,
          shrinkWrap: true,
          softLineBreak: true,
          styleSheet: styleSheet,
          onTapLink: (label, href, title) =>
              _handleLinkTap(context, label, href),
        );

    final segments = _splitMarkdownSegments(text);
    if (segments.length == 1 && segments.first is String) {
      return buildMarkdown(segments.first as String);
    }
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        for (final segment in segments)
          if (segment is String)
            buildMarkdown(segment)
          else if (segment is _MarkdownTableData)
            _MarkdownTableView(
              table: segment,
              tc: tc,
              textColor: textColor,
              accent: accent,
              onLinkTap: (label, href) => _handleLinkTap(context, label, href),
            ),
      ],
    );
  }

  /// 处理 markdown 链接点击：
  /// - `stock:<6位代码>` → 股票详情页
  /// - `index:<6位代码>` → 指数详情页（详情页按 isIndex 隐藏个股专属模块）
  /// - 其它（http/https）→ 暂不处理（避免引入 url_launcher 依赖）
  void _handleLinkTap(BuildContext context, String text, String? href) {
    if (href == null) return;
    if (href.startsWith('stock:')) {
      final code = href.substring(6).trim();
      if (code.isEmpty) return;
      context.push(
          '/stock/detail?symbol=${Uri.encodeComponent(code)}&name=${Uri.encodeComponent(text)}');
    } else if (href.startsWith('index:')) {
      final code = href.substring(6).trim();
      if (code.isEmpty) return;
      // 用 idx 前缀标识指数，后端 normalizeStockSymbol 据此解包为 sh/sz 指数代码
      context.push(
          '/stock/detail?symbol=${Uri.encodeComponent('idx$code')}&name=${Uri.encodeComponent(text)}');
    }
    // 普通外链 http(s) 不在此处理
  }
}

/// 解析后的 Markdown 表格数据
class _MarkdownTableData {
  final List<String> header;
  final List<List<String>> rows;
  final List<TextAlign> alignments;

  _MarkdownTableData(this.header, this.rows, this.alignments);
}

/// 表格外层容器固定绘制边框（滚动时左右边框始终可见），内部 Table 只保留内部网格线。
class _MarkdownTableView extends StatefulWidget {
  final _MarkdownTableData table;
  final ThemeColors tc;
  final Color textColor;
  final Color accent;
  final void Function(String text, String? href) onLinkTap;

  const _MarkdownTableView({
    required this.table,
    required this.tc,
    required this.textColor,
    required this.accent,
    required this.onLinkTap,
  });

  @override
  State<_MarkdownTableView> createState() => _MarkdownTableViewState();
}

class _MarkdownTableViewState extends State<_MarkdownTableView> {
  final ScrollController _scrollController = ScrollController();

  @override
  void dispose() {
    _scrollController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final table = widget.table;
    final tc = widget.tc;
    final columns = table.header.length;
    if (columns == 0) return const SizedBox.shrink();
    final borderSide = BorderSide(color: tc.divider, width: 1);
    final baseStyle = TextStyle(
      color: widget.textColor,
      fontSize: 13.5,
      height: 1.45,
    );
    final headerStyle = baseStyle.copyWith(fontWeight: FontWeight.bold);

    Widget buildCell(String text, TextStyle style, TextAlign align) {
      final spans = _buildInlineSpans(
        text,
        style,
        tc: tc,
        accent: widget.accent,
        onLinkTap: widget.onLinkTap,
      );
      return Padding(
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 6),
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 220),
          child: Text.rich(
            TextSpan(style: style, children: spans),
            textAlign: align,
            softWrap: true,
          ),
        ),
      );
    }

    final rows = <TableRow>[
      TableRow(
        children: List.generate(
          columns,
          (i) => buildCell(
            table.header[i],
            headerStyle,
            table.alignments[i],
          ),
        ),
      ),
      ...table.rows.map(
        (row) => TableRow(
          children: List.generate(
            columns,
            (i) => buildCell(
              i < row.length ? row[i] : '',
              baseStyle,
              table.alignments[i],
            ),
          ),
        ),
      ),
    ];

    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 6),
      child: Container(
        // 外层容器负责绘制外框：滚动表格内容时左右边框固定不动、始终可见
        decoration: BoxDecoration(
          border: Border.all(color: tc.divider, width: 1),
        ),
        child: Scrollbar(
          controller: _scrollController,
          thumbVisibility: true,
          child: SingleChildScrollView(
            controller: _scrollController,
            scrollDirection: Axis.horizontal,
            child: Table(
              defaultColumnWidth: const IntrinsicColumnWidth(),
              defaultVerticalAlignment: TableCellVerticalAlignment.middle,
              // 隐藏表格自身的外边框（左右/上下都由外层容器绘制），避免重复线条
              border: TableBorder(
                horizontalInside: borderSide,
                verticalInside: borderSide,
              ),
              children: rows,
            ),
          ),
        ),
      ),
    );
  }
}

/// 将 Markdown 文本拆分为普通片段与表格片段；跳过 fenced code block 内的内容。
List<Object> _splitMarkdownSegments(String text) {
  final lines = text.replaceAll('\r\n', '\n').split('\n');
  final segments = <Object>[];
  final buffer = <String>[];

  void flush() {
    final data = buffer.join('\n').trim();
    if (data.isNotEmpty) segments.add(data);
    buffer.clear();
  }

  var inFence = false;
  var i = 0;
  while (i < lines.length) {
    final line = lines[i];
    if (line.trimLeft().startsWith('```')) {
      inFence = !inFence;
      buffer.add(line);
      i++;
      continue;
    }
    if (!inFence &&
        line.contains('|') &&
        i + 1 < lines.length &&
        _isTableSeparator(lines[i + 1])) {
      final header = _splitTableRow(line);
      if (header.isNotEmpty) {
        final separator = lines[i + 1];
        final alignments = _parseTableAlignments(separator, header.length);
        final rows = <List<String>>[];
        i += 2;
        while (i < lines.length &&
            lines[i].trim().isNotEmpty &&
            lines[i].contains('|')) {
          rows.add(_splitTableRow(lines[i]));
          i++;
        }
        flush();
        segments.add(_MarkdownTableData(header, rows, alignments));
        continue;
      }
    }
    buffer.add(line);
    i++;
  }
  flush();
  return segments;
}

bool _isTableSeparator(String line) {
  final cells = _splitTableRow(line);
  if (cells.isEmpty) return false;
  final re = RegExp(r'^:?-{2,}:?$');
  return cells.every((cell) => re.hasMatch(cell.trim()));
}

List<TextAlign> _parseTableAlignments(String separator, int columns) {
  final cells = _splitTableRow(separator);
  final out = <TextAlign>[];
  for (var i = 0; i < columns; i++) {
    final text = i < cells.length ? cells[i].trim() : '';
    final left = text.startsWith(':');
    final right = text.endsWith(':');
    if (left && right) {
      out.add(TextAlign.center);
    } else if (right) {
      out.add(TextAlign.right);
    } else {
      out.add(TextAlign.left);
    }
  }
  return out;
}

List<String> _splitTableRow(String line) {
  var s = line.trim();
  if (s.startsWith('|')) s = s.substring(1);
  if (s.endsWith('|') && !s.endsWith(r'\|')) {
    s = s.substring(0, s.length - 1);
  }
  final cells = <String>[];
  final current = StringBuffer();
  var inCode = false;
  for (var i = 0; i < s.length; i++) {
    final ch = s[i];
    if (ch == '`') {
      inCode = !inCode;
      current.write(ch);
      continue;
    }
    if (ch == '|' && !inCode && (i == 0 || s[i - 1] != r'\')) {
      cells.add(current.toString().trim());
      current.clear();
      continue;
    }
    current.write(ch);
  }
  cells.add(current.toString().trim());
  return cells;
}

List<InlineSpan> _buildInlineSpans(
  String source,
  TextStyle baseStyle, {
  required ThemeColors tc,
  required Color accent,
  required void Function(String text, String? href) onLinkTap,
}) {
  final document = md.Document(extensionSet: md.ExtensionSet.gitHubFlavored);
  final nodes = document.parseInline(source);
  final spans = <InlineSpan>[];
  for (final node in nodes) {
    spans.addAll(_spansFromNode(
      node,
      baseStyle,
      tc: tc,
      accent: accent,
      onLinkTap: onLinkTap,
    ));
  }
  return spans;
}

List<InlineSpan> _spansFromNode(
  md.Node node,
  TextStyle style, {
  required ThemeColors tc,
  required Color accent,
  required void Function(String text, String? href) onLinkTap,
}) {
  if (node is md.Text) {
    return [TextSpan(text: node.text, style: style)];
  }
  if (node is! md.Element) return const [];

  final tag = node.tag;
  var nextStyle = style;
  TapGestureRecognizer? recognizer;
  switch (tag) {
    case 'strong':
      nextStyle = style.merge(const TextStyle(fontWeight: FontWeight.bold));
      break;
    case 'em':
      nextStyle = style.merge(const TextStyle(fontStyle: FontStyle.italic));
      break;
    case 'del':
      nextStyle =
          style.merge(const TextStyle(decoration: TextDecoration.lineThrough));
      break;
    case 'code':
      nextStyle = style.merge(TextStyle(
        fontFamily: 'monospace',
        fontSize: 13,
        backgroundColor: tc.markdownCodeBg,
      ));
      break;
    case 'br':
      return const [TextSpan(text: '\n')];
    case 'img':
      final alt = node.attributes['alt'] ?? '';
      return [TextSpan(text: alt, style: style)];
    case 'a':
      final href = node.attributes['href'];
      nextStyle = style.merge(TextStyle(
        color: accent,
        decoration: TextDecoration.underline,
      ));
      recognizer = TapGestureRecognizer()
        ..onTap = () => onLinkTap(node.textContent, href);
      break;
  }

  final children = <InlineSpan>[];
  final childNodes = node.children;
  if (childNodes == null || childNodes.isEmpty) {
    children.add(TextSpan(text: node.textContent, style: nextStyle));
  } else {
    for (final child in childNodes) {
      children.addAll(_spansFromNode(
        child,
        nextStyle,
        tc: tc,
        accent: accent,
        onLinkTap: onLinkTap,
      ));
    }
  }
  return [
    TextSpan(
      style: nextStyle,
      recognizer: recognizer,
      children: children,
    ),
  ];
}
