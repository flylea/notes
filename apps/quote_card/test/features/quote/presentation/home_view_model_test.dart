import 'package:flutter_test/flutter_test.dart';
import 'package:quote_card/features/quote/data/quote_repository.dart';
import 'package:quote_card/features/quote/domain/quote.dart';
import 'package:quote_card/features/quote/presentation/home_view_model.dart';

class _FailingRepository implements QuoteRepository {
  @override
  List<Quote> get history => const [];

  @override
  Set<String> get favoriteIds => const {};

  @override
  Future<void> clearHistory() async {}

  @override
  Future<Quote> fetch() async => throw Exception('网络不可用');

  @override
  Quote? findById(String id) => null;

  @override
  Future<void> load() async {}

  @override
  bool isFavorite(String id) => false;

  @override
  Future<void> setFavorite(String id, {required bool value}) async {}
}

class _FailingFavoriteRepository extends MemoryQuoteRepository {
  _FailingFavoriteRepository()
    : super(
        initial: const [Quote(id: '1', text: 'A', author: '甲')],
      );

  @override
  Future<void> setFavorite(String id, {required bool value}) async {
    throw Exception('磁盘不可写');
  }
}

void main() {
  test('loads first quote and exposes ready state', () async {
    final viewModel = HomeViewModel(
      repository: MemoryQuoteRepository(
        initial: const [Quote(id: '1', text: 'A', author: '甲')],
      ),
    );

    await viewModel.init();

    expect(viewModel.state, isA<QuoteData>());
    expect(viewModel.current?.text, 'A');
  });

  test('moves to error state and can retry', () async {
    final viewModel = HomeViewModel(repository: _FailingRepository());

    await viewModel.init();

    expect(viewModel.state, isA<QuoteError>());
    expect((viewModel.state as QuoteError).message, contains('网络不可用'));
  });

  test('selecting a history quote updates current', () async {
    final viewModel = HomeViewModel(
      repository: MemoryQuoteRepository(
        initial: const [
          Quote(id: '1', text: 'A', author: '甲'),
          Quote(id: '2', text: 'B', author: '乙'),
        ],
      ),
    );
    await viewModel.init();

    viewModel.select(viewModel.history.last);

    expect(viewModel.current?.id, '2');
    expect(viewModel.state, isA<QuoteData>());
    expect((viewModel.state as QuoteData).isFavorite, isFalse);
  });

  test('toggles favorite optimistically', () async {
    final viewModel = HomeViewModel(
      repository: MemoryQuoteRepository(
        initial: const [Quote(id: '1', text: 'A', author: '甲')],
      ),
    );
    await viewModel.init();

    expect(await viewModel.toggleFavorite(), isTrue);
    expect((viewModel.state as QuoteData).isFavorite, isTrue);
    expect(viewModel.repository.isFavorite('1'), isTrue);
  });

  test('rolls favorite back when persistence fails', () async {
    final viewModel = HomeViewModel(repository: _FailingFavoriteRepository());
    await viewModel.init();

    expect(await viewModel.toggleFavorite(), isFalse);
    expect((viewModel.state as QuoteData).isFavorite, isFalse);
  });
}
