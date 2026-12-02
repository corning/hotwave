# 扫码配对与客户端接入

HotWave 是单用户 Agent：一台主机运行运行时，一部手机通过扫码绑定。没有账号、密码、注册和权限体系。

## 1. 主机侧准备

1. 主机与手机加入同一个 **Tailscale** tailnet。
2. 主机暴露单端口（HTTP 与 `/ws` 共用 8791）：

   ```bash
   tailscale serve --bg --https=443 http://127.0.0.1:8791
   ```

3. 反代请求不会被当作本机回环：远程 `/api` 与 `/ws` 必须携带设备密钥或管理员 Token；首次启动会自动生成 `HOTWAVE_GW_TOKEN`（`AGENT_RUNTIME_TOKEN` 仅旧部署兼容）。

4. 在主机 `.env` 中声明二维码使用的主机地址：

   ```env
   HOTWAVE_PUBLIC_URL=https://<host>.tailnet.ts.net
   ```

5. 启动运行时并生成配对码：

   ```bash
   hotwave start
   hotwave pair            # 终端打印二维码 + 链接（2 分钟有效、单次使用）
   ```

## 2. 配对协议

```
主机: POST /api/pair/ticket（仅本机 / 管理 Token）
  → { url: "https://host/pair#t=<ticket>", expiresAt }

手机: 扫码解析 host + ticket
  → POST https://host/api/pair/redeem
     { ticket, deviceName, platform }
  → { deviceId, deviceSecret }

后续请求: Authorization: Bearer <deviceSecret>
```

- 票据：120 秒、单次使用；失败 5 次锁定 10 分钟。
- 设备密钥：主机只存 SHA-256 哈希；手机存系统钥匙串或本地安全存储。
- 解绑：`POST /api/pair/unpair`（或主机 `hotwave unpair`），立即失效。
- 免鉴权仅限真回环（源地址回环、无 X-Forwarded-* 等代理头、Host 为 localhost/127.0.0.1）；Tailscale serve 反代请求必须携带设备密钥或管理员 Token。
- 手机端设备密钥优先存 Keychain/Keystore，OHOS 无插件时降级本地安全存储。

## 3. 单手机约束

- 表 `devices` 上使用部分唯一索引：`role='mobile' AND revoked_at IS NULL`。
- 已配对时执行 `hotwave pair` 返回 409，并提示先 `hotwave unpair`。
- 换机流程：主机 `hotwave unpair` → `hotwave pair` → 新手机扫码。
- 设备丢失时，主机侧 CLI 是唯一恢复路径（需要物理访问）。

## 4. 客户端接入

- 手机客户端：`apps/mobile`（Flutter），支持相机扫码；无相机时可用「粘贴配对链接」。
- 桌面端：`apps/desktop`（预留），本机回环直接连接，可复用网关 Token。
- 接口契约见 [client-api.md](client-api.md)。
