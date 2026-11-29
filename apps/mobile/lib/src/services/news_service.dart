import 'package:hotwave_app/src/config/api.dart';
import 'package:hotwave_app/src/models/news_item.dart';
import 'package:hotwave_app/src/utils/http_util.dart';

/// 东财资讯分页结果：sortEnd 为下一页游标（null/空表示无更多）。
class NewsPage {
  final List<NewsItem> rows;
  final String? sortEnd;
  final bool hasMore;
  const NewsPage({required this.rows, this.sortEnd, required this.hasMore});
}

class NewsService {
  /// 拉取东财 7X24 小时快讯。首页 sortEnd 为空，翻页传上一页返回的 sortEnd。
  static Future<NewsPage> fetchEastmoneyNews({
    int size = 10,
    String? sortEnd,
  }) async {
    final params = <String, dynamic>{
      'size': size,
      if (sortEnd != null && sortEnd.isNotEmpty) 'sortEnd': sortEnd,
    };
    final response =
        await HttpUtil.getInstance()?.get(Api.newsEastmoney, params);
    final payload = response?.data?['payload'] as Map?;
    final rows = (payload?['rows'] as List?)
            ?.map((e) => NewsItem.fromJson(Map<String, dynamic>.from(e)))
            .toList() ??
        const <NewsItem>[];
    return NewsPage(
      rows: rows,
      sortEnd: payload?['sortEnd']?.toString(),
      hasMore: payload?['hasMore'] == true,
    );
  }
}
