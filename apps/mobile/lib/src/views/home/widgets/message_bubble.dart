import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_markdown/flutter_markdown.dart';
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
                  if (hasThinking)
                    _buildThinkingSection(context, tc),
                  // 工具执行历史
                  if (hasTools)
                    _buildToolHistory(context, accent, tc),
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
            tilePadding: const EdgeInsets.symmetric(horizontal: 10, vertical: 0),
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
      child: MarkdownBody(
        data: text,
        shrinkWrap: true,
        softLineBreak: true,
        styleSheet: styleSheet,
        onTapLink: (text, href, title) =>
            _handleLinkTap(context, text, href),
      ),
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
