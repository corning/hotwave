import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:hotwave_app/src/models/news_item.dart';
import 'package:hotwave_app/src/store/global/index.dart';
import 'package:hotwave_app/src/store/connection/index.dart';
import 'package:hotwave_app/src/views/splash/splash_screen.dart';
import 'package:hotwave_app/src/views/connect/pair_page.dart';
import 'package:hotwave_app/src/views/agent/agent_control_page.dart';
import 'package:hotwave_app/src/views/agent/approval_center_page.dart';
import 'package:hotwave_app/src/views/home/home_page.dart';
import 'package:hotwave_app/src/views/home/chat.dart';
import 'package:hotwave_app/src/views/heartbeat/heartbeat_page.dart';
import 'package:hotwave_app/src/views/user/user_info.dart';
import 'package:hotwave_app/src/views/user/theme_settings_page.dart';
import 'package:hotwave_app/src/views/user/execution_logs_page.dart';
import 'package:hotwave_app/src/views/webview/webview_page.dart';
import 'package:hotwave_app/src/views/market/hot_stocks.dart';
import 'package:hotwave_app/src/views/market/news_detail_page.dart';
import 'package:hotwave_app/src/views/market/stock_news.dart';
import 'package:hotwave_app/src/views/market/monitor_alerts.dart';
import 'package:hotwave_app/src/views/market/hot_rank_page.dart';
import 'package:hotwave_app/src/views/stock/stock_detail.dart';
import 'package:hotwave_app/src/views/stock/stock_search.dart';
import 'package:hotwave_app/src/views/trade/trade_records_page.dart';
import 'package:hotwave_app/src/views/trade/trade_analysis_page.dart';


final _rootNavigatorKey = GlobalKey<NavigatorState>();

/// 是否已完成扫码配对（同步读取 main() 预加载的缓存）。
/// redirect 必须同步，避免 async redirect 造成路由重建与 GlobalKey 重复挂载。
bool _isPaired() => PairingStore.paired;

/// StatefulShellRoute 嵌套导航 Shell
class _ShellScaffold extends ConsumerWidget {
  final StatefulNavigationShell navigationShell;

  const _ShellScaffold({required this.navigationShell});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final tc = ref.watch(themeColors);
    final brandColorValue = ref.watch(brandColor);
    return Scaffold(
      body: navigationShell,
      bottomNavigationBar: BottomNavigationBar(
        currentIndex: navigationShell.currentIndex,
        type: BottomNavigationBarType.fixed,
        backgroundColor: tc.bottomNav,
        selectedItemColor: brandColorValue,
        unselectedItemColor: tc.textTertiary,
        onTap: (index) => navigationShell.goBranch(index),
        items: const [
          BottomNavigationBarItem(
            icon: Icon(Icons.dashboard_outlined),
            activeIcon: Icon(Icons.dashboard),
            label: '驾驶舱',
          ),
          BottomNavigationBarItem(
            icon: Icon(Icons.trending_up_outlined),
            activeIcon: Icon(Icons.trending_up),
            label: '股票',
          ),

          BottomNavigationBarItem(
            icon: Icon(Icons.local_fire_department_outlined),
            activeIcon: Icon(Icons.local_fire_department),
            label: '热点',
          ),
          BottomNavigationBarItem(
            icon: Icon(Icons.person_outline),
            activeIcon: Icon(Icons.person),
            label: '我的',
          ),
        ],
      ),
    );
  }
}

