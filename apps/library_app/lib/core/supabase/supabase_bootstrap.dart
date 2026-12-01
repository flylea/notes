import 'package:library_app/core/config/app_config.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

Future<void> initializeSupabase(AppConfig config) async {
  if (!config.hasSupabase) {
    return;
  }
  await Supabase.initialize(
    url: config.supabaseUrl,
    publishableKey: config.supabaseAnonKey,
  );
}
