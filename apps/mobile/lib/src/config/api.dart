class Api {
  // ===== 连接配置 =====
  // 由配对页扫码后写入：host（hotwave 运行时地址）+ 设备密钥。
  // 手机通过 Tailscale 访问主机的 8791 端口（HTTP 与 /ws 同端口）。
  static String _host = '';

  /// 当前主机 origin（无末尾斜杠），如 https://xxx.tailnet.ts.net
  static String get host => _host;

  /// 是否已配置主机
  static bool get configured => _host.isNotEmpty;

  /// 设置主机 origin（PairingStore 在配对成功后调用）
  static void setHost(String host) {
    var h = host.trim();
    while (h.endsWith('/')) {
      h = h.substring(0, h.length - 1);
    }
    _host = h;
  }

  /// API 基址（主机 + /api/）
  static String get baseUrl => '$_host/api/';

  /// 媒体资源 origin（无 /api/ 后缀），用于解析相对资源地址
  static String get mediaBase {
    String b = baseUrl.replaceAll(RegExp(r'api/?$'), '');
    if (b.endsWith('/')) b = b.substring(0, b.length - 1);
    return b;
  }

  /// 相对资源路径 → 完整 URL；已是 http(s) 则原样返回
  static String resolveAssetUrl(String? p) {
    if (p == null || p.isEmpty) return '';
    if (p.startsWith('http://') || p.startsWith('https://')) return p;
    return '$mediaBase$p';
  }

  // 健康检查（配对页探测连通性，无需鉴权）
  static const String health = 'health';

  // 配对（设备密钥替代账号登录）
  static const String pairRedeem = 'pair/redeem';
  static const String pairStatus = 'pair/status';
  static const String pairUnpair = 'pair/unpair';

  // Agent 控制面
  static const String agentState = 'agent/state';
  static const String agentEvents = 'agent/events';
  static const String chatAbort = 'chat/abort';
  static const String approvals = 'approvals';

  // Chat
  static const String chatSend = 'chat/send';
  static const String chatHistory = 'chat/history';

  // Monitor
  static const String monitorAlerts = 'monitor/alerts';
  static const String monitorStatus = 'monitor/status';
  static const String monitorSubscribe = 'monitor/subscribe';
  static const String monitorUnsubscribe = 'monitor/unsubscribe';
  static const String monitorSearchStocks = 'monitor/search-stocks';

  // Stock
  static const String stockSearch = 'stock/search';
  static const String stockDetail = 'stock/detail';
  static const String stockQuote = 'stock/quote';
  static const String stockQuoteBatch = 'stock/quote-batch';
  static const String stockTimeline = 'stock/timeline';
  static const String stockKline = 'stock/kline';
  static const String stockTrades = 'stock/trades';
  static const String stockHot = 'stock/hot';
  static const String stockF10 = 'stock/f10';

  // Trade
  static const String tradesLiquidate = 'trades/liquidate';
  static const String trades = 'trades';
  static const String tradesStats = 'trades/stats';
  static const String tradesStatus = 'trades/status';

  // News
  static const String newsEastmoney = 'news/eastmoney';

  // Heartbeat
  static const String heartbeatReports = 'heartbeat-reports';
  static const String heartbeatReportsUnread = 'heartbeat-reports/unread';
  static const String heartbeatReportsRead = 'heartbeat-reports/read';

  // Watchlist
  static const String watchlist = 'watchlist';

  // Account
  static const String accountSummary = 'account/summary';
  static const String executionLogs = 'execution-logs';
}
