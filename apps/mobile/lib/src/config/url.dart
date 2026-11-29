import 'api.dart';

/// 在线 H5 及外部页面地址集中配置
///
/// 帮助、关于等页面由 mobile_h5 提供。**不再硬编码某个固定域名**：
///  1) 构建时用 --dart-define=H5_BASE=https://h5.example.com 指向你自己部署的 mobile_h5；
///  2) 未指定时回落到用户自己的主机 origin（hotwave_server），避免把页面依赖绑到发布者机器。
class AppUrls {
  /// H5 站点地址（无末尾斜杠语义由调用方拼接）
  static String get h5Base {
    const override = String.fromEnvironment('H5_BASE');
    if (override.isNotEmpty) {
      var h = override;
      while (h.endsWith('/')) {
        h = h.substring(0, h.length - 1);
      }
      return h;
    }
    return Api.host;
  }

  /// 帮助中心
  static String get help => '$h5Base/#/help';

  /// 关于热浪金融
  static String get about => '$h5Base/#/about';
}
