import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:hotwave_app/src/models/message.dart';

// 消息列表
final messagesProvider =
    StateNotifierProvider<MessagesNotifier, List<Message>>((ref) {
  return MessagesNotifier();
});

class MessagesNotifier extends StateNotifier<List<Message>> {
  MessagesNotifier() : super([]);

  void addMessage(Message message) {
    state = [...state, message];
  }

  void updateMessage(Message updatedMessage) {
    state = state.map((m) {
      if (m.id == updatedMessage.id) {
        return updatedMessage;
      }
      return m;
    }).toList();
  }

  void removeMessage(String id) {
    state = state.where((m) => m.id != id).toList();
  }

  void clearMessages() {
    state = [];
  }

  void setMessages(List<Message> messages) {
    state = messages;
  }

  /// 在列表前面追加更早的历史消息（上拉加载更多）
  void prependMessages(List<Message> olderMessages) {
    state = [...olderMessages, ...state];
  }

  /// 追加 token 到流式消息
  void appendToMessage(String id, String delta) {
    state = state.map((m) {
      if (m.id == id) {
        return m.copyWith(content: m.content + delta);
      }
      return m;
    }).toList();
  }

  /// 用服务端 final 完整文本替换流式累积内容（final 已含股票/指数链接标注）
  void replaceMessageContent(String id, String content) {
    state = state.map((m) {
      if (m.id == id) {
        return m.copyWith(content: content);
      }
      return m;
    }).toList();
  }

  /// 追加推理/思考内容文本到流式消息
  void appendThinkingToMessage(String id, String text) {
    state = state.map((m) {
      if (m.id == id) {
        return m.copyWith(thinkingContent: m.thinkingContent + text);
      }
      return m;
    }).toList();
  }

  /// 记录工具执行（running 状态）
  void addToolToMessage(String id, String toolName) {
    state = state.map((m) {
      if (m.id == id) {
        final tool = ToolExecution(
          toolName: toolName,
          status: 'running',
          timestamp: DateTime.now(),
        );
        return m.copyWith(toolHistory: [...m.toolHistory, tool]);
      }
      return m;
    }).toList();
  }

  /// 更新最后一条工具执行状态为 done 或 error
  void updateLastToolStatus(String id, String status) {
    state = state.map((m) {
      if (m.id == id && m.toolHistory.isNotEmpty) {
        final updatedHistory = m.toolHistory.toList();
        updatedHistory[updatedHistory.length - 1] =
            updatedHistory.last.copyWith(status: status);
        return m.copyWith(toolHistory: updatedHistory);
      }
      return m;
    }).toList();
  }


  /// 标记流式消息完成
  void finalizeMessage(String id) {
    state = state.map((m) {
      if (m.id == id) {
        return m.copyWith(isStreaming: false);
      }
      return m;
    }).toList();
  }
}

// 输入框文本
final inputController = StateProvider<String>((ref) => '');

// 发送中状态
final isSending = StateProvider<bool>((ref) => false);

// 流式接收状态
final isStreaming = StateProvider<bool>((ref) => false);

// 当前流式消息ID
final streamingMessageId = StateProvider<String?>((ref) => null);

// 聊天加载状态
final chatLoading = StateProvider<bool>((ref) => false);
final historyLoadError = StateProvider<String?>((ref) => null);

// 是否还有更早的历史消息
final hasMoreHistory = StateProvider<bool>((ref) => true);

// Agent 正在执行工具
final isThinking = StateProvider<bool>((ref) => false);
final thinkingTool = StateProvider<String>((ref) => '');


