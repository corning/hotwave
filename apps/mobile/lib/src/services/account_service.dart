import 'package:dio/dio.dart';

import 'package:hotwave_app/src/config/api.dart';
import 'package:hotwave_app/src/models/account_summary.dart';
import 'package:hotwave_app/src/utils/http_util.dart';

class AccountService {
  static Future<AccountSummary> getSummary({required String mode}) async {
    final http = HttpUtil.getInstance();
    // 真实账户首次查询需要券商登录（含验证码识别），明显慢于普通接口；
    // 默认 9s 的 receiveTimeout 会直接超时，这里单独放宽。
    Response? response;
    try {
      response = await http?.dio?.get(
        Api.accountSummary,
        queryParameters: {'mode': mode},
        options: Options(
          receiveTimeout: mode == 'live'
              ? const Duration(seconds: 40)
              : const Duration(seconds: 12),
          connectTimeout: const Duration(seconds: 10),
        ),
      );
    } on DioException catch (e) {
      // 4xx/5xx 由网络层抛出；把服务端的 error 文案透传给用户，其余给可读提示
      response = e.response;
      if (response == null) {
        throw Exception(
          mode == 'live' ? '真实账户查询超时或网络不通（需主机能登录券商）' : '账户查询超时或网络不通',
        );
      }
    }
    if (response?.statusCode == 200) {
      final payload = response?.data?['payload'];
      if (payload != null) {
        return AccountSummary.fromJson(payload as Map<String, dynamic>);
      }
    }
    throw Exception(HttpUtil.serverError(response, '获取账户资产失败'));
  }
}
