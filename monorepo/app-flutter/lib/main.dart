/// Application entry point: loads env, local cache and config, then launches the app.
library;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_dotenv/flutter_dotenv.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:hive_flutter/hive_flutter.dart';
import 'package:intl/date_symbol_data_local.dart';

import 'core/config/app_config.dart';
import 'core/config/app_router.dart';
import 'core/constants/app_constants.dart';
import 'features/notifications/presentation/push_providers.dart';
import 'shared/themes/app_theme.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await dotenv.load(fileName: AppConstants.envFileName);
  await Hive.initFlutter();
  await Hive.openBox<String>(AppConstants.hiveBoxCache);
  await initializeDateFormatting(AppConstants.locale);
  AppConfig.initialize();
  runApp(const ProviderScope(retry: _noAutomaticRetry, child: AppRoot()));
}

/// Riverpod 3 retries a failed provider up to 10 times with back-off and keeps it in the
/// loading state meanwhile, so a dropped connection showed a spinner for minutes. Every
/// screen already shows the error with a Retry button, so fail at once instead.
Duration? _noAutomaticRetry(int retryCount, Object error) => null;

class AppRoot extends ConsumerWidget {
  const AppRoot({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    ref.watch(pushRegistrationProvider); // registers this device for push while signed in
    return MaterialApp.router(
        title: AppConfig.appName,
        theme: AppTheme.light,
        themeMode: ThemeMode.light,
        routerConfig: ref.watch(routerProvider),
        debugShowCheckedModeBanner: false,
        builder: (context, child) => MediaQuery(
          // Respect user font scaling but cap it to keep layouts usable.
          data: MediaQuery.of(context).copyWith(textScaler: MediaQuery.textScalerOf(context).clamp(maxScaleFactor: 1.3)),
          // Dark icons unless a screen (blue header) asks for white ones.
          child: AnnotatedRegion<SystemUiOverlayStyle>(value: StatusBarStyles.onLight, child: child!),
        ),
      );
  }
}
