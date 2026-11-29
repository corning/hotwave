/// 东财 7X24 小时快讯条目。
/// time 为东财返回的北京时间字符串（如 "2026-07-05 08:44:10"），不做时区转换。
class NewsItem {
  final String id;
  final String title;
  final String summary;
  final String time;
  final int commentCount;
  final List<String> images;

  NewsItem({
    required this.id,
    required this.title,
    required this.summary,
    required this.time,
    required this.commentCount,
    required this.images,
  });

  factory NewsItem.fromJson(Map<String, dynamic> json) {
    return NewsItem(
      id: json['id']?.toString() ?? '',
      title: json['title']?.toString() ?? '',
      summary: json['summary']?.toString() ?? '',
      time: json['time']?.toString() ?? '',
      commentCount: (json['commentCount'] as num?)?.toInt() ?? 0,
      images:
          (json['images'] as List?)?.map((e) => e.toString()).toList() ??
          const [],
    );
  }
}
