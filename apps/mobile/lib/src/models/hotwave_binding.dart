/// hotwave 实例与用户的绑定关系。
class HotwaveBinding {
  final int id;
  final int userId;
  final String bindingId;
  final String label;
  final String status; // active | revoked
  final String? lastSeenAt;
  final String createdAt;
  final String? revokedAt;

  HotwaveBinding({
    required this.id,
    required this.userId,
    required this.bindingId,
    required this.label,
    required this.status,
    required this.lastSeenAt,
    required this.createdAt,
    required this.revokedAt,
  });

  bool get isActive => status == 'active';

  factory HotwaveBinding.fromJson(Map<String, dynamic> json) {
    return HotwaveBinding(
      id: (json['id'] as num?)?.toInt() ?? 0,
      userId: (json['userId'] as num?)?.toInt() ?? (json['user_id'] as num?)?.toInt() ?? 0,
      bindingId: json['bindingId']?.toString() ?? json['binding_id']?.toString() ?? '',
      label: json['label']?.toString() ?? '',
      status: json['status']?.toString() ?? 'active',
      lastSeenAt: json['lastSeenAt']?.toString() ?? json['last_seen_at']?.toString(),
      createdAt: json['createdAt']?.toString() ?? json['created_at']?.toString() ?? '',
      revokedAt: json['revokedAt']?.toString() ?? json['revoked_at']?.toString(),
    );
  }
}

/// 创建绑定返回（secret 明文仅此一次）
class CreatedBinding {
  final int id;
  final String bindingId;
  final String secret;
  final String label;
  final String createdAt;

  CreatedBinding({
    required this.id,
    required this.bindingId,
    required this.secret,
    required this.label,
    required this.createdAt,
  });

  factory CreatedBinding.fromJson(Map<String, dynamic> json) {
    return CreatedBinding(
      id: (json['id'] as num?)?.toInt() ?? 0,
      bindingId: json['bindingId']?.toString() ?? '',
      secret: json['secret']?.toString() ?? '',
      label: json['label']?.toString() ?? '',
      createdAt: json['createdAt']?.toString() ?? '',
    );
  }
}
