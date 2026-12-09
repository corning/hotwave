/*
* Copyright (c) 2023 Hunan OpenValley Digital Industry Development Co., Ltd.
* Licensed under the Apache License, Version 2.0 (the "License");
* you may not use this file except in compliance with the License.
* You may obtain a copy of the License at
*
*     http://www.apache.org/licenses/LICENSE-2.0
*
* Unless required by applicable law or agreed to in writing, software
* distributed under the License is distributed on an "AS IS" BASIS,
* WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
* See the License for the specific language governing permissions and
* limitations under the License.
*/

import { FlutterAbility, FlutterEngine } from '@ohos/flutter_ohos';
import { GeneratedPluginRegistrant } from '../plugins/GeneratedPluginRegistrant';
import MethodChannel, {
  MethodCallHandler,
  MethodResult
} from '@ohos/flutter_ohos/src/main/ets/plugin/common/MethodChannel';
import MethodCall from '@ohos/flutter_ohos/src/main/ets/plugin/common/MethodCall';
import Log from '@ohos/flutter_ohos/src/main/ets/util/Log';
import { scanBarcode, scanCore } from '@kit.ScanKit';
import { BusinessError } from '@kit.BasicServicesKit';

const TAG = 'HotwaveScan';
/** 与 Dart 侧 pair_page.dart 的 MethodChannel('hotwave/scan') 保持一致 */
const SCAN_CHANNEL = 'hotwave/scan';
/** ScanKit：用户主动取消 */
const SCAN_CANCELLED = 1000500002;

/**
 * 鸿蒙原生扫码桥。
 *
 * mobile_scanner 没有 OHOS 实现，直接调用会抛 MissingPluginException。
 * 这里用系统 ScanKit 弹出取景界面，扫码结果（二维码原文）回传给 Flutter。
 */
class ScanHandler implements MethodCallHandler {
  private ability: FlutterAbility;

  constructor(ability: FlutterAbility) {
    this.ability = ability;
  }

  async onMethodCall(call: MethodCall, result: MethodResult): Promise<void> {
    if (call.method !== 'scan') {
      result.notImplemented();
      return;
    }
    try {
      const scanResult = await scanBarcode.startScanForResult(this.ability.context, {
        scanTypes: [scanCore.ScanType.QR_CODE]
      });
      result.success(scanResult.originalValue);
    } catch (e) {
      const err = e as BusinessError;
      if (err.code === SCAN_CANCELLED) {
        // 取消不是错误：回 null，Dart 侧静默复位
        result.success(null);
        return;
      }
      Log.e(TAG, `scan failed: code=${err.code} message=${err.message}`);
      result.error(String(err.code ?? 'scan_failed'), err.message ?? 'scan failed', null);
    }
  }
}

export default class EntryAbility extends FlutterAbility {
  configureFlutterEngine(flutterEngine: FlutterEngine) {
    super.configureFlutterEngine(flutterEngine)
    GeneratedPluginRegistrant.registerWith(flutterEngine)

    // 自定义扫码通道：不依赖第三方插件 har，只用系统 ScanKit
    const channel = new MethodChannel(
      flutterEngine.getDartExecutor().getBinaryMessenger(),
      SCAN_CHANNEL
    );
    channel.setMethodCallHandler(new ScanHandler(this));
  }
}
