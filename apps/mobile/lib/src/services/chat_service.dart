import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'package:hotwave_app/src/models/message.dart';
import 'package:hotwave_app/src/utils/http_util.dart';
import 'package:hotwave_app/src/config/api.dart';

class ChatService {
  /// 服务端单页上限（/api/chat/history 默认 50）；仅用于旧服务端缺少
  /// hasMore 字段时按整页推断是否还有更早记录。
  static const int _defaultPageSize = 50;

  /// 发送消息 (同步模式)
  static Future<Map<String, dynamic>?> sendMessage(
      String agentId, String content,
      {List<Map<String, dynamic>> attachments = const []}) async {
    final payload = <String, dynamic>{'agentId': agentId, 'content': content};
    if (attachments.isNotEmpty) payload['attachments'] = attachments;
    final response = await HttpUtil.getInstance()?.post(Api.chatSend, payload);
    if (response?.statusCode == 200) {
      return response?.data;
    }
    return null;
  }

  /// SSE 流式聊天
  /// [onDelta] 收到一个 token
  /// [onFinal] 收到完整最终文本（已含股票/指数链接标注），用其替换流式累积内容
  /// [onDone] 流结束，返回服务端 messageId，可选 errorMessage 表示错误
  /// [onError] 发生错误
  /// [onThinking] Agent 正在执行工具，[tool] 为工具名称
  /// [onThinkingDone] 工具执行结束
  /// [onReasoningDelta] 收到推理/思考内容 delta
  /// 返回 cancel callback
  ///
  /// 实现说明：OHOS（flutter_ohos 3.22.1）上 Dio 的 IOHttpClientAdapter（基于
  /// dart:io HttpClient，io_adapter.dart:198 responseStream.cast() 包装成
  /// ResponseBody）在 ResponseType.stream 模式下 onData 永不触发，运行时 SSE
  /// 正常但 Dio 收不到 chunk。此处直接用 dart:io HttpClient 请求 SSE
  /// （dart:io HttpClient 在 OHOS 上 stream 正常），绕过 Dio 包装层。
  /// 普通同步请求（sendMessage/getChatHistory）仍用 Dio（GET 正常）。
  static Future<void Function()> streamChat({
    required String agentId,
    required String content,
    List<Map<String, dynamic>> attachments = const [],
    required Function(String content) onDelta,
    required Function(int messageId, {String? errorMessage}) onDone,
    required Function(String message) onError,
    Function(String content)? onFinal,
    Function(String tool)? onThinking,
    void Function({bool isError})? onThinkingDone,
    Function(String text)? onReasoningDelta,
  }) async {
    final http = HttpUtil.getInstance();
    if (http == null) {
      onError('网络不可用');
      return () {};
    }

    final token = HttpUtil.getCachedToken();
    final url = '${Api.baseUrl}${Api.chatSend}';

    final client = HttpClient();
    client.connectionTimeout = const Duration(seconds: 6);

    final completer = Completer<void>();
    bool terminated = false;
    String buffer = '';
    String? currentEvent;
    String? currentData;
    late StreamSubscription<String> subscription;

    HttpClientRequest request;
    HttpClientResponse response;
    try {
      request = await client.postUrl(Uri.parse(url));
      request.headers.set('Authorization', 'Bearer $token');
      request.headers.contentType = ContentType.json;
      request.headers.set('Accept', 'text/event-stream');
      request.headers.set('version', '1.0.2');
      final payload = <String, dynamic>{'agentId': agentId, 'content': content};
      if (attachments.isNotEmpty) payload['attachments'] = attachments;
      request.add(utf8.encode(jsonEncode(payload)));
      // request.close() 等响应头到达即返回（SSE 立即发 200 + text/event-stream）。
      // 此 timeout 是"等响应头"超时，非接收体超时。
      response = await request.close().timeout(const Duration(seconds: 30));
      if (response.statusCode != 200) {
        onError('连接失败 ${response.statusCode}');
        client.close();
        return () {};
      }
    } catch (e) {
      onError('请求失败: $e');
      client.close();
      return () {};
    }

    // utf8.decoder 是有状态转换器，正确处理跨 chunk 的多字节字符（中文/emoji 被 TCP 分片截断）；
    // 直接 utf8.decode(data) 无状态，截断时抛 FormatException 终止整个 SSE 流。
    subscription = response.transform(utf8.decoder).listen(
      (chunk) {
        buffer += chunk;
        final lines = buffer.split('\n');
        buffer = lines.removeLast();

        for (final line in lines) {
          if (line.startsWith('event: ')) {
            currentEvent = line.substring(7).trim();
          } else if (line.startsWith('data: ')) {
            currentData = line.substring(6).trim();
          } else if (line.isEmpty &&
              currentEvent != null &&
              currentData != null) {
            // Process complete SSE event
            try {
              final parsed = jsonDecode(currentData!);
              switch (currentEvent) {
                case 'delta':
                  onDelta(parsed['content'] ?? '');
                  break;
                case 'final':
                  onFinal?.call(parsed['content'] ?? '');
                  break;
                case 'done':
                  terminated = true;
                  onDone(
                    parsed['messageId'] ?? 0,
                    errorMessage: parsed['errorMessage'] as String?,
                  );
                  break;
                case 'error':
                  terminated = true;
                  onError(parsed['message'] ?? '未知错误');
                  break;
                case 'thinking':
                  onThinking?.call(parsed['tool'] ?? '');
                  break;
                case 'thinking_done':
                  onThinkingDone?.call(isError: parsed['isError'] == true);
                  break;
                case 'reasoning_delta':
                  onReasoningDelta?.call(parsed['text'] ?? '');
                  break;
              }
            } catch (_) {}
            currentEvent = null;
            currentData = null;
          }
        }
      },
      onError: (e) {
        if (!completer.isCompleted) {
          onError('网络错误: $e');
          completer.complete();
        }
      },
      onDone: () {
        // Flush remaining buffer
        if (buffer.isNotEmpty && currentEvent != null && currentData != null) {
          try {
            final parsed = jsonDecode(currentData!);
            switch (currentEvent) {
              case 'delta':
                onDelta(parsed['content'] ?? '');
                break;
              case 'final':
                onFinal?.call(parsed['content'] ?? '');
                break;
              case 'done':
                terminated = true;
                onDone(parsed['messageId'] ?? 0);
                break;
              case 'error':
                terminated = true;
                onError(parsed['message'] ?? '未知错误');
                break;
              case 'thinking':
                onThinking?.call(parsed['tool'] ?? '');
                break;
              case 'thinking_done':
                onThinkingDone?.call(isError: parsed['isError'] == true);
                break;
              case 'reasoning_delta':
                onReasoningDelta?.call(parsed['text'] ?? '');
                break;
            }
          } catch (_) {}
        }
        // 兜底:流关闭但未收到 done/error 事件(服务端断连/重启/网络切换 WiFi↔4G),
        // 强制触发 onError 复位 isSending/isStreaming,避免发送按钮永久禁用(聊天无反应)。
        if (!terminated && !completer.isCompleted) {
          onError('连接已断开');
        }
        if (!completer.isCompleted) completer.complete();
      },
      cancelOnError: false,
    );

    // Return cancel function
    return () {
      subscription.cancel();
      client.close();
      if (!completer.isCompleted) completer.complete();
    };
  }

