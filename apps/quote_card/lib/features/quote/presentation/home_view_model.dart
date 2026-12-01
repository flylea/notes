import 'dart:collection';

import 'package:material_ui/material_ui.dart';
import 'package:quote_card/features/quote/data/quote_repository.dart';
import 'package:quote_card/features/quote/domain/quote.dart';

sealed class QuoteViewState {
  const QuoteViewState();
}

final class QuoteInitial extends QuoteViewState {
  const QuoteInitial();
}

final class QuoteLoading extends QuoteViewState {
  const QuoteLoading({this.previous});

  final Quote? previous;
}

final class QuoteData extends QuoteViewState {
  const QuoteData(this.quote, {required this.isFavorite});

  final Quote quote;
  final bool isFavorite;
}

final class QuoteEmpty extends QuoteViewState {
  const QuoteEmpty();
}

final class QuoteError extends QuoteViewState {
  const QuoteError(this.message, {this.previous});

  final String message;
  final Quote? previous;
}

class HomeViewModel extends ChangeNotifier {
  HomeViewModel({required this.repository});

  final QuoteRepository repository;

  QuoteViewState _state = const QuoteInitial();
  bool _disposed = false;

  QuoteViewState get state => _state;
  UnmodifiableListView<Quote> get history =>
      UnmodifiableListView<Quote>(repository.history);
  bool get isLoading => _state is QuoteLoading;

  Quote? get current => switch (_state) {
    QuoteData(:final quote) => quote,
    QuoteLoading(:final previous) => previous,
    QuoteError(:final previous) => previous,
    QuoteInitial() || QuoteEmpty() => null,
  };

  Future<void> init() async {
    await repository.load();
    if (repository.history.isNotEmpty) {
      final quote = repository.history.first;
      _state = QuoteData(
        quote,
        isFavorite: repository.isFavorite(quote.id),
      );
      _notify();
      return;
    }
    await loadNext();
  }

  Future<void> loadNext() async {
    if (_state is QuoteLoading) {
      return;
    }
    final previous = current;
    _state = QuoteLoading(previous: previous);
    _notify();
    try {
      final quote = await repository.fetch();
      _state = QuoteData(
        quote,
        isFavorite: repository.isFavorite(quote.id),
      );
    } on Object catch (error) {
      _state = QuoteError(error.toString(), previous: previous);
    }
    _notify();
  }

  void select(Quote quote) {
    _state = QuoteData(
      quote,
      isFavorite: repository.isFavorite(quote.id),
    );
    _notify();
  }

  Quote? findById(String id) => repository.findById(id);

  bool isFavorite(String id) => repository.isFavorite(id);

  Future<bool> toggleFavorite() async {
    final currentState = _state;
    if (currentState is! QuoteData) {
      return false;
    }
    final quote = currentState.quote;
    final next = !currentState.isFavorite;
    _state = QuoteData(quote, isFavorite: next);
    _notify();
    try {
      await repository.setFavorite(quote.id, value: next);
      return true;
    } on Object {
      _state = currentState;
      _notify();
      return false;
    }
  }

  Future<void> clearHistory() async {
    await repository.clearHistory();
    _state = const QuoteEmpty();
    _notify();
  }

  void _notify() {
    if (!_disposed) {
      notifyListeners();
    }
  }

  @override
  void dispose() {
    _disposed = true;
    super.dispose();
  }
}
