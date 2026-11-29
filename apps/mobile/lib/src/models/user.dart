class User {
  final int? id;
  final String? phone;
  final String? nickname;
  final String? avatar;
  final String? token;
  final String? refreshToken;

  User({
    this.id,
    this.phone,
    this.nickname,
    this.avatar,
    this.token,
    this.refreshToken,
  });

  factory User.fromJson(Map<String, dynamic> json) {
    return User(
      id: json['id'],
      phone: json['phone'],
      nickname: json['nickname'],
      avatar: json['avatar'],
      token: json['token'],
      refreshToken: json['refreshToken'],
    );
  }

  Map<String, dynamic> toJson() {
    return {
      'id': id,
      'phone': phone,
      'nickname': nickname,
      'avatar': avatar,
      'token': token,
      'refreshToken': refreshToken,
    };
  }
}
