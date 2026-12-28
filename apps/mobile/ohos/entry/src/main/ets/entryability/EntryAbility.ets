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
import { picker, fileIo } from '@kit.CoreFileKit';
import { util } from '@kit.ArkTS';

const TAG = 'HotwaveScan';
/** 与 Dart 侧 pair_page.dart 的 MethodChannel('hotwave/scan') 保持一致 */
const SCAN_CHANNEL = 'hotwave/scan';
/** 与 Dart 侧 chat.dart 的 MethodChannel('hotwave/files') 保持一致 */
const FILES_CHANNEL = 'hotwave/files';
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

/**
 * 鸿蒙原生文档选择桥。
 *
 * file_picker 没有 OHOS 实现，直接调用会抛 MissingPluginException。
 * 这里用系统 DocumentViewPicker 选择 PDF / Word / 文本文件，读取为 base64 回传 Flutter，
 * 由 Dart 侧统一做类型、大小校验并发送给运行时。
 */
class FilePickerHandler implements MethodCallHandler {
  private ability: FlutterAbility;

  constructor(ability: FlutterAbility) {
    this.ability = ability;
  }

  async onMethodCall(call: MethodCall, result: MethodResult): Promise<void> {
    if (call.method !== 'pick') {
      result.notImplemented();
      return;
    }
    try {
      const max = Number(call.argument('max') ?? 5);
      const options = new picker.DocumentSelectOptions();
      options.maxSelectNumber = Math.max(1, Math.min(5, max));
      options.fileSuffixFilters = [
        '.pdf', '.doc', '.docx', '.txt', '.md', '.csv', '.json',
        '.log', '.xml', '.yml', '.yaml', '.html', '.htm',
        '.ini', '.cfg', '.conf', '.sql'
      ];
      const documentPicker = new picker.DocumentViewPicker(this.ability.context);
      const uris: Array<string> = await documentPicker.select(options);
      const files: Array<Map<string, string>> = [];
      for (const uri of uris) {
        let name = uri.substring(uri.lastIndexOf('/') + 1);
        try {
          name = decodeURIComponent(name);
        } catch (e) {
          /* 保留原始文件名 */
        }
        const file = fileIo.openSync(uri, fileIo.OpenMode.READ_ONLY);
        try {
          const stat = fileIo.statSync(file.fd);
          if (stat.size > 15 * 1024 * 1024) {
            result.error('too_large', `文件过大：${name}（上限 15 MB）`, null);
            return;
          }
          const buffer = new ArrayBuffer(stat.size);
          fileIo.readSync(file.fd, buffer);
          const base64 = new util.Base64Helper().encodeToStringSync(new Uint8Array(buffer));
          const item = new Map<string, string>();
          item.set('name', name);
          item.set('data', base64);
          files.push(item);
        } finally {
          fileIo.closeSync(file);
        }
      }
      result.success(files);
    } catch (e) {
      const err = e as BusinessError;
      Log.e(TAG, `pick files failed: code=${err.code} message=${err.message}`);
      result.error(String(err.code ?? 'pick_failed'), err.message ?? 'pick files failed', null);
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

    const filesChannel = new MethodChannel(
      flutterEngine.getDartExecutor().getBinaryMessenger(),
      FILES_CHANNEL
    );
    filesChannel.setMethodCallHandler(new FilePickerHandler(this));
  }
}
