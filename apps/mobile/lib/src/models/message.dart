class ToolExecution {
  final String toolName;
  final String status; // 'running' | 'done' | 'error'
  final DateTime timestamp;

  ToolExecution({
    required this.toolName,
    required this.status,
    required this.timestamp,
  });

  factory ToolExecution.fromJson(Map<String, dynamic> json) {
    return ToolExecution(
      toolName: json['toolName'] ?? '',
      status: json['status'] ?? 'running',
      timestamp: json['timestamp'] != null
          ? DateTime.tryParse(json['timestamp']) ?? DateTime.now()
          : DateTime.now(),
    );
  }

  Map<String, dynamic> toJson() {
    return {
      'toolName': toolName,
      'status': status,
      'timestamp': timestamp.toIso8601String(),
    };
  }

  ToolExecution copyWith({
    String? toolName,
    String? status,
    DateTime? timestamp,
  }) {
    return ToolExecution(
      toolName: toolName ?? this.toolName,
      status: status ?? this.status,
      timestamp: timestamp ?? this.timestamp,
    );
  }
}

class ChatAttachment {
  final String name;
  final String mimeType;
  final String kind; // 'image' | 'pdf' | 'docx' | 'doc' | 'text'
  final int size;

  /// 仅图片有：data:image/...;base64,...（历史展示用）
  final String? dataUrl;

  const ChatAttachment({
    required this.name,
    required this.mimeType,
    required this.kind,
    this.size = 0,
    this.dataUrl,
  });

  factory ChatAttachment.fromJson(Map<String, dynamic> json) {
    return ChatAttachment(
      name: (json['name'] ?? '').toString(),
      mimeType: (json['mimeType'] ?? 'application/octet-stream').toString(),
      kind: (json['kind'] ?? 'text').toString(),
      size: (json['size'] as num?)?.toInt() ?? 0,
      dataUrl: json['dataUrl'] as String?,
    );
  }

  Map<String, dynamic> toJson() {
    return {
      'name': name,
      'mimeType': mimeType,
      'kind': kind,
      'size': size,
      if (dataUrl != null) 'dataUrl': dataUrl,
    };
  }
}

class Message {
  final String id;
  final String content;
  final String role; // 'user' or 'assistant'
  final String agentId;
  final String? agentName;
  final DateTime timestamp;
  final bool isStreaming;
  final String? errorMessage;
  final String thinkingContent;
  final List<ToolExecution> toolHistory;
  final List<ChatAttachment> attachments;

  Message({
    required this.id,
    required this.content,
    required this.role,
    required this.agentId,
    this.agentName,
    required this.timestamp,
    this.isStreaming = false,
    this.errorMessage,
    this.thinkingContent = '',
    this.toolHistory = const [],
    this.attachments = const [],
  });

  factory Message.fromJson(Map<String, dynamic> json) {
    return Message(
      id: json['id'],
      content: json['content'] ?? '',
      role: json['role'] ?? 'assistant',
      agentId: json['agentId'] ?? '',
      agentName: json['agentName'],
      timestamp: json['timestamp'] != null
          ? DateTime.tryParse(json['timestamp']) ?? DateTime.now()
          : DateTime.now(),
      isStreaming: json['isStreaming'] ?? false,
      errorMessage: json['errorMessage'],
      thinkingContent: json['thinkingContent'] ?? '',
      toolHistory: (json['toolHistory'] as List<dynamic>?)
              ?.map((e) => ToolExecution.fromJson(e as Map<String, dynamic>))
              .toList() ??
          [],
      attachments: (json['attachments'] as List<dynamic>?)
              ?.whereType<Map>()
              .map((e) => ChatAttachment.fromJson(Map<String, dynamic>.from(e)))
              .toList() ??
          const [],
    );
  }

  Map<String, dynamic> toJson() {
    return {
      'id': id,
      'content': content,
      'role': role,
      'agentId': agentId,
      'agentName': agentName,
      'timestamp': timestamp.toIso8601String(),
      'isStreaming': isStreaming,
      'errorMessage': errorMessage,
      'thinkingContent': thinkingContent,
      'toolHistory': toolHistory.map((e) => e.toJson()).toList(),
      'attachments': attachments.map((e) => e.toJson()).toList(),
    };
  }

  Message copyWith({
    String? id,
    String? content,
    String? role,
    String? agentId,
    String? agentName,
    DateTime? timestamp,
    bool? isStreaming,
    String? errorMessage,
    String? thinkingContent,
    List<ToolExecution>? toolHistory,
    List<ChatAttachment>? attachments,
  }) {
    return Message(
      id: id ?? this.id,
      content: content ?? this.content,
      role: role ?? this.role,
      agentId: agentId ?? this.agentId,
      agentName: agentName ?? this.agentName,
      timestamp: timestamp ?? this.timestamp,
      isStreaming: isStreaming ?? this.isStreaming,
      errorMessage: errorMessage ?? this.errorMessage,
      thinkingContent: thinkingContent ?? this.thinkingContent,
      toolHistory: toolHistory ?? this.toolHistory,
      attachments: attachments ?? this.attachments,
    );
  }
}
