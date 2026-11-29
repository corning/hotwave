class Agent {
  final String id;
  final String name;
  final String description;
  final String? iconUrl;
  final bool isDefault;
  final String? connectedAt;
  final bool connected;
  final int unreadCount;

  Agent({
    required this.id,
    required this.name,
    required this.description,
    this.iconUrl,
    this.isDefault = false,
    this.connectedAt,
    this.connected = false,
    this.unreadCount = 0,
  });

  factory Agent.fromJson(Map<String, dynamic> json) {
    return Agent(
      id: json['id'],
      name: json['name'],
      description: json['description'] ?? '',
      iconUrl: json['iconUrl'],
      isDefault: json['isDefault'] ?? false,
      connectedAt: json['connectedAt'],
      connected: json['connected'] ?? false,
      unreadCount: json['unreadCount'] ?? 0,
    );
  }

  Map<String, dynamic> toJson() {
    return {
      'id': id,
      'name': name,
      'description': description,
      'iconUrl': iconUrl,
      'isDefault': isDefault,
      'connectedAt': connectedAt,
      'connected': connected,
      'unreadCount': unreadCount,
    };
  }

  Agent copyWith({
    String? id,
    String? name,
    String? description,
    String? iconUrl,
    bool? isDefault,
    String? connectedAt,
    bool? connected,
    int? unreadCount,
  }) {
    return Agent(
      id: id ?? this.id,
      name: name ?? this.name,
      description: description ?? this.description,
      iconUrl: iconUrl ?? this.iconUrl,
      isDefault: isDefault ?? this.isDefault,
      connectedAt: connectedAt ?? this.connectedAt,
      connected: connected ?? this.connected,
      unreadCount: unreadCount ?? this.unreadCount,
    );
  }
}
