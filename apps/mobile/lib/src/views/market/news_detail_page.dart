import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:hotwave_app/src/models/news_item.dart';
import 'package:hotwave_app/src/store/global/index.dart';

/// 资讯详情页：展示东财快讯全文（私有部署，不含评论）。
class NewsDetailPage extends ConsumerWidget {
  final NewsItem? item;
  const NewsDetailPage({super.key, this.item});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final tc = ref.watch(themeColors);
    final news = item;
    if (news == null) {
      return Scaffold(
        backgroundColor: tc.surface,
        appBar: AppBar(
          backgroundColor: tc.appBar,
          elevation: 0,
          iconTheme: IconThemeData(color: tc.textPrimary),
          title: Text('资讯详情',
              style: TextStyle(
                  color: tc.textPrimary,
                  fontSize: 17,
                  fontWeight: FontWeight.w600)),
        ),
        body: Center(
            child: Text('资讯不存在', style: TextStyle(color: tc.textSecondary))),
      );
    }
    // 东财 time 已是北京时间，截取显示，不做时区转换。
    final timeStr =
        news.time.length >= 16 ? news.time.substring(5, 16) : news.time;
    final imageUrls = news.images.where((u) => u.startsWith('http')).toList();

    return Scaffold(
      backgroundColor: tc.surface,
      appBar: AppBar(
        backgroundColor: tc.appBar,
        elevation: 0,
        centerTitle: true,
        iconTheme: IconThemeData(color: tc.textPrimary),
        title: Text('资讯详情',
            style: TextStyle(
                color: tc.textPrimary,
                fontSize: 17,
                fontWeight: FontWeight.w600)),
      ),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(16, 12, 16, 80),
        children: [
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: tc.card,
              borderRadius: BorderRadius.circular(12),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  news.title,
                  style: TextStyle(
                      fontSize: 18,
                      fontWeight: FontWeight.w600,
                      color: tc.textPrimary,
                      height: 1.5),
                ),
                const SizedBox(height: 10),
                Row(
                  children: [
                    Icon(Icons.access_time, size: 13, color: tc.textTertiary),
                    const SizedBox(width: 4),
                    Text(timeStr,
                        style: TextStyle(
                            fontSize: 12, color: tc.textTertiary)),
                  ],
                ),
                if (news.summary.isNotEmpty) ...[
                  const SizedBox(height: 12),
                  Text(news.summary,
                      style: TextStyle(
                          fontSize: 15,
                          color: tc.textPrimary,
                          height: 1.7)),
                ],
                if (imageUrls.isNotEmpty) ...[
                  const SizedBox(height: 12),
                  ...imageUrls.map((url) => Padding(
                        padding: const EdgeInsets.only(bottom: 8),
                        child: ClipRRect(
                          borderRadius: BorderRadius.circular(8),
                          child: Image.network(url),
                        ),
                      )),
                ],
              ],
            ),
          ),
        ],
      ),
    );
  }
}
