import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile_scanner/mobile_scanner.dart';
import 'package:tdesign_flutter/tdesign_flutter.dart';

import 'package:hotwave_app/src/config/api.dart';
import 'package:hotwave_app/src/store/connection/index.dart';
import 'package:hotwave_app/src/store/global/index.dart';

/// 扫码配对页（单用户 + 设备密钥，无账号登录）。
///
/// 流程：主机执行 `hotwave pair` → 显示二维码（`https://host/pair#t=ticket`）
/// → 本页扫码 → POST /api/pair/redeem → 保存 host + deviceSecret → 进入首页。
/// 同一实例只允许一部手机；换机需先在主机执行 `hotwave unpair`。
class PairPage extends ConsumerStatefulWidget {
  const PairPage({super.key});

  @override
  ConsumerState<PairPage> createState() => _PairPageState();
}

class _PairPageState extends ConsumerState<PairPage> {
  MobileScannerController? _scanner;
  bool _scanning = false;
  bool _busy = false;
  String? _error;
  final _linkController = TextEditingController();

  @override
  void dispose() {
    _scanner?.dispose();
    _linkController.dispose();
    super.dispose();
  }

  Future<void> _startScan() async {
    setState(() {
      _error = null;
      _scanning = true;
    });
    _scanner ??= MobileScannerController(
      detectionSpeed: DetectionSpeed.noDuplicates,
      formats: const [BarcodeFormat.qrCode],
    );
    try {
      await _scanner!.start();
    } catch (e) {
      setState(() {
        _scanning = false;
        _error = '无法打开相机：$e';
      });
    }
  }

  Future<void> _stopScan() async {
    try {
      await _scanner?.stop();
    } catch (_) {}
    if (mounted) setState(() => _scanning = false);
  }

  void _onDetect(BarcodeCapture capture) {
    if (_busy || capture.barcodes.isEmpty) return;
    final raw = capture.barcodes.first.rawValue;
    if (raw == null || raw.isEmpty) return;
    _redeem(raw);
  }