  /// 获取历史消息
  /// [date] YYYY-MM-DD 格式，只返回该日期之后的消息
  /// [before] 游标 ID，返回比该 ID 更早的消息（上拉加载更多）
  /// [beforeDate] YYYY-MM-DD 格式，返回该日期之前的消息（当天无数据时上拉使用）
  ///
  /// 服务端按时间升序（旧→新）返回，并带 hasMore；此处保持升序，不再 reversed。
  /// 返回 null 表示请求失败。
  static Future<ChatHistoryResult?> getChatHistory(String agentId,
      {String? date, int? before, String? beforeDate}) async {
    final params = <String, dynamic>{'agentId': agentId};
    if (date != null) params['date'] = date;
    if (before != null) params['before'] = before;
    if (beforeDate != null) params['beforeDate'] = beforeDate;
    final response = await HttpUtil.getInstance()?.get(Api.chatHistory, params);
    final data = response?.data;
    if (response?.statusCode == 200 && data is Map) {
      final raw = data['messages'] ?? data['data'] ?? const <dynamic>[];
      final messages = raw is List
          ? raw
              .map((e) => Message(
                    id: e['id']?.toString() ?? '',
                    content: e['content'] ?? '',
                    role: e['role'] ?? 'assistant',
                    // 服务端统一存 'main'，但页面按当前 agent.id 过滤，这里归位
                    agentId: agentId,
                    agentName: null,
                    timestamp: e['createdAt'] != null
                        ? DateTime.tryParse(e['createdAt']) ?? DateTime.now()
                        : DateTime.now(),
                    attachments: (e['attachments'] as List<dynamic>?)
                            ?.whereType<Map>()
                            .map((x) => ChatAttachment.fromJson(
                                Map<String, dynamic>.from(x)))
                            .toList() ??
                        const [],
                  ))
              .toList()
          : <Message>[];
      // hasMore 由服务端权威返回；旧服务端无该字段时按整页推断。
      final hasMore = data['hasMore'] is bool
          ? data['hasMore'] as bool
          : messages.length >= _defaultPageSize;
      return ChatHistoryResult(messages: messages, hasMore: hasMore);
    }
    return null;
  }
}

/// 聊天历史一页：升序消息列表 + 是否还有更早的记录。
class ChatHistoryResult {
  final List<Message> messages;
  final bool hasMore;

  const ChatHistoryResult({required this.messages, required this.hasMore});
}
