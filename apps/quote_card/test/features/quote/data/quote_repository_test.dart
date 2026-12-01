import 'package:flutter_test/flutter_test.dart';
import 'package:quote_card/features/quote/data/quote_api.dart';
import 'package:quote_card/features/quote/data/quote_repository.dart';
import 'package:quote_card/features/quote/domain/quote.dart';

class _FakeSource implements QuoteSource {
  _FakeSource(this.quotes);

  final List<Quote> quotes;
  int index = 0;

  @override
  void close() {}

  @override
  Future<Quote> fetch() async {
    final quote = quotes[index % quotes.length];
    index++;
    return quote;
  }
}

class _FailingSource implements QuoteSource {
  @override
  void close() {}

  @override
  Future<Quote> fetch() async {
    throw const QuoteApiException('网络不可用');
  }
}

class _MemoryStore implements QuoteStore {
  List<Quote> history = [];
  Set<String> favorites = {};

  @override
  Future<List<Quote>> loadHistory() async => List.of(history);

  @override
  Future<void> saveHistory(List<Quote> quotes) async {
    history = List.of(quotes);
  }

  @override
  Future<Set<String>> loadFavorites() async => Set.of(favorites);

  @override
  Future<void> saveFavorites(Set<String> ids) async {
    favorites = Set.of(ids);
  }
}

void main() {
  test('fetch adds newest quote and deduplicates by id', () async {
    final repository = QuoteRepositoryImpl(
      source: _FakeSource(const [
        Quote(id: '1', text: 'A', author: '甲'),
        Quote(id: '2', text: 'B', author: '乙'),
        Quote(id: '1', text: 'A', author: '甲'),
      ]),
    );

    await repository.fetch();
    await repository.fetch();
    await repository.fetch();

    expect(repository.history.map((quote) => quote.id), ['1', '2']);
  });

  test('keeps only maxHistory items', () async {
    final repository = QuoteRepositoryImpl(
      source: _FakeSource(
        List.generate(
          5,
          (index) => Quote(id: '$index', text: '$index', author: '甲'),
        ),
      ),
      maxHistory: 3,
    );

    for (var index = 0; index < 5; index++) {
      await repository.fetch();
    }

    expect(repository.history, hasLength(3));
  });

  test('propagates source failure without writing history', () async {
    final repository = QuoteRepositoryImpl(source: _FailingSource());

    await expectLater(repository.fetch(), throwsA(isA<QuoteApiException>()));
    expect(repository.history, isEmpty);
  });

  test('persists and reloads favorites', () async {
    final store = _MemoryStore();
    final repository = QuoteRepositoryImpl(
      source: _FakeSource(const [
        Quote(id: '1', text: 'A', author: '甲'),
      ]),
      store: store,
    );
    await repository.fetch();

    await repository.setFavorite('1', value: true);

    expect(store.favorites, {'1'});

    final restored = QuoteRepositoryImpl(
      source: _FakeSource(const []),
      store: store,
    );
    await restored.load();

    expect(restored.isFavorite('1'), isTrue);
  });

  test('drops favorite ids that no longer have a cached quote', () async {
    final store = _MemoryStore()..favorites = {'missing'};
    final repository = QuoteRepositoryImpl(
      source: _FakeSource(const []),
      store: store,
    );

    await repository.load();

    expect(repository.favoriteIds, isEmpty);
  });
}