  Future<void> _redeem(String raw) async {
    final link = PairingStore.parsePairLink(raw);
    if (link == null) {
      if (mounted) setState(() => _error = '二维码内容无效：需要主机 hotwave pair 生成的配对链接');
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    await _stopScan();
    try {
      await PairingStore.redeem(link, deviceName: PairingStore.deviceName ?? '手机');
      if (!mounted) return;
      ref.read(connectionProvider.notifier).state = ConnectionInfo(
        host: Api.host,
        configured: true,
      );
      TDToast.showText('配对成功', context: context);
      context.go('/home');
    } catch (e) {
      final msg = e.toString().replaceFirst('Exception: ', '');
      if (mounted) {
        setState(() {
          _busy = false;
          _error = msg;
        });
      }
    }
  }

  Future<void> _unpair() async {
    setState(() {
      _busy = true;
      _error = null;
    });
    final error = await PairingStore.unpair();
    if (!mounted) return;
    if (error != null) {
      setState(() {
        _busy = false;
        _error = '解除配对失败：$error';
      });
      return;
    }
    ref.read(connectionProvider.notifier).state =
        const ConnectionInfo(host: '', configured: false);
    setState(() => _busy = false);
    TDToast.showText('已解除配对', context: context);
  }

  Future<void> _pasteLink() async {
    final text = _linkController.text.trim();
    if (text.isEmpty) {
      setState(() => _error = '请粘贴配对链接（形如 https://host/pair#t=...）');
      return;
    }
    await _redeem(text);
  }

  @override
  Widget build(BuildContext context) {
    final tc = ref.watch(themeColors);
    final accent = ref.watch(brandColor);
    final paired = PairingStore.paired;

    return Scaffold(
      backgroundColor: tc.surface,
      appBar: AppBar(
        backgroundColor: tc.appBar,
        elevation: 0,
        centerTitle: true,
        automaticallyImplyLeading: false,
        title: Text(paired ? '配对管理' : '扫码配对',
            style: TextStyle(color: tc.textPrimary, fontSize: 17)),
      ),
      body: SafeArea(
        child: paired ? _buildPaired(tc, accent) : _buildUnpaired(tc, accent),
      ),
    );
  }

  Widget _buildPaired(ThemeColors tc, Color accent) {
    return ListView(
      padding: const EdgeInsets.all(20),
      children: [
        Container(
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(color: tc.card, borderRadius: BorderRadius.circular(12)),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Icon(Icons.check_circle, color: tc.success, size: 20),
                  const SizedBox(width: 8),
                  Text('已配对', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w600, color: tc.textPrimary)),
                ],
              ),
              const SizedBox(height: 12),
              _kv(tc, '主机', Api.host),
              _kv(tc, '设备', PairingStore.deviceName ?? '手机'),
              _kv(tc, '说明', '同一实例只允许一部手机'),
            ],
          ),
        ),
        const SizedBox(height: 16),
        Text(
          '更换手机：先在主机执行 hotwave unpair，再执行 hotwave pair，然后用新手机扫码。',
          style: TextStyle(fontSize: 12, color: tc.textTertiary, height: 1.7),
        ),
        const SizedBox(height: 20),
        TDButton(
          text: '解除本机配对',
          theme: TDButtonTheme.light,
          onTap: _busy ? null : _unpair,
        ),
        if (_error != null) ...[
          const SizedBox(height: 16),
          Text(_error!, style: const TextStyle(color: Color(0xFFE34D59), fontSize: 13)),
        ],
      ],
    );
  }

  Widget _buildUnpaired(ThemeColors tc, Color accent) {
    return Column(
      children: [
        Expanded(
          child: _scanning
              ? Stack(
                  children: [
                    MobileScanner(controller: _scanner!, onDetect: _onDetect),
                    Positioned(
                      top: 12,
                      right: 12,
                      child: IconButton(
                        icon: const Icon(Icons.close, color: Colors.white),
                        onPressed: _stopScan,
                      ),
                    ),
                    Align(
                      alignment: Alignment.bottomCenter,
                      child: Container(
                        margin: const EdgeInsets.all(20),
                        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                        decoration: BoxDecoration(
                          color: Colors.black54,
                          borderRadius: BorderRadius.circular(10),
                        ),
                        child: const Text(
                          '将主机 hotwave pair 显示的二维码放入取景框',
                          style: TextStyle(color: Colors.white, fontSize: 12),
                        ),
                      ),
                    ),
                  ],
                )
              : ListView(
                  padding: const EdgeInsets.all(20),
                  children: [
                    Container(
                      padding: const EdgeInsets.all(16),
                      decoration: BoxDecoration(color: tc.card, borderRadius: BorderRadius.circular(12)),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text('在主机上生成二维码', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w600, color: tc.textPrimary)),
                          const SizedBox(height: 10),
                          Text(
                            '1. 主机启动运行时：hotwave start\n'
                            '2. 生成配对码：hotwave pair\n'
                            '3. 手机与主机处于同一 Tailscale 网络\n'
                            '4. 用下方按钮扫码',
                            style: TextStyle(fontSize: 13, color: tc.textSecondary, height: 1.8),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 20),
                    TDButton(
                      text: '扫码配对',
                      theme: TDButtonTheme.primary,
                      size: TDButtonSize.large,
                      onTap: _busy ? null : _startScan,
                    ),
                    const SizedBox(height: 16),
                    Text('或在无法使用相机时粘贴配对链接：',
                        style: TextStyle(fontSize: 12, color: tc.textTertiary)),
                    const SizedBox(height: 8),
                    TDInput(
                      type: TDInputType.normal,
                      controller: _linkController,
                      leftLabel: '链接',
                      hintText: 'https://host/pair#t=...',
                      textStyle: TextStyle(color: tc.textPrimary),
                      hintTextStyle: TextStyle(color: tc.textTertiary),
                      needClear: true,
                    ),
                    const SizedBox(height: 12),
                    TDButton(
                      text: '使用链接配对',
                      theme: TDButtonTheme.light,
                      onTap: (_busy) ? null : _pasteLink,
                    ),
                    const SizedBox(height: 20),
                    Text(
                      '配对不需要账号密码。票据 2 分钟有效且只能使用一次；'
                      '若提示「已配对手机」，请在主机执行 hotwave unpair 后重新配对。',
                      style: TextStyle(fontSize: 11, color: tc.textTertiary, height: 1.7),
                    ),
                    if (_error != null) ...[
                      const SizedBox(height: 16),
                      Text(_error!, style: const TextStyle(color: Color(0xFFE34D59), fontSize: 13)),
                    ],
                    if (_busy) ...[
                      const SizedBox(height: 20),
                      const Center(child: CircularProgressIndicator()),
                    ],
                  ],
                ),
        ),
      ],
    );
  }

  Widget _kv(ThemeColors tc, String k, String v) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SizedBox(
            width: 56,
            child: Text(k, style: TextStyle(fontSize: 12, color: tc.textTertiary)),
          ),
          Expanded(
            child: Text(v,
                style: TextStyle(fontSize: 12, color: tc.textSecondary)),
          ),
        ],
      ),
    );
  }
}
