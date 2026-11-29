class WatchlistItem {
  final int id;
  final int userId;
  final String symbol;
  final String name;
  final String market;
  final String type;
  final String note;
  final int sortOrder;
  final String createdAt;
  final String updatedAt;

  WatchlistItem({
    required this.id,
    required this.userId,
    required this.symbol,
    required this.name,
    required this.market,
    required this.type,
    required this.note,
    required this.sortOrder,
    required this.createdAt,
    required this.updatedAt,
  });

  factory WatchlistItem.fromJson(Map<String, dynamic> json) {
    return WatchlistItem(
      id: (json['id'] as num?)?.toInt() ?? 0,
      userId: (json['user_id'] as num?)?.toInt() ?? (json['userId'] as num?)?.toInt() ?? 0,
      symbol: json['symbol']?.toString() ?? '',
      name: json['name']?.toString() ?? '',
      market: json['market']?.toString() ?? '',
      type: json['type']?.toString() ?? 'stock',
      note: json['note']?.toString() ?? '',
      sortOrder: (json['sort_order'] as num?)?.toInt() ?? (json['sortOrder'] as num?)?.toInt() ?? 0,
      createdAt: json['created_at']?.toString() ?? json['createdAt']?.toString() ?? '',
      updatedAt: json['updated_at']?.toString() ?? json['updatedAt']?.toString() ?? '',
    );
  }
}
