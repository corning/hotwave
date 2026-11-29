/// 用户权限快照（来自 `GET /api/app/permissions`，黑白名单 + 功能白名单）。
///
/// 服务端强制校验是主防线，本快照用于客户端体验层：
/// 路由守卫（[blockedPages]）、操作禁用（[blockedActions]）、功能灰度（[featureFlags]）。
class UserPermissions {
  /// 是否被全局封禁（用户/手机/设备命中 block+all）
  final bool blocked;
  final List<String> blockedPages;
  final List<String> blockedActions;

  /// 功能白名单：放行的 feature → true；未列出 = 未放行
  final Map<String, bool> featureFlags;

  const UserPermissions({
    required this.blocked,
    this.blockedPages = const [],
    this.blockedActions = const [],
    this.featureFlags = const {},
  });

  /// 页面是否可访问
  bool canAccessPage(String path) => !blockedPages.contains(path);

  /// 操作是否可执行（如 trade_liquidate）
  bool canDo(String action) => !blockedActions.contains(action);

  /// 新功能是否已白名单放开
  bool featureEnabled(String name) => featureFlags[name] == true;

  factory UserPermissions.fromJson(Map<String, dynamic> json) {
    return UserPermissions(
      blocked: json['blocked'] == true,
      blockedPages: (json['blockedPages'] as List?)
              ?.map((e) => e.toString())
              .toList() ??
          const [],
      blockedActions: (json['blockedActions'] as List?)
              ?.map((e) => e.toString())
              .toList() ??
          const [],
      featureFlags: (json['featureFlags'] as Map?)
              ?.map((k, v) => MapEntry(k.toString(), v == true)) ??
          const {},
    );
  }
}
