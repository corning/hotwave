import 'package:hotwave_app/src/config/api.dart';
import 'package:hotwave_app/src/models/account_summary.dart';
import 'package:hotwave_app/src/utils/http_util.dart';

class AccountService {
  static Future<AccountSummary> getSummary({required String mode}) async {
    final response = await HttpUtil.getInstance()?.get(
      Api.accountSummary,
      {'mode': mode},
    );
    if (response?.statusCode == 200) {
      final payload = response?.data?['payload'];
      if (payload != null) {
        return AccountSummary.fromJson(payload as Map<String, dynamic>);
      }
    }
    throw Exception(HttpUtil.serverError(response, '获取账户资产失败'));
  }
}