final routers = GoRouter(
  navigatorKey: _rootNavigatorKey,
  initialLocation: '/splash',
  debugLogDiagnostics: true,
  redirect: (context, state) {
    final matched = state.matchedLocation;
    final paired = _isPaired();

    // 未配对：任何页面都先进入扫码配对（splash 除外，启动动画结束后自然跳转）
    if (!paired) {
      return matched == '/connect' || matched == '/splash' ? null : '/connect';
    }

    // 已配对：/connect 作为「配对管理」页保留，其余正常放行
    return null;
  },
  routes: [
    // Splash (启动画面, on top of rootNavigator, no bottom nav)
    GoRoute(
      path: '/splash',
      name: 'splash',
      parentNavigatorKey: _rootNavigatorKey,
      pageBuilder: (context, state) {
        return CustomTransitionPage(
          key: state.pageKey,
          child: const SplashScreen(),
          transitionsBuilder: (context, animation, secondaryAnimation, child) {
            return FadeTransition(
              opacity: CurveTween(curve: Curves.easeInOutCirc).animate(animation),
              child: child,
            );
          },
        );
      },
    ),
    // Auth routes (on top of rootNavigator, no bottom nav)
    GoRoute(
      path: '/connect',
      name: 'connect',
      parentNavigatorKey: _rootNavigatorKey,
      pageBuilder: (context, state) {
        return CustomTransitionPage(
          key: state.pageKey,
          child: const PairPage(),
          transitionsBuilder: (context, animation, secondaryAnimation, child) {
            return FadeTransition(
              opacity: CurveTween(curve: Curves.easeInOutCirc).animate(animation),
              child: child,
            );
          },
        );
      },
    ),
    GoRoute(
      path: '/agent',
      name: 'agentControl',
      parentNavigatorKey: _rootNavigatorKey,
      pageBuilder: (context, state) {
        return CustomTransitionPage(
          key: state.pageKey,
          child: const AgentControlPage(),
          transitionsBuilder: (context, animation, secondaryAnimation, child) {
            return FadeTransition(
              opacity: CurveTween(curve: Curves.easeInOutCirc).animate(animation),
              child: child,
            );
          },
        );
      },
    ),
    GoRoute(
      path: '/approvals',
      name: 'approvals',
      parentNavigatorKey: _rootNavigatorKey,
      pageBuilder: (context, state) {
        return CustomTransitionPage(
          key: state.pageKey,
          child: const ApprovalCenterPage(),
          transitionsBuilder: (context, animation, secondaryAnimation, child) {
            return FadeTransition(
              opacity: CurveTween(curve: Curves.easeInOutCirc).animate(animation),
              child: child,
            );
          },
        );
      },
    ),
    // Chat route (on top of rootNavigator, no bottom nav)
    GoRoute(
      path: '/chat',
      name: 'chat',
      parentNavigatorKey: _rootNavigatorKey,
      pageBuilder: (context, state) {
        return CustomTransitionPage(
          key: state.pageKey,
          child: const ChatPage(),
          transitionsBuilder: (context, animation, secondaryAnimation, child) {
            return FadeTransition(
              opacity: CurveTween(curve: Curves.easeInOutCirc).animate(animation),
              child: child,
            );
          },
        );
      },
    ),
    GoRoute(
      path: '/heartbeat',
      name: 'heartbeat',
      parentNavigatorKey: _rootNavigatorKey,
      pageBuilder: (context, state) {
        return CustomTransitionPage(
          key: state.pageKey,
          child: const HeartbeatPage(),
          transitionsBuilder: (context, animation, secondaryAnimation, child) {
            return FadeTransition(
              opacity: CurveTween(curve: Curves.easeInOutCirc).animate(animation),
              child: child,
            );
          },
        );
      },
    ),
    GoRoute(
      path: '/stock/search',
      name: 'stockSearch',
      parentNavigatorKey: _rootNavigatorKey,
      pageBuilder: (context, state) {
        return CustomTransitionPage(
          key: state.pageKey,
          child: const StockSearchPage(),
          transitionsBuilder: (context, animation, secondaryAnimation, child) {
            return FadeTransition(
              opacity: CurveTween(curve: Curves.easeInOutCirc).animate(animation),
              child: child,
            );
          },
        );
      },
    ),
    GoRoute(
      path: '/stock/detail',
      name: 'stockDetail',
      parentNavigatorKey: _rootNavigatorKey,
      pageBuilder: (context, state) {
        final symbol = state.uri.queryParameters['symbol'] ?? '';
        final name = state.uri.queryParameters['name'] ?? '';
        return CustomTransitionPage(
          key: state.pageKey,
          child: StockDetailPage(symbol: symbol, name: name),
          transitionsBuilder: (context, animation, secondaryAnimation, child) {
            return FadeTransition(
              opacity: CurveTween(curve: Curves.easeInOutCirc).animate(animation),
              child: child,
            );
          },
        );
      },
    ),
    GoRoute(
      path: '/news/detail',
      name: 'newsDetail',
      parentNavigatorKey: _rootNavigatorKey,
      pageBuilder: (context, state) {
        final item = state.extra as NewsItem?;
        return CustomTransitionPage(
          key: state.pageKey,
          child: NewsDetailPage(item: item),
          transitionsBuilder: (context, animation, secondaryAnimation, child) {
            return FadeTransition(
              opacity: CurveTween(curve: Curves.easeInOutCirc).animate(animation),
              child: child,
            );
          },
        );
      },
    ),
    GoRoute(
      path: '/trades',
      name: 'trades',
      parentNavigatorKey: _rootNavigatorKey,
      pageBuilder: (context, state) {
        return CustomTransitionPage(
          key: state.pageKey,
          child: const TradeRecordsPage(),
          transitionsBuilder: (context, animation, secondaryAnimation, child) {
            return FadeTransition(
              opacity: CurveTween(curve: Curves.easeInOutCirc).animate(animation),
              child: child,
            );
          },
        );
      },
    ),
    GoRoute(
      path: '/trades/analysis',
      name: 'tradesAnalysis',
      parentNavigatorKey: _rootNavigatorKey,
      pageBuilder: (context, state) {
        return CustomTransitionPage(
          key: state.pageKey,
          child: const TradeAnalysisPage(),
          transitionsBuilder: (context, animation, secondaryAnimation, child) {
            return FadeTransition(
              opacity: CurveTween(curve: Curves.easeInOutCirc).animate(animation),
              child: child,
            );
          },
        );
      },
    ),
    GoRoute(
      path: '/settings/theme',
      name: 'themeSettings',
      parentNavigatorKey: _rootNavigatorKey,
      pageBuilder: (context, state) {
        return CustomTransitionPage(
          key: state.pageKey,
          child: const ThemeSettingsPage(),
          transitionsBuilder: (context, animation, secondaryAnimation, child) {
            return FadeTransition(
              opacity: CurveTween(curve: Curves.easeInOutCirc).animate(animation),
              child: child,
            );
          },
        );
      },
    ),
    GoRoute(
      path: '/execution-logs',
      name: 'executionLogs',
      parentNavigatorKey: _rootNavigatorKey,
      pageBuilder: (context, state) {
        return CustomTransitionPage(
          key: state.pageKey,
          child: const ExecutionLogsPage(),
          transitionsBuilder: (context, animation, secondaryAnimation, child) {
            return FadeTransition(
              opacity: CurveTween(curve: Curves.easeInOutCirc).animate(animation),
              child: child,
            );
          },
        );
      },
    ),
    GoRoute(
      path: '/monitor',
      name: 'monitor',
      parentNavigatorKey: _rootNavigatorKey,
      pageBuilder: (context, state) {
        return CustomTransitionPage(
          key: state.pageKey,
          child: const MonitorAlertsPage(),
          transitionsBuilder: (context, animation, secondaryAnimation, child) {
            return FadeTransition(
              opacity: CurveTween(curve: Curves.easeInOutCirc).animate(animation),
              child: child,
            );
          },
        );
      },
    ),
    GoRoute(
      path: '/hot-rank',
      name: 'hotRank',
      parentNavigatorKey: _rootNavigatorKey,
      pageBuilder: (context, state) {
        final source = state.uri.queryParameters['source'] ?? 'eastmoney';
        return CustomTransitionPage(
          key: state.pageKey,
          child: HotRankPage(source: source),
          transitionsBuilder: (context, animation, secondaryAnimation, child) {
            return FadeTransition(
              opacity: CurveTween(curve: Curves.easeInOutCirc).animate(animation),
              child: child,
            );
          },
        );
      },
    ),

    GoRoute(
      path: '/webview',
      name: 'webview',
      parentNavigatorKey: _rootNavigatorKey,
      pageBuilder: (context, state) {
        final title = state.uri.queryParameters['title'] ?? '';
        final source = state.uri.queryParameters['source'] ?? '';
        return CustomTransitionPage(
          key: state.pageKey,
          child: WebViewPage(
            title: title,
            source: source,
          ),
          transitionsBuilder: (context, animation, secondaryAnimation, child) {
            return FadeTransition(
              opacity: CurveTween(curve: Curves.easeInOutCirc).animate(animation),
              child: child,
            );
          },
        );
      },
    ),
    // Bottom navigation shell
    StatefulShellRoute.indexedStack(
      builder: (context, state, navigationShell) {
        return _ShellScaffold(navigationShell: navigationShell);
      },
      branches: [
        // Tab 0: Home / Agent列表
        StatefulShellBranch(
          routes: [
            GoRoute(
              path: '/home',
              name: 'home',
              pageBuilder: (context, state) {
                return CustomTransitionPage(
                  key: state.pageKey,
                  child: const HomePage(),
                  transitionsBuilder: (context, animation, secondaryAnimation, child) {
                    return FadeTransition(
                      opacity: CurveTween(curve: Curves.easeInOutCirc).animate(animation),
                      child: child,
                    );
                  },
                );
              },
            ),
          ],
        ),
        // Tab 1: Stocks
        StatefulShellBranch(
          routes: [
            GoRoute(
              path: '/stocks',
              name: 'stocks',
              pageBuilder: (context, state) {
                return CustomTransitionPage(
                  key: state.pageKey,
                  child: const HotStocksPage(),
                  transitionsBuilder: (context, animation, secondaryAnimation, child) {
                    return FadeTransition(
                      opacity: CurveTween(curve: Curves.easeInOutCirc).animate(animation),
                      child: child,
                    );
                  },
                );
              },
            ),
          ],
        ),

        // Tab 3: News
        StatefulShellBranch(
          routes: [
            GoRoute(
              path: '/news',
              name: 'news',
              pageBuilder: (context, state) {
                return CustomTransitionPage(
                  key: state.pageKey,
                  child: const StockNewsPage(),
                  transitionsBuilder: (context, animation, secondaryAnimation, child) {
                    return FadeTransition(
                      opacity: CurveTween(curve: Curves.easeInOutCirc).animate(animation),
                      child: child,
                    );
                  },
                );
              },
            ),
          ],
        ),
        // Tab 5: My
        StatefulShellBranch(
          routes: [
            GoRoute(
              path: '/my',
              name: 'my',
              pageBuilder: (context, state) {
                return CustomTransitionPage(
                  key: state.pageKey,
                  child: const UserInfoPage(),
                  transitionsBuilder: (context, animation, secondaryAnimation, child) {
                    return FadeTransition(
                      opacity: CurveTween(curve: Curves.easeInOutCirc).animate(animation),
                      child: child,
                    );
                  },
                );
              },
            ),
          ],
        ),
      ],
    ),
  ],
);
