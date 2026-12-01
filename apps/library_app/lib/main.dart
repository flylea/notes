import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:library_app/app.dart';
import 'package:library_app/core/config/app_config.dart';
import 'package:library_app/core/supabase/supabase_bootstrap.dart';
import 'package:library_app/features/books/data/supabase_book_repository.dart';
import 'package:library_app/features/books/presentation/book_list_controller.dart';
import 'package:material_ui/material_ui.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  final config = AppConfig.fromEnvironment();
  await initializeSupabase(config);
  runApp(
    ProviderScope(
      overrides: [
        appConfigProvider.overrideWithValue(config),
        if (config.hasSupabase)
          bookRepositoryProvider.overrideWithValue(
            SupabaseBookRepository(Supabase.instance.client),
          ),
      ],
      child: const LibraryApp(),
    ),
  );
}
