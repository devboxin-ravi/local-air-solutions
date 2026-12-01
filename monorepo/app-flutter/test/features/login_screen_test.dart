// The sign-in screen must lay out without overflow on small phones, with large text and with the
// keyboard open, for both the password and the OTP step.
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:app_flutter/core/constants/app_constants.dart';
import 'package:app_flutter/features/auth/domain/auth_entity.dart';
import 'package:app_flutter/features/auth/presentation/auth_provider.dart';
import 'package:app_flutter/features/auth/presentation/login_screen.dart';
import 'package:app_flutter/shared/themes/app_theme.dart';

class _FakeAuth extends AuthController {
  _FakeAuth(this._initial);
  final AuthState _initial;
  @override
  AuthState build() => _initial;
}

Future<void> _pump(WidgetTester tester, {required Size size, double scale = 1, double keyboard = 0, AuthState state = AuthState.signedOut}) async {
  await tester.binding.setSurfaceSize(size);
  addTearDown(() => tester.binding.setSurfaceSize(null));
  await tester.pumpWidget(ProviderScope(
    overrides: [authControllerProvider.overrideWith(() => _FakeAuth(state))],
    child: MaterialApp(
      theme: AppTheme.light,
      builder: (_, child) => MediaQuery(
        data: MediaQueryData(
          size: size,
          textScaler: TextScaler.linear(scale),
          viewInsets: EdgeInsets.only(bottom: keyboard),
          padding: const EdgeInsets.only(top: 32),
        ),
        child: child!,
      ),
      home: const LoginScreen(),
    ),
  ));
  await tester.pump(const Duration(milliseconds: 500));
}

void main() {
  for (final size in const [Size(360, 640), Size(412, 915), Size(900, 1200)]) {
    for (final scale in const [1.0, 1.3]) {
      for (final keyboard in const [0.0, 280.0]) {
        testWidgets('renders at $size, text x$scale, keyboard $keyboard', (tester) async {
          await _pump(tester, size: size, scale: scale, keyboard: keyboard);
          expect(tester.takeException(), isNull);
          expect(find.text(LoginTexts.title), findsOneWidget);
        });
      }
    }
  }

  testWidgets('empty submit shows validation messages', (tester) async {
    await _pump(tester, size: const Size(412, 915));
    await tester.ensureVisible(find.text(LoginTexts.signIn));
    await tester.pump();
    await tester.tap(find.text(LoginTexts.signIn));
    await tester.pump(const Duration(milliseconds: 300));
    expect(find.text(Messages.required), findsOneWidget);
    expect(find.text(LoginTexts.passwordRequired), findsOneWidget);
  });

  testWidgets('OTP step renders', (tester) async {
    await _pump(tester, size: const Size(360, 640), state: const AuthState(status: AuthStatus.otpRequired, pendingUserId: 1));
    expect(tester.takeException(), isNull);
    expect(find.text(LoginTexts.otpTitle), findsOneWidget);
  });
}
