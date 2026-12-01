import 'dart:convert';

import 'package:quote_card/features/quote/data/quote_api.dart';
import 'package:quote_card/features/quote/domain/quote.dart';
import 'package:shared_preferences/shared_preferences.dart';

abstract interface class QuoteStore {
  Future<List<Quote>> loadHistory();

  Future<void> saveHistory(List<Quote> quotes);

  Future<Set<String>> loadFavorites();

  Future<void> saveFavorites(Set<String> ids);
}

class SharedPreferencesQuoteStore implements QuoteStore {
  SharedPreferencesQuoteStore(this._preferences);

  static const _historyKey = 'quote_history_v1';
  static const _favoritesKey = 'quote_favorites_v1';
  final SharedPreferences _preferences;

  @override
  Future<List<Quote>> loadHistory() async {
    final raw = _preferences.getString(_historyKey);
    if (raw == null || raw.isEmpty) {
      return const [];
    }
    try {
      final decoded = jsonDecode(raw);
      if (decoded is! List<Object?>) {
        return const [];
      }
      return decoded
          .whereType<Map<Object?, Object?>>()
          .map(
            (item) => Quote.fromJson(
              item.map((key, value) => MapEntry(key.toString(), value)),
            ),
          )
          .toList(growable: false);
    } on FormatException {
      return const [];
    }
  }

  @override
  Future<void> saveHistory(List<Quote> quotes) async {
    final raw = jsonEncode(
      quotes.map((quote) => quote.toJson()).toList(growable: false),
    );
    await _preferences.setString(_historyKey, raw);
  }

  @override
  Future<Set<String>> loadFavorites() async {
    return (_preferences.getStringList(_favoritesKey) ?? const []).toSet();
  }

  @override
  Future<void> saveFavorites(Set<String> ids) async {
    await _preferences.setStringList(_favoritesKey, ids.toList()..sort());
  }
}

abstract interface class QuoteRepository {
  Future<Quote> fetch();

  List<Quote> get history;

  Set<String> get favoriteIds;

  Future<void> load();

  Future<void> clearHistory();

  Quote? findById(String id);

  bool isFavorite(String id);

  Future<void> setFavorite(String id, {required bool value});
}

class QuoteRepositoryImpl implements QuoteRepository {
  QuoteRepositoryImpl({
    required this.source,
    this.store,
    this.maxHistory = 50,
  });

  final QuoteSource source;
  final QuoteStore? store;
  final int maxHistory;
  final List<Quote> _history = [];
  final Set<String> _favoriteIds = {};

  @override
  List<Quote> get history => List.unmodifiable(_history);

  @override
  Set<String> get favoriteIds => Set.unmodifiable(_favoriteIds);

  @override
  Future<Quote> fetch() async {
    final quote = await source.fetch();
    _history.removeWhere((item) => item.id == quote.id);
    _history.insert(0, quote);
    if (_history.length > maxHistory) {
      _history.removeRange(maxHistory, _history.length);
    }
    await _persistHistory();
    return quote;
  }

  @override
  Future<void> load() async {
    final loadedHistory = await store?.loadHistory() ?? const <Quote>[];
    final loadedFavorites = await store?.loadFavorites() ?? const <String>{};
    _history
      ..clear()
      ..addAll(loadedHistory.take(maxHistory));
    _favoriteIds
      ..clear()
      ..addAll(
        loadedFavorites.where(
          (id) => _history.any((quote) => quote.id == id),
        ),
      );
  }

  @override
  Future<void> clearHistory() async {
    _history.clear();
    _favoriteIds.clear();
    await Future.wait([
      _persistHistory(),
      _persistFavorites(),
    ]);
  }

  @override
  Quote? findById(String id) {
    for (final quote in _history) {
      if (quote.id == id) {
        return quote;
      }
    }
    return null;
  }

  @override
  bool isFavorite(String id) => _favoriteIds.contains(id);

  @override
  Future<void> setFavorite(String id, {required bool value}) async {
    final changed = value ? _favoriteIds.add(id) : _favoriteIds.remove(id);
    if (!changed) {
      return;
    }
    try {
      await _persistFavorites();
    } on Object {
      if (value) {
        _favoriteIds.remove(id);
      } else {
        _favoriteIds.add(id);
      }
      rethrow;
    }
  }

  Future<void> _persistHistory() async {
    await store?.saveHistory(_history);
  }

  Future<void> _persistFavorites() async {
    await store?.saveFavorites(_favoriteIds);
  }
}

class MemoryQuoteRepository implements QuoteRepository {
  MemoryQuoteRepository({
    List<Quote> initial = const [],
    Set<String> favorites = const {},
  }) : _history = List.of(initial),
       _favoriteIds = {...favorites};

  final List<Quote> _history;
  final Set<String> _favoriteIds;
  int fetchCount = 0;

  @override
  List<Quote> get history => List.unmodifiable(_history);

  @override
  Set<String> get favoriteIds => Set.unmodifiable(_favoriteIds);

  @override
  Future<Quote> fetch() async {
    fetchCount++;
    final quote = _history.isEmpty
        ? const Quote(id: 'fallback', text: '保持简单。', author: '佚名')
        : _history[fetchCount % _history.length];
    if (!_history.any((item) => item.id == quote.id)) {
      _history.insert(0, quote);
    }
    return quote;
  }

  @override
  Future<void> load() async {}

  @override
  Future<void> clearHistory() async {
    _history.clear();
    _favoriteIds.clear();
  }

  @override
  Quote? findById(String id) {
    for (final quote in _history) {
      if (quote.id == id) {
        return quote;
      }
    }
    return null;
  }

  @override
  bool isFavorite(String id) => _favoriteIds.contains(id);

  @override
  Future<void> setFavorite(String id, {required bool value}) async {
    if (value) {
      _favoriteIds.add(id);
    } else {
      _favoriteIds.remove(id);
    }
  }
}
