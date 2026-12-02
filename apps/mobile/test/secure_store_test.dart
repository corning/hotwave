import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:hotwave_app/src/utils/secure_store.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUp(() {
    SharedPreferences.setMockInitialValues(<String, Object>{});
  });

  test('安全存储不可用时降级 SharedPreferences 读写删', () async {
    // flutter test 环境没有 flutter_secure_storage 平台实现（OHOS 同理），
    // 首次写入应捕获 MissingPluginException 并降级，返回 false。
    final storedSecurely = await SecureStore.write('TEST_KEY', 'secret-value');
    expect(storedSecurely, isFalse);
    expect(SecureStore.usingSecureStorage, isFalse);

    expect(await SecureStore.read('TEST_KEY'), 'secret-value');

    await SecureStore.delete('TEST_KEY');
    expect(await SecureStore.read('TEST_KEY'), isNull);

    final prefs = await SharedPreferences.getInstance();
    expect(prefs.getString('TEST_KEY'), isNull);
  });
}
