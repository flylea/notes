import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:library_app/features/books/data/mock_book_repository.dart';
import 'package:library_app/features/books/presentation/book_list_controller.dart';

final onlineProvider = NotifierProvider<OnlineController, bool>(
  OnlineController.new,
);

class OnlineController extends Notifier<bool> {
  @override
  bool build() => true;

  void setOnline(bool online) {
    state = online;
    final repository = ref.read(bookRepositoryProvider);
    if (repository is MockBookRepository) {
      repository.online = online;
    }
  }
}
