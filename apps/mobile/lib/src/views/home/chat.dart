import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:file_picker/file_picker.dart';
import 'package:go_router/go_router.dart';
import 'package:image_picker/image_picker.dart';
import 'package:tdesign_flutter/tdesign_flutter.dart';
import 'package:hotwave_app/src/models/message.dart';
import 'package:hotwave_app/src/models/agent.dart';
import 'package:hotwave_app/src/services/agent_control_service.dart';
import 'package:hotwave_app/src/services/chat_service.dart';
import 'package:hotwave_app/src/store/chat/index.dart';
import 'package:hotwave_app/src/store/agent/index.dart';
import 'package:hotwave_app/src/store/global/index.dart';
import 'widgets/message_bubble.dart';

/// 鸿蒙原生文档选择桥（file_picker 无 OHOS 实现，见 EntryAbility.ets）
const MethodChannel _ohosFilesChannel = MethodChannel('hotwave/files');

const Map<String, List<String>> _kAttachmentExt = {
  '.png': ['image/png', 'image'],
  '.jpg': ['image/jpeg', 'image'],
  '.jpeg': ['image/jpeg', 'image'],
  '.webp': ['image/webp', 'image'],
  '.gif': ['image/gif', 'image'],
  '.pdf': ['application/pdf', 'pdf'],
  '.docx': [
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'docx'
  ],
  '.doc': ['application/msword', 'doc'],
  '.txt': ['text/plain', 'text'],
  '.md': ['text/markdown', 'text'],
  '.markdown': ['text/markdown', 'text'],
  '.csv': ['text/csv', 'text'],
  '.tsv': ['text/tab-separated-values', 'text'],
  '.json': ['application/json', 'text'],
  '.log': ['text/plain', 'text'],
  '.xml': ['application/xml', 'text'],
  '.yml': ['application/yaml', 'text'],
  '.yaml': ['application/yaml', 'text'],
  '.html': ['text/html', 'text'],
  '.htm': ['text/html', 'text'],
  '.ini': ['text/plain', 'text'],
  '.cfg': ['text/plain', 'text'],
  '.conf': ['text/plain', 'text'],
  '.sql': ['text/plain', 'text'],
};

String _extOf(String name) {
  final i = name.lastIndexOf('.');
  return i < 0 ? '' : name.substring(i).toLowerCase();
}

String? _attachmentMimeFromName(String name) =>
    _kAttachmentExt[_extOf(name)]?[0];
String? _attachmentKindFromName(String name) =>
    _kAttachmentExt[_extOf(name)]?[1];

String _attachmentKindLabel(String kind) {
  switch (kind) {
    case 'image':
      return '图片';
    case 'pdf':
      return 'PDF';
    case 'docx':
    case 'doc':
      return 'Word';
    default:
      return '文本';
  }
}

class _PendingAttachment {
  final ChatAttachment meta;

  /// base64（不含 data URL 前缀）
  final String data;

  const _PendingAttachment(this.meta, this.data);

  Map<String, dynamic> toRequest() => {
        'name': meta.name,
        'mimeType': meta.mimeType,
        'data': data,
      };
}

class ChatPage extends ConsumerStatefulWidget {
  const ChatPage({super.key});

  @override
  ConsumerState<ChatPage> createState() => _ChatPageState();
}

class _ChatPageState extends ConsumerState<ChatPage> {
  final _textController = TextEditingController();
  final _scrollController = ScrollController();
  final _focusNode = FocusNode();
  Future<void Function()>? _cancelStream;
  bool _userScrolledUp = false;
  DateTime _lastScrollTime = DateTime(2000);
  // 程序化回底滚动进行中：屏蔽 _onScroll 的"上滑到顶加载更多"副作用，
  // 防止动画先经过顶部区域触发 _loadMoreHistory，其 prepend+jumpTo 会打断动画并污染滚动位置
  bool _isScrollingToBottom = false;
  static const Duration _scrollDebounce = Duration(milliseconds: 150);
  // 当前查看的日期（默认今天）；日历可切换
  String _selectedDate = '';
  // 当天历史分页：上滑到顶用 before 游标取更早的（限定 date 当天范围，不跨天）
  bool _loadingMore = false;
  bool _hasMore = true;
  final List<_PendingAttachment> _pendingAttachments = [];

