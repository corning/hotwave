import 'package:flutter/material.dart';
import 'package:flutter_svg/flutter_svg.dart';
import 'package:hotwave_app/src/config/api.dart';

/// 用户头像统一渲染组件。
///
/// avatar 字段在 DB 中存相对路径（如 `/defaults/avatars/avatar1.svg` 或
/// `/uploads/avatars/1_xxx.png`）。本组件：
/// - 空头像 → 用 nickname 首字母占位
/// - `.svg` 后缀 → 用 flutter_svg 的 SvgPicture.network 渲染（NetworkImage 无法解析 SVG）
/// - 其它 → 普通 NetworkImage（用户上传的 png/jpg）
class UserAvatar extends StatelessWidget {
  final String? avatar;
  final String? nickname;
  final double radius;
  final Color accent;

  const UserAvatar({
    super.key,
    required this.avatar,
    required this.nickname,
    required this.radius,
    required this.accent,
  });

  @override
  Widget build(BuildContext context) {
    final url = Api.resolveAssetUrl(avatar);

    if (url.isEmpty) {
      return CircleAvatar(
        radius: radius,
        backgroundColor: accent.withOpacity(0.15),
        child: Text(
          (nickname != null && nickname!.isNotEmpty)
              ? nickname![0].toUpperCase()
              : '?',
          style: TextStyle(
            color: accent,
            fontWeight: FontWeight.bold,
            fontSize: radius * 0.7,
          ),
        ),
      );
    }

    if (url.toLowerCase().endsWith('.svg')) {
      return CircleAvatar(
        radius: radius,
        backgroundColor: accent.withOpacity(0.08),
        child: ClipOval(
          child: SvgPicture.network(
            url,
            width: radius * 2,
            height: radius * 2,
            fit: BoxFit.cover,
            placeholderBuilder: (context) => SizedBox(
              width: radius * 2,
              height: radius * 2,
              child: Center(
                child: SizedBox(
                  width: radius,
                  height: radius,
                  child: const CircularProgressIndicator(strokeWidth: 2),
                ),
              ),
            ),
          ),
        ),
      );
    }

    return CircleAvatar(
      radius: radius,
      backgroundColor: accent.withOpacity(0.08),
      backgroundImage: NetworkImage(url),
    );
  }
}
