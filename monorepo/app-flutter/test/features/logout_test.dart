// Logging out must always end the session, with push registration alive as it is in the app.
import 'dart:async';

import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter_dotenv/flutter_dotenv.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:app_flutter/core/config/app_config.dart';
import 'package:app_flutter/core/constants/app_constants.dart';
import 'package:app_flutter/features/auth/data/auth_repository.dart';
import 'package:app_flutter/features/auth/domain/auth_entity.dart';
import 'package:app_flutter/features/auth/presentation/auth_provider.dart';
import 'package:app_flutter/features/notifications/data/push_repository.dart';
import 'package:app_flutter/features/notifications/presentation/push_providers.dart';

const _user = AppUser(id: 5, name: 'Test Customer', mobile: '9000000005', userType: 'CUSTOMER', roles: ['CUSTOMER'], customerId: 1);

class _FakeAuthRepository extends AuthRepository {
  _FakeAuthRepository(this.calls, {this.fails = false});
  final List<String> calls;
  final bool fails;

  @override
  Future<AppUser?> restoreSession() async => _user;

  @override
  Future<void> logout() async {
    calls.add('logout');
    if (fails) throw Exception('storage error');
  }
}

class _FakeMessaging extends PushMessaging {
  @override
  Future<String?> token() async => 'device-token';
  @override
  Stream<String> get onTokenRefresh => const Stream.empty();
  @override
  Stream<RemoteMessage> get onForegroundMessage => const Stream.empty();
  @override
  Stream<RemoteMessage> get onOpened => const Stream.empty();
}

class _FakeDevices extends DeviceTokenRepository {
  _FakeDevices(this.calls, this.onUnregister);
  final List<String> calls;
  final Future<void> Function() onUnregister;

  @override
  Future<void> register(String token) async {}

  @override
  Future<void> unregister(String token) {
    calls.add('unregister');
    return onUnregister();
  }
}

Future<(ProviderContainer, List<String>)> _signedIn(WidgetTester tester, {Future<void> Function()? onUnregister, bool logoutFails = false}) async {
  final calls = <String>[];
  final container = ProviderContainer(overrides: [
    authRepositoryProvider.overrideWithValue(_FakeAuthRepository(calls, fails: logoutFails)),
    pushMessagingProvider.overrideWithValue(_FakeMessaging()),
    deviceTokenRepositoryProvider.overrideWithValue(_FakeDevices(calls, onUnregister ?? () async {})),
  ]);
  addTearDown(container.dispose);
  container.listen(pushRegistrationProvider, (_, __) {});
  await tester.pump(const Duration(milliseconds: 10));
  await tester.pump(const Duration(milliseconds: 10));
  expect(container.read(authControllerProvider).status, AuthStatus.authenticated);
  return (container, calls);
}

void main() {
  setUpAll(() {
    dotenv.loadFromString(envString: 'API_BASE_URL=http://127.0.0.1:9/api/v1\nASSET_BASE_URL=http://127.0.0.1:9\nAPP_ENV=test');
    AppConfig.initialize();
  });

  testWidgets('unregisters this device, then signs out', (tester) async {
    final (container, calls) = await _signedIn(tester);
    await container.read(authControllerProvider.notifier).logout();
    expect(calls, ['unregister', 'logout']);
    await tester.pump(const Duration(milliseconds: 10)); // lets listeners of the signed-out state run
    expect(container.read(authControllerProvider).status, AuthStatus.unauthenticated);
  });

  testWidgets('still signs out when unregistering fails', (tester) async {
    final (container, calls) = await _signedIn(tester, onUnregister: () async => throw Exception('offline'));
    await container.read(authControllerProvider.notifier).logout();
    expect(calls, ['unregister', 'logout']);
    await tester.pump(const Duration(milliseconds: 10)); // lets listeners of the signed-out state run
    expect(container.read(authControllerProvider).status, AuthStatus.unauthenticated);
  });

  testWidgets('does not wait forever for a server that never answers', (tester) async {
    final (container, calls) = await _signedIn(tester, onUnregister: () => Completer<void>().future);
    final done = container.read(authControllerProvider.notifier).logout();
    await tester.pump(Limits.logoutHookTimeout + const Duration(milliseconds: 50));
    await done;
    expect(calls, ['unregister', 'logout']);
    await tester.pump(const Duration(milliseconds: 10)); // lets listeners of the signed-out state run
    expect(container.read(authControllerProvider).status, AuthStatus.unauthenticated);
  });

  testWidgets('leaves the signed-in screens even if clearing local data fails', (tester) async {
    final (container, _) = await _signedIn(tester, logoutFails: true);
    await container.read(authControllerProvider.notifier).logout();
    await tester.pump(const Duration(milliseconds: 10)); // lets listeners of the signed-out state run
    expect(container.read(authControllerProvider).status, AuthStatus.unauthenticated);
  });
}