  /// 格式化日期为 YYYY-MM-DD
  String _fmtDate(DateTime dt) =>
      '${dt.year}-${dt.month.toString().padLeft(2, '0')}-${dt.day.toString().padLeft(2, '0')}';

  /// 获取今天的日期字符串 YYYY-MM-DD
  String _todayStr() => _fmtDate(DateTime.now());

  /// 后一天（作为单日查询的上界 beforeDate）
  String _nextDayStr(String d) =>
      _fmtDate(DateTime.parse(d).add(const Duration(days: 1)));

  @override
  void initState() {
    super.initState();
    // 从路由 extra 获取 Agent（需在 post-frame 中，initState 时树尚未就绪）
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      final extraAgent = GoRouterState.of(context).extra;
      if (extraAgent is Agent) {
        ref.read(selectedAgent.notifier).state = extraAgent;
      }
      _loadHistory();
    });
    _scrollController.addListener(_onScroll);
  }

  @override
  void dispose() {
    _cancelStream?.then((cancel) => cancel());
    _scrollController.removeListener(_onScroll);
    _textController.dispose();
    _scrollController.dispose();
    _focusNode.dispose();
    super.dispose();
  }

  void _onScroll() {
    if (_isScrollingToBottom) return; // 程序化回底滚动中，不触发加载更多
    if (!_scrollController.hasClients) return;
    final maxScroll = _scrollController.position.maxScrollExtent;
    final currentScroll = _scrollController.position.pixels;

    // 如果用户向上滚动超过 50px 阈值，视为手动上滑
    _userScrolledUp = (maxScroll - currentScroll) > 50;

    // 上滑到顶部 -> 加载当天更早的历史（before 游标分页，限定 date 当天范围不跨天，
    // 避免逐日向前连续触发一次拉多天）
    if (currentScroll < 80 && !_loadingMore && _hasMore) {
      _loadMoreHistory();
    }
  }

  Future<void> _scrollToBottom(
      {bool instant = false, bool force = false}) async {
    // force（初始加载/切换日期）：跳过防抖与手动上滑门控，多帧逼近直至真正到达底部
    // ——ListView.builder 懒加载下 maxScrollExtent 随内容逐帧展开而增长，
    //   单次 jumpTo 会因估算偏差（气泡高度不一）停在中间；
    // 普通流式消息仍受门控，尊重用户手动上滑阅读历史。
    final now = DateTime.now();
    if (!force && now.difference(_lastScrollTime) < _scrollDebounce) return;
    _lastScrollTime = now;

    if (!force) {
      // 普通路径（流式 delta/onDone）：50ms 后单次滚动，仍受手动上滑门控
      await Future.delayed(const Duration(milliseconds: 50));
      if (!mounted || !_scrollController.hasClients || _userScrolledUp) return;
      if (instant) {
        _scrollController.jumpTo(_scrollController.position.maxScrollExtent);
      } else {
        _scrollController.animateTo(
          _scrollController.position.maxScrollExtent,
          duration: const Duration(milliseconds: 200),
          curve: Curves.easeOut,
        );
      }
      return;
    }

    // force 路径：先等 ListView attach（最多 ~4 帧），
    // 再平滑动画滚到估算底部；懒加载 maxScrollExtent 随内容逐帧展开增长，
    // 一次动画未到位（<2px 才视为到）则补短动画，全程无瞬移停顿。
    for (var i = 0; i < 4; i++) {
      await WidgetsBinding.instance.endOfFrame;
      if (!mounted) return;
      if (_scrollController.hasClients) break;
    }
    if (!mounted || !_scrollController.hasClients) return;

    _isScrollingToBottom = true;
    try {
      // 归位到顶部：清掉上次滚动残留/超界 offset（再次进入时 ListView 先用
      // store 残留消息 build，残留位置会让视口停在无 item 处显示空白），
      // 从顶部重新平滑滚到底部。
      _scrollController.jumpTo(0);

      for (var i = 0; i < 4; i++) {
        if (!mounted || !_scrollController.hasClients) return;
        final position = _scrollController.position;
        final maxExtent = position.maxScrollExtent;
        // 超界拉回：animateTo 的 forcePixels 不 clamp（clamp 只在下次 layout
        // correction），若动画目标按旧内容 maxExtent 计算而内容已替换变短，
        // pixels 会停在超界处（差值变负数，下面 <2 误判"已到底"），
        // 视口内无 item 可布局 → 整页空白。这里先拉回合法范围。
        if (position.pixels > maxExtent + 1) {
          _scrollController.jumpTo(maxExtent);
          continue;
        }
        if (maxExtent - position.pixels < 2) return; // 已到底
        try {
          await _scrollController.animateTo(
            maxExtent,
            duration: i == 0
                ? const Duration(milliseconds: 300)
                : const Duration(milliseconds: 120),
            curve: Curves.easeOut,
          );
        } catch (_) {
          return; // 动画被用户触摸等中断，停止强制滚动
        }
      }
    } finally {
      _isScrollingToBottom = false;
    }
  }

  /// 初始加载：
  /// - 未指定日期：拉取最近的记录（跨天，上滑可继续翻更早），符合"历史记录"预期；
  /// - 指定日期（日历选择）：只加载该日 [date, date+1) 的消息。
  Future<void> _loadHistory({String? date}) async {
    final agent = ref.read(selectedAgent);
    if (agent == null) return;
    _selectedDate = date ?? '';
    ref.read(historyLoadError.notifier).state = null;
    ref.read(chatLoading.notifier).state = true;

    final history = await ChatService.getChatHistory(
      agent.id,
      date: date,
      beforeDate: date == null ? null : _nextDayStr(date),
    );

    if (!mounted) return;

    if (history == null) {
      // 请求失败
      ref.read(historyLoadError.notifier).state = '请求超时，请重新试一下';
      TDToast.showText('请求超时，请重新试一下', context: context);
      ref.read(chatLoading.notifier).state = false;
      return;
    }

    ref.read(messagesProvider.notifier).setMessages(history.messages);
    ref.read(chatLoading.notifier).state = false;
    // hasMore 来自服务端（旧→新升序 + 是否还有更早记录）
    _hasMore = history.hasMore;

    // 加载完当天聊天内容后定位到底部（force：初始进入与日历切换日期都强制回底）
    _scrollToBottom(instant: true, force: true);
  }

  /// 上滑加载当天更早的历史：before 游标取当前最旧消息之前的记录，
  /// 限定 date/beforeDate 当天范围，不跨天。服务端 hasMore=false 时停止。
  Future<void> _loadMoreHistory() async {
    if (_loadingMore || !_hasMore) return;
    final agent = ref.read(selectedAgent);
    if (agent == null) return;
    final messages = ref.read(messagesProvider);
    if (messages.isEmpty) return;
    // before 游标用当前最旧消息的 DB id；流式临时 id（ts_xxx）非数字无法分页
    final oldestId = int.tryParse(messages.first.id);
    if (oldestId == null) return;
    _loadingMore = true;
    ChatHistoryResult? older;
    try {
      older = await ChatService.getChatHistory(
        agent.id,
        date: _selectedDate.isEmpty ? null : _selectedDate,
        beforeDate: _selectedDate.isEmpty ? null : _nextDayStr(_selectedDate),
        before: oldestId,
      );
    } catch (_) {
      // 网络异常：复位 _loadingMore，避免上滑加载永久阻塞
      if (mounted) _loadingMore = false;
      return;
    }
    if (!mounted) {
      _loadingMore = false;
      return;
    }
    if (older == null) {
      _loadingMore = false;
      return;
    }
    // 服务端 hasMore 权威；旧服务端缺字段时 ChatService 已按整页推断
    _hasMore = older.hasMore;
    if (older.messages.isNotEmpty) {
      // 保持视觉位置：prepend 前 record 偏移，下一帧跳到原位置，避免上滑连续触发
      final oldMax = _scrollController.position.maxScrollExtent;
      final oldScroll = _scrollController.position.pixels;
      ref.read(messagesProvider.notifier).prependMessages(older.messages);
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (!mounted || !_scrollController.hasClients) {
          _loadingMore = false;
          return;
        }
        final newMax = _scrollController.position.maxScrollExtent;
        _scrollController.jumpTo(newMax - oldMax + oldScroll);
        _loadingMore = false;
      });
    } else {
      _loadingMore = false;
    }
  }

  /// 打开 TDesign 日历，选定日期后加载该日聊天记录
  void _openCalendar() {
    final now = DateTime.now();
    final initial =
        _selectedDate.isNotEmpty ? DateTime.parse(_selectedDate) : now;
    final accent = ref.read(brandColor);
    final tc = ref.read(themeColors);
    // TDCalendar 默认背景取 TDTheme.of(context).whiteColor1，暗主题下解析为白色。
    // 显式传 TDCalendarStyle，全部用项目 tc 主题色，绕开 TDTheme 解析。
    final calStyle = TDCalendarStyle(
      decoration: BoxDecoration(
        color: tc.card,
        borderRadius: const BorderRadius.vertical(
          top: Radius.circular(12),
        ),
      ),
      titleStyle: TextStyle(
        fontSize: 16,
        fontWeight: FontWeight.w600,
        color: tc.textPrimary,
      ),
      titleCloseColor: tc.textSecondary,
      weekdayStyle: TextStyle(fontSize: 13, color: tc.textTertiary),
      monthTitleStyle: TextStyle(fontSize: 13, color: tc.textSecondary),
      cellStyle: TextStyle(fontSize: 15, color: tc.textPrimary),
      centreColor: accent.withOpacity(0.12),
    );
    TDCalendarPopup(
      context,
      child: TDCalendar(
        title: '选择日期',
        value: [initial.millisecondsSinceEpoch],
        minDate: DateTime(2024, 1, 1).millisecondsSinceEpoch,
        maxDate: now.millisecondsSinceEpoch,
        type: CalendarType.single,
        style: calStyle,
      ),
      onClose: () {},
      onConfirm: (value) {
        if (value.isEmpty) return;
        final dt = DateTime.fromMillisecondsSinceEpoch(value[0]);
        final picked = _fmtDate(dt);
        if (picked == _selectedDate) return;
        _loadHistory(date: picked);
      },
    ).show();
  }

  /// 停止当前流式生成（P2）：调用控制面中断 hotwave 的 run，保留已生成内容。
  /// 服务端会向 SSE 推 error 收尾，已有的 onError 回调负责复位状态。
  Future<void> _stopStreaming() async {
    final ok = await AgentControlService.abort();
    if (!mounted) return;
    if (!ok) {
      TDToast.showText('中断失败，Agent 可能已空闲', context: context);
    }
  }

  Widget _buildPendingChip(_PendingAttachment a, ThemeColors tc, bool sending) {
    return Container(
      margin: const EdgeInsets.only(right: 6),
      padding: const EdgeInsets.all(4),
      decoration: BoxDecoration(
        color: tc.card,
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: tc.divider),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (a.meta.kind == 'image' && a.meta.dataUrl != null)
            ClipRRect(
              borderRadius: BorderRadius.circular(6),
              child: Image.memory(
                base64Decode(a.data),
                width: 32,
                height: 32,
                fit: BoxFit.cover,
              ),
            )
          else
            Icon(Icons.insert_drive_file_outlined,
                size: 18, color: tc.textSecondary),
          const SizedBox(width: 5),
          ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 110),
            child: Text(
              a.meta.name,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(fontSize: 12, color: tc.textPrimary),
            ),
          ),
          GestureDetector(
            onTap: sending
                ? null
                : () => setState(() => _pendingAttachments.remove(a)),
            child: Padding(
              padding: const EdgeInsets.all(4),
              child: Icon(Icons.close, size: 14, color: tc.textHint),
            ),
          ),
        ],
      ),
    );
  }

  Future<void> _showAttachmentSheet() async {
    if (ref.read(isSending)) return;
    final choice = await showModalBottomSheet<String>(
      context: context,
      backgroundColor: Colors.transparent,
      builder: (ctx) => SafeArea(
        child: Container(
          margin: const EdgeInsets.all(12),
          decoration: BoxDecoration(
            color: ref.read(themeColors).card,
            borderRadius: BorderRadius.circular(16),
          ),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              ListTile(
                leading: const Icon(Icons.image_outlined),
                title: const Text('选择图片'),
                subtitle: const Text('支持一次选择多张，自动压缩到 1600px'),
                onTap: () => Navigator.pop(ctx, 'image'),
              ),
              ListTile(
                leading: const Icon(Icons.attach_file),
                title: const Text('选择文件'),
                subtitle: const Text('PDF / Word / txt / md / csv / json 等'),
                onTap: () => Navigator.pop(ctx, 'file'),
              ),
              ListTile(
                leading: const Icon(Icons.content_paste),
                title: const Text('粘贴剪贴板文本'),
                subtitle: const Text('图片请用系统相册选择'),
                onTap: () => Navigator.pop(ctx, 'paste'),
              ),
            ],
          ),
        ),
      ),
    );
    if (!mounted) return;
    if (choice == 'image') await _pickImages();
    if (choice == 'file') await _pickFiles();
    if (choice == 'paste') await _pasteText();
  }

  Future<void> _pasteText() async {
    try {
      final data = await Clipboard.getData(Clipboard.kTextPlain);
      final text = data?.text?.trim() ?? '';
      if (text.isEmpty) {
        if (mounted) TDToast.showText('剪贴板没有文本', context: context);
        return;
      }
      final cur = _textController.text;
      _textController.text = cur.isEmpty ? text : '$cur\n$text';
      _textController.selection =
          TextSelection.collapsed(offset: _textController.text.length);
      _focusNode.requestFocus();
    } catch (_) {
      if (mounted) TDToast.showText('读取剪贴板失败', context: context);
    }
  }

  Future<void> _pickImages() async {
    try {
      final picker = ImagePicker();
      final picked = await picker.pickMultiImage(
        maxWidth: 1600,
        imageQuality: 82,
      );
      for (final x in picked) {
        final bytes = await x.readAsBytes();
        final mime =
            x.mimeType ?? _attachmentMimeFromName(x.name) ?? 'image/jpeg';
        _addAttachment(
          name: x.name.isNotEmpty ? x.name : 'image.jpg',
          mimeType: mime,
          kind: 'image',
          bytes: bytes,
        );
      }
    } catch (e) {
      if (mounted) TDToast.showText('选择图片失败：$e', context: context);
    }
  }

  Future<void> _pickFiles() async {
    try {
      if (Platform.operatingSystem == 'ohos') {
        final picked = await _ohosFilesChannel
            .invokeMethod<List<dynamic>>('pick', {'max': 5});
        for (final item in picked ?? const []) {
          if (item is! Map) continue;
          final name = (item['name'] ?? '').toString();
          final data = (item['data'] ?? '').toString();
          final kind = _attachmentKindFromName(name);
          if (kind == null || data.isEmpty) continue;
          _addAttachment(
            name: name,
            mimeType:
                _attachmentMimeFromName(name) ?? 'application/octet-stream',
            kind: kind,
            bytes: base64Decode(data),
          );
        }
        return;
      }
      final result = await FilePicker.platform.pickFiles(
        allowMultiple: true,
        withData: true,
      );
      if (result == null) return;
      for (final f in result.files) {
        final kind = _attachmentKindFromName(f.name);
        if (kind == null) {
          if (mounted) {
            TDToast.showText('不支持的文件类型：${f.name}', context: context);
          }
          continue;
        }
        var bytes = f.bytes;
        if (bytes == null && f.path != null) {
          bytes = await File(f.path!).readAsBytes();
        }
        if (bytes == null) continue;
        final mime =
            _attachmentMimeFromName(f.name) ?? 'application/octet-stream';
        _addAttachment(name: f.name, mimeType: mime, kind: kind, bytes: bytes);
      }
    } catch (e) {
      if (mounted) {
        TDToast.showText('当前平台暂不支持文件选择，请改用图片或桌面端：$e', context: context);
      }
    }
  }

  void _addAttachment({
    required String name,
    required String mimeType,
    required String kind,
    required List<int> bytes,
  }) {
    if (_pendingAttachments.length >= 5) {
      TDToast.showText('一次最多发送 5 个附件', context: context);
      return;
    }
    final maxBytes = kind == 'image' ? 5 * 1024 * 1024 : 15 * 1024 * 1024;
    if (bytes.length > maxBytes) {
      TDToast.showText(
        '文件过大：$name（上限 ${maxBytes ~/ 1024 ~/ 1024} MB）',
        context: context,
      );
      return;
    }
    final used = _pendingAttachments.fold<int>(0, (s, a) => s + a.meta.size);
    if (used + bytes.length > 20 * 1024 * 1024) {
      TDToast.showText('附件总大小超过 20 MB', context: context);
      return;
    }
    final base64Data = base64Encode(bytes);
    final dataUrl =
        kind == 'image' ? 'data:$mimeType;base64,$base64Data' : null;
    setState(() {
      _pendingAttachments.add(
        _PendingAttachment(
          ChatAttachment(
            name: name,
            mimeType: mimeType,
            kind: kind,
            size: bytes.length,
            dataUrl: dataUrl,
          ),
          base64Data,
        ),
      );
    });
  }

  Future<void> _sendMessage() async {
    final text = _textController.text.trim();
    final pending = List<_PendingAttachment>.from(_pendingAttachments);
    if (text.isEmpty && pending.isEmpty) return;

    final agent = ref.read(selectedAgent);
    if (agent == null) {
      TDToast.showText('请先选择Agent渠道', context: context);
      return;
    }

    // 取消之前的流
    final prevCancel = await _cancelStream;
    prevCancel?.call();

    // 添加用户消息
    final ts = DateTime.now().millisecondsSinceEpoch;
    final displayText = text.isNotEmpty
        ? text
        : pending
            .map((a) => '[${_attachmentKindLabel(a.meta.kind)}] ${a.meta.name}')
            .join('\n');
    final userMessage = Message(
      id: '${ts}_user',
      content: displayText,
      role: 'user',
      agentId: agent.id,
      agentName: agent.name,
      timestamp: DateTime.now(),
      attachments: pending.map((a) => a.meta).toList(),
    );

    ref.read(messagesProvider.notifier).addMessage(userMessage);
    _textController.clear();
    setState(() {
      _pendingAttachments.clear();
    });
    _scrollToBottom();

    // 创建空的 assistant 消息（流式占位）
    final assistantId = '${ts}_stream';
    final assistantMessage = Message(
      id: assistantId,
      content: '',
      role: 'assistant',
      agentId: agent.id,
      agentName: agent.name,
      timestamp: DateTime.now(),
      isStreaming: true,
    );
    ref.read(messagesProvider.notifier).addMessage(assistantMessage);
    ref.read(isSending.notifier).state = true;
    ref.read(isStreaming.notifier).state = true;
    ref.read(streamingMessageId.notifier).state = assistantId;

    // 发起 SSE 流式请求
    _cancelStream = ChatService.streamChat(
      agentId: agent.id,
      content: text,
      attachments: pending.map((a) => a.toRequest()).toList(),
      onDelta: (token) {
        if (!mounted) return;
        ref.read(messagesProvider.notifier).appendToMessage(assistantId, token);
        _scrollToBottom(instant: true);
      },
      onFinal: (content) {
        if (!mounted) return;
        // 服务端 final 文本已含股票/指数可点击链接，替换流式累积的原始文本
        ref
            .read(messagesProvider.notifier)
            .replaceMessageContent(assistantId, content);
        _scrollToBottom(instant: true);
      },
      onDone: (messageId, {errorMessage}) {
        if (!mounted) return;
        ref.read(isThinking.notifier).state = false;
        ref.read(thinkingTool.notifier).state = '';
        if (errorMessage != null) {
          // Stream ended with error — record error on the assistant message
          final current = ref.read(messagesProvider).firstWhere(
                (m) => m.id == assistantId,
                orElse: () => assistantMessage,
              );
          final hasContent = current.content.isNotEmpty;
          ref.read(messagesProvider.notifier).updateMessage(
                current.copyWith(
                  content: hasContent ? current.content : '抱歉，$errorMessage',
                  isStreaming: false,
                  errorMessage: errorMessage,
                ),
              );
        } else {
          ref.read(messagesProvider.notifier).finalizeMessage(assistantId);
        }
        ref.read(isSending.notifier).state = false;
        ref.read(isStreaming.notifier).state = false;
        ref.read(streamingMessageId.notifier).state = null;
        _scrollToBottom();
      },
      onError: (errorMsg) {
        if (!mounted) return;
        ref.read(isThinking.notifier).state = false;
        ref.read(thinkingTool.notifier).state = '';
        final current = ref.read(messagesProvider).firstWhere(
              (m) => m.id == assistantId,
              orElse: () => assistantMessage,
            );
        final hasContent = current.content.isNotEmpty;
        ref.read(messagesProvider.notifier).updateMessage(
              current.copyWith(
                content: hasContent ? current.content : '抱歉，$errorMsg',
                isStreaming: false,
                errorMessage: errorMsg,
              ),
            );
        ref.read(isSending.notifier).state = false;
        ref.read(isStreaming.notifier).state = false;
        ref.read(streamingMessageId.notifier).state = null;
      },
      onThinking: (tool) {
        if (!mounted) return;
        ref.read(isThinking.notifier).state = true;
        // tool 为空表示纯思考状态（agent_start 广播的"思考中"），不污染工具链 toolHistory；
        // 仅设状态栏显示"思考中..."。真实工具执行时 tool 非空，正常记录工具历史。
        ref.read(thinkingTool.notifier).state = tool.isEmpty ? '思考中...' : tool;
        if (tool.isNotEmpty) {
          ref
              .read(messagesProvider.notifier)
              .addToolToMessage(assistantId, tool);
        }
      },
      onThinkingDone: ({bool isError = false}) {
        if (!mounted) return;
        ref.read(isThinking.notifier).state = false;
        ref.read(thinkingTool.notifier).state = '';
        ref
            .read(messagesProvider.notifier)
            .updateLastToolStatus(assistantId, isError ? 'error' : 'done');
      },
      onReasoningDelta: (text) {
        if (!mounted) return;
        ref
            .read(messagesProvider.notifier)
            .appendThinkingToMessage(assistantId, text);
      },
    );
  }

  @override
  Widget build(BuildContext context) {
    final allMessages = ref.watch(messagesProvider);
    final agent = ref.watch(selectedAgent);
    final messages = allMessages
        .where((m) => agent == null || m.agentId == agent.id)
        .toList();
    final sending = ref.watch(isSending);
    final streaming = ref.watch(isStreaming);
    final accent = ref.watch(brandColor);
    final thinking = ref.watch(isThinking);
    final tool = ref.watch(thinkingTool);
    final tc = ref.watch(themeColors);

    // 生成编排状态文本
    String statusText = 'Agent 正在执行: $tool';

    return Scaffold(
      body: SafeArea(
        child: Column(
          children: [
            // 顶部导航栏
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
              decoration: BoxDecoration(
                color: Theme.of(context).scaffoldBackgroundColor,
                boxShadow: [
                  BoxShadow(
                    color: Colors.black.withOpacity(0.2),
                    blurRadius: 4,
                    offset: const Offset(0, 2),
                  ),
                ],
              ),
              child: Row(
                children: [
                  // 返回按钮
                  GestureDetector(
                    onTap: () => context.pop(),
                    child: Padding(
                      padding: const EdgeInsets.only(right: 8),
                      child: Icon(
                        Icons.arrow_back,
                        color: tc.textSecondary,
                        size: 24,
                      ),
                    ),
                  ),
                  // Agent名称 + 当前查看日期
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Text(
                          agent?.name ?? '选择Agent',
                          style: TextStyle(
                            fontSize: 16,
                            fontWeight: FontWeight.w600,
                            color: tc.textPrimary,
                          ),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                        ),
                        if (_selectedDate.isNotEmpty)
                          Text(
                            _selectedDate == _todayStr() ? '今天' : _selectedDate,
                            style: TextStyle(
                              fontSize: 11,
                              color: tc.textTertiary,
                            ),
                          ),
                      ],
                    ),
                  ),
                  // 右上角日历按钮：选择日期查看当天记录
                  GestureDetector(
                    onTap: _openCalendar,
                    behavior: HitTestBehavior.opaque,
                    child: Padding(
                      padding: const EdgeInsets.only(left: 8),
                      child: Icon(
                        Icons.calendar_today_outlined,
                        color: tc.textSecondary,
                        size: 22,
                      ),
                    ),
                  ),
                ],
              ),
            ),
            // 消息列表
            Expanded(
              child: messages.isEmpty
                  ? Center(
                      child: Column(
                        mainAxisAlignment: MainAxisAlignment.center,
                        children: [
                          Container(
                            width: 80,
                            height: 80,
                            decoration: BoxDecoration(
                              color: accent.withOpacity(0.15),
                              borderRadius: BorderRadius.circular(40),
                            ),
                            child: Icon(
                              Icons.chat_bubble_outline,
                              color: accent,
                              size: 36,
                            ),
                          ),
                          const SizedBox(height: 16),
                          Text(
                            '开始与AI Agent对话',
                            style: TextStyle(
                              fontSize: 16,
                              color: tc.textSecondary,
                            ),
                          ),
                          const SizedBox(height: 8),
                          Text(
                            '选择上方Agent渠道开始交流',
                            style: TextStyle(
                              fontSize: 13,
                              color: tc.textTertiary,
                            ),
                          ),
                        ],
                      ),
                    )
                  : ListView.builder(
                      controller: _scrollController,
                      padding: const EdgeInsets.symmetric(vertical: 12),
                      itemCount: messages.length,
                      itemBuilder: (context, index) {
                        return MessageBubble(
                          key: ValueKey(messages[index].id),
                          message: messages[index],
                        );
                      },
                    ),
            ),
            // Agent 状态指示器（编排模式 / 普通模式）
            if (streaming && thinking)
              Container(
                padding:
                    const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
                color: tc.appBar,
                child: Row(
                  children: [
                    SizedBox(
                      width: 12,
                      height: 12,
                      child: CircularProgressIndicator(
                        strokeWidth: 2,
                        color: accent.withOpacity(0.7),
                      ),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Text(
                        statusText,
                        style: TextStyle(
                          fontSize: 12,
                          color: accent.withOpacity(0.7),
                        ),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                      ),
                    ),
                  ],
                ),
              ),
            // 输入区域
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: tc.surface,
                border: Border(
                  top: BorderSide(color: tc.divider),
                ),
                boxShadow: [
                  BoxShadow(
                    color: Colors.black.withOpacity(0.2),
                    blurRadius: 8,
                    offset: const Offset(0, -2),
                  ),
                ],
              ),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  if (_pendingAttachments.isNotEmpty)
                    Padding(
                      padding: const EdgeInsets.only(bottom: 8),
                      child: SingleChildScrollView(
                        scrollDirection: Axis.horizontal,
                        child: Row(
                          children: _pendingAttachments
                              .map((a) => _buildPendingChip(a, tc, sending))
                              .toList(),
                        ),
                      ),
                    ),
                  Row(
                    children: [
                      // 附件按钮
                      GestureDetector(
                        onTap: sending ? null : _showAttachmentSheet,
                        child: Padding(
                          padding: const EdgeInsets.only(right: 4),
                          child: Icon(
                            Icons.add_circle_outline,
                            size: 26,
                            color: tc.textSecondary,
                          ),
                        ),
                      ),
                      Expanded(
                        child: Container(
                          decoration: BoxDecoration(
                            color: tc.card,
                            borderRadius: BorderRadius.circular(24),
                          ),
                          child: TextField(
                            controller: _textController,
                            focusNode: _focusNode,
                            maxLines: 4,
                            minLines: 1,
                            decoration: InputDecoration(
                              hintText: '输入消息...',
                              hintStyle: TextStyle(
                                color: tc.textHint,
                                fontSize: 15,
                              ),
                              border: InputBorder.none,
                              contentPadding: const EdgeInsets.symmetric(
                                horizontal: 16,
                                vertical: 10,
                              ),
                            ),
                            style: TextStyle(
                              fontSize: 15,
                              color: tc.textPrimary,
                            ),
                          ),
                        ),
                      ),
                      const SizedBox(width: 8),
                      // 发送按钮
                      GestureDetector(
                        onTap: streaming
                            ? _stopStreaming
                            : (sending ? null : _sendMessage),
                        child: Container(
                          width: 40,
                          height: 40,
                          decoration: BoxDecoration(
                            color: sending
                                ? tc.disabled
                                : (streaming
                                    ? const Color(0xFFE34D59)
                                    : accent),
                            borderRadius: BorderRadius.circular(20),
                          ),
                          child: sending
                              ? const Center(
                                  child: SizedBox(
                                    width: 18,
                                    height: 18,
                                    child: CircularProgressIndicator(
                                      strokeWidth: 2,
                                      color: Colors.white,
                                    ),
                                  ),
                                )
                              : Center(
                                  child: Icon(
                                    streaming ? Icons.stop : Icons.send,
                                    color: Colors.white,
                                    size: 18,
                                  ),
                                ),
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}
