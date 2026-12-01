import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:library_app/features/auth/domain/auth_state.dart';
import 'package:library_app/features/auth/presentation/auth_controller.dart';
import 'package:material_ui/material_ui.dart';

class SplashPage extends ConsumerWidget {
  const SplashPage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final auth = ref.watch(authControllerProvider);
    return Scaffold(
      body: Center(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const CircularProgressIndicator(),
            const SizedBox(height: 16),
            Text(
              auth.status == AuthStatus.restoring ? '正在恢复会话' : '准备中',
            ),
          ],
        ),
      ),
    );
  }
}
