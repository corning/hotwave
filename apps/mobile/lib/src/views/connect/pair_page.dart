import 'dart:async';

import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile_scanner/mobile_scanner.dart';
import 'package:tdesign_flutter/tdesign_flutter.dart';

import 'package:hotwave_app/src/config/api.dart';
import 'package:hotwave_app/src/store/connection/index.dart';
import 'package:hotwave_app/src/store/global/index.dart';
import 'package:hotwave_app/src/utils/device_info.dart';

/// 鸿蒙原生扫码通道（ArkTS 侧实现，见 ohos/entry/src/main/ets/entryability/EntryAbility.ets）。
///
/// mobile_scanner 没有 OHOS 实现，直接调用会抛 MissingPluginException；
/// 鸿蒙上改走系统 ScanKit：由系统弹出取景界面，返回二维码原文。
const MethodChannel _scanChannel = MethodChannel('hotwave/scan');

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

  /// 鸿蒙走系统 ScanKit；其余平台用 mobile_scanner。
  bool get _useNativeScan => !kIsWeb && DeviceInfo.platform == 'ohos';

  Future<void> _startScan() async {
    // 鸿蒙用系统扫码界面，页面内没有相机预览，因此不能把 _scanning 置 true
    // （旧实现会在这段时间用 _scanner! 渲染 MobileScanner，导致 null check 崩溃）。
    if (_useNativeScan) {
      setState(() => _error = null);
      await _scanNative();
      return;
    }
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
      if (mounted) {
        setState(() {
          _scanning = false;
          // 插件缺失（例如未适配的平台）不是"相机坏了"，提示改用链接配对
          _error = e is MissingPluginException
              ? '当前平台没有内置扫码插件，请改用下方「粘贴配对链接」'
              : '无法打开相机：$e';
        });
      }
    }
  }

  /// 调用鸿蒙原生扫码。用户取消返回 null；通道缺失时给出可执行的降级提示。
  Future<void> _scanNative() async {
    try {
      final raw = await _scanChannel.invokeMethod<String>('scan');
      if (!mounted) return;
      setState(() => _scanning = false);
      if (raw == null || raw.isEmpty) return;
      await _redeem(raw);
    } on MissingPluginException {
      if (!mounted) return;
      setState(() {
        _scanning = false;
        _error = '当前安装包未内置鸿蒙扫码（请用下方「粘贴配对链接」）';
      });
    } on PlatformException catch (e) {
      if (!mounted) return;
      setState(() {
        _scanning = false;
        _error = '扫码失败：${e.message ?? e.code}';
      });
    }
  }

  Future<void> _stopScan() async {
    try {
      await _scanner?.stop();
    } catch (_) {}
    if (mounted) setState(() => _scanning = false);
  }

  /// 从剪贴板取配对链接（鸿蒙上最稳的配对方式）。
  Future<void> _pasteFromClipboard() async {
    try {
      final data = await Clipboard.getData(Clipboard.kTextPlain);
      final text = (data?.text ?? '').trim();
      if (text.isEmpty) {
        setState(() => _error = '剪贴板为空，请先复制主机 hotwave pair 输出的链接');
        return;
      }
      _linkController.text = text;
      await _redeem(text);
    } catch (e) {
      setState(() => _error = '读取剪贴板失败：$e');
    }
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
      await PairingStore.redeem(link,
          deviceName: PairingStore.deviceName ?? '手机');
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
    final result = await PairingStore.unpair();
    if (!mounted) return;

    if (result.outcome == UnpairOutcome.ok) {
      ref.read(connectionProvider.notifier).state =
          const ConnectionInfo(host: '', configured: false);
      setState(() => _busy = false);
      TDToast.showText(
        result.message ?? '已解除配对',
        context: context,
      );
      return;
    }

    if (result.outcome == UnpairOutcome.hostError) {
      setState(() {
        _busy = false;
        _error = '解除配对失败：${result.message ?? '主机拒绝'}';
      });
      return;
    }

    // 主机不可达：给出"强制本机解绑"的明确选择，避免卡在已配对状态
    setState(() => _busy = false);
    final force = await _confirmForceLocalUnpair(result.message ?? '主机不可达');
    if (!mounted || force != true) return;
    await PairingStore.forceUnpairLocal();
    if (!mounted) return;
    ref.read(connectionProvider.notifier).state =
        const ConnectionInfo(host: '', configured: false);
    TDToast.showText('已在本机解除配对（主机侧需执行 hotwave unpair）', context: context);
  }

  Future<bool?> _confirmForceLocalUnpair(String reason) {
    final tc = ref.read(themeColors);
    return showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: tc.card,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
        title: Text('主机不可达',
            style: TextStyle(color: tc.textPrimary, fontSize: 17)),
        content: Text(
          '$reason\n\n是否只解除本机配对？\n'
          '注意：主机可能仍保留旧设备，重新配对前需在主机执行 hotwave unpair。',
          style: TextStyle(color: tc.textSecondary, fontSize: 14, height: 1.5),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(false),
            child: Text('取消', style: TextStyle(color: tc.textTertiary)),
          ),
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(true),
            child: Text('强制解除', style: TextStyle(color: tc.error)),
          ),
        ],
      ),
    );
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
    // 局部变量：让 Dart 做真正的空值提升，避免再次出现 `_scanner!` 运行时崩溃
    final scanner = _scanner;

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
        child: paired
            ? _buildPaired(tc, accent)
            : _buildUnpaired(tc, accent, scanner),
      ),
    );
  }

  Widget _buildPaired(ThemeColors tc, Color accent) {
    return ListView(
      padding: const EdgeInsets.all(20),
      children: [
        Container(
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(
              color: tc.card, borderRadius: BorderRadius.circular(12)),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Icon(Icons.check_circle, color: tc.success, size: 20),
                  const SizedBox(width: 8),
                  Text('已配对',
                      style: TextStyle(
                          fontSize: 16,
                          fontWeight: FontWeight.w600,
                          color: tc.textPrimary)),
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
          Text(_error!,
              style: const TextStyle(color: Color(0xFFE34D59), fontSize: 13)),
        ],
      ],
    );
  }

  Widget _buildUnpaired(
    ThemeColors tc,
    Color accent,
    MobileScannerController? scanner,
  ) {
    return Column(
      children: [
        Expanded(
          // 只有相机预览真正就绪时才渲染 MobileScanner；鸿蒙原生扫码没有 scanner
          child: (_scanning && scanner != null)
              ? Stack(
                  children: [
                    MobileScanner(controller: scanner, onDetect: _onDetect),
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
                        padding: const EdgeInsets.symmetric(
                            horizontal: 14, vertical: 10),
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
                      decoration: BoxDecoration(
                          color: tc.card,
                          borderRadius: BorderRadius.circular(12)),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text('在主机上生成配对信息',
                              style: TextStyle(
                                  fontSize: 15,
                                  fontWeight: FontWeight.w600,
                                  color: tc.textPrimary)),
                          const SizedBox(height: 10),
                          Text(
                            '1. 主机启动运行时：hotwave start\n'
                            '2. 生成配对码：hotwave pair\n'
                            '3. 手机与主机处于同一 Tailscale 网络\n'
                            '4. 扫码，或复制终端里的「配对地址」粘贴到下方',
                            style: TextStyle(
                                fontSize: 13,
                                color: tc.textSecondary,
                                height: 1.8),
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
                    Text('无法扫码时，粘贴主机 hotwave pair 输出的配对地址：',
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
                    Row(
                      children: [
                        Expanded(
                          child: TDButton(
                            text: '使用链接配对',
                            theme: TDButtonTheme.light,
                            onTap: _busy ? null : _pasteLink,
                          ),
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: TDButton(
                            text: '读取剪贴板',
                            theme: TDButtonTheme.light,
                            onTap: _busy ? null : _pasteFromClipboard,
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 20),
                    Text(
                      '配对不需要账号密码。票据 2 分钟有效且只能使用一次；'
                      '若提示「已配对手机」，请在主机执行 hotwave unpair 后重新配对。',
                      style: TextStyle(
                          fontSize: 11, color: tc.textTertiary, height: 1.7),
                    ),
                    if (_error != null) ...[
                      const SizedBox(height: 16),
                      Text(_error!,
                          style: const TextStyle(
                              color: Color(0xFFE34D59), fontSize: 13)),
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
            child:
                Text(k, style: TextStyle(fontSize: 12, color: tc.textTertiary)),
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
