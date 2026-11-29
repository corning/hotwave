import 'dart:convert';
import 'dart:developer' as developer;

import 'package:shared_preferences/shared_preferences.dart';

class Tools {
  static Future<void> setGlobalData(String key, dynamic value) async {
    final preferences = await SharedPreferences.getInstance();
    if (value is String) {
      await preferences.setString(key, value);
    } else if (value is bool) {
      await preferences.setBool(key, value);
    } else if (value is int) {
      await preferences.setInt(key, value);
    } else if (value is double) {
      await preferences.setDouble(key, value);
    } else if (value is List<String>) {
      await preferences.setStringList(key, value);
    }
  }

  static Future<String?> getGlobalData(String key) async {
    final preferences = await SharedPreferences.getInstance();
    return preferences.getString(key);
  }

  static Future<void> setJsonData(String key, Map<String, dynamic> json) async {
    try {
      String jsonString = jsonEncode(json);
      await setGlobalData(key, jsonString);
    } catch (e) {
      developer.log(e.toString());
    }
  }

  static Future<Map<String, dynamic>> getJsonData(String key) async {
    var res = <String, dynamic>{};
    final preferences = await SharedPreferences.getInstance();
    try {
      String? jsonString = preferences.getString(key);
      if (jsonString != null) {
        res = jsonDecode(jsonString);
      }
    } catch (e) {
      developer.log(e.toString());
    }
    return res;
  }

  static Future<void> removeData(String key) async {
    final preferences = await SharedPreferences.getInstance();
    await preferences.remove(key);
  }
}
