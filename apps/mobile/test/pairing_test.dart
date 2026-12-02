import 'package:flutter_test/flutter_test.dart';
import 'package:hotwave_app/src/store/connection/index.dart';

void main() {
  group('PairingStore.parsePairLink', () {
    test('合法 #t= 配对二维码', () {
      final link = PairingStore.parsePairLink(
          'https://hotwave.tailnet.ts.net:8443/pair#t=ticket-123');
      expect(link, isNotNull);
      expect(link!.host, 'https://hotwave.tailnet.ts.net:8443');
      expect(link.ticket, 'ticket-123');
    });

    test('裸 ticket（fragment 无 t=）', () {
      final link =
          PairingStore.parsePairLink('https://hotwave.tailnet.ts.net/pair#abc');
      expect(link, isNotNull);
      expect(link!.ticket, 'abc');
    });

    test('非法 scheme 返回 null', () {
      expect(PairingStore.parsePairLink('ftp://host/pair#t=abc'), isNull);
      expect(PairingStore.parsePairLink('hotwave://host/pair#t=abc'), isNull);
    });

    test('空串 / 无 ticket 返回 null', () {
      expect(PairingStore.parsePairLink(''), isNull);
      expect(PairingStore.parsePairLink('   '), isNull);
      expect(PairingStore.parsePairLink('https://host/pair'), isNull);
      expect(PairingStore.parsePairLink('https://host/pair#t='), isNull);
    });
  });

  group('PairingStore.normalize', () {
    test(':8443 不再被强制成 http（Tailscale serve 通常为 https）', () {
      expect(PairingStore.normalize('hotwave.tailnet.ts.net:8443'),
          'https://hotwave.tailnet.ts.net:8443');
    });

    test('localhost 允许 http', () {
      expect(PairingStore.normalize('localhost:8791'),
          'http://localhost:8791');
      expect(PairingStore.normalize('127.0.0.1:8791'),
          'http://127.0.0.1:8791');
    });

    test('局域网 IP 允许 http', () {
      expect(PairingStore.normalize('192.168.1.20:8791'),
          'http://192.168.1.20:8791');
      expect(PairingStore.normalize('10.0.0.8:8791'),
          'http://10.0.0.8:8791');
    });

    test('显式 http:// 被尊重', () {
      expect(PairingStore.normalize('http://hotwave.tailnet.ts.net:8443'),
          'http://hotwave.tailnet.ts.net:8443');
    });

    test('末尾斜杠与 /api 后缀剥离', () {
      expect(PairingStore.normalize('https://hotwave.tailnet.ts.net:8443/api/'),
          'https://hotwave.tailnet.ts.net:8443');
      expect(PairingStore.normalize('localhost:8791/api'), 'http://localhost:8791');
      expect(PairingStore.normalize('  https://host/  '), 'https://host');
    });
  });
}
