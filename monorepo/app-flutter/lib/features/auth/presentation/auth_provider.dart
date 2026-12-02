/// Auth state providers (Riverpod). Delegates to AuthRepository.
library;

import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/config/app_config.dart';
import '../../../core/constants/app_constants.dart';

import '../../../core/network/api_client.dart';
import '../data/auth_repository.dart';
import '../domain/auth_entity.dart';

final authRepositoryProvider = Provider<AuthRepository>((_) => AuthRepository());

final authControllerProvider = NotifierProvider<AuthController, AuthState>(AuthController.new);

class AuthController extends Notifier<AuthState> {
  StreamSubscription<void>? _expiredSub;

  /// Runs while the session is still valid, just before logging out. Set by features that depend
  /// on this provider (push registration): reading them from here would be a circular dependency.
  Future<void> Function()? beforeLogout;

  AuthRepository get _repo => ref.read(authRepositoryProvider);

  @override
  AuthState build() {
    _expiredSub = ApiClient.instance.onSessionExpired.listen((_) => state = AuthState.signedOut);
    ref.onDispose(() => _expiredSub?.cancel());
    Future.microtask(_restore);
    return AuthState.unknown;
  }

  Future<void> _restore() async {
    try {
      final user = await _repo.restoreSession();
      if (user != null && !user.canUseApp) {
        await _repo.logout();
        state = AuthState.signedOut;
        return;
      }
      state = user == null ? AuthState.signedOut : AuthState(status: AuthStatus.authenticated, user: user);
    } catch (_) {
      state = AuthState.signedOut;
    }
  }

  /// Throws [ApiException] (shown on the sign-in screen) for an account the app cannot serve,
  /// after ending the session the server just opened for it.
  Future<void> _apply(LoginOutcome outcome) async {
    if (outcome case LoginSucceeded(:final user) when !user.canUseApp) {
      await _repo.logout();
      state = AuthState.signedOut;
      throw ApiException(Messages.appAccountNotSupported, statusCode: 403, code: 'APP_ACCOUNT_NOT_SUPPORTED');
    }
    state = switch (outcome) {
      LoginSucceeded(:final user) => AuthState(status: AuthStatus.authenticated, user: user),
      LoginNeedsOtp(:final userId) => AuthState(status: AuthStatus.otpRequired, pendingUserId: userId),
    };
  }

  Future<void> login(String identifier, String password) async => _apply(await _repo.login(identifier, password));

  Future<void> verifyOtp(String code) async {
    final id = state.pendingUserId;
    if (id == null) return;
    await _apply(await _repo.verifyOtp(id, code));
  }

  Future<void> register({required String fullName, required String mobile, String? email, required String password, Map<String, dynamic>? address}) async =>
      _apply(await _repo.register(fullName: fullName, mobile: mobile, email: email, password: password, address: address));

  Future<void> logout() async {
    try {
      await beforeLogout?.call().timeout(Limits.logoutHookTimeout);
    } catch (e) {
      debugPrint('Before-logout step failed: $e');
    }
    try {
      await _repo.logout();
    } catch (e) {
      debugPrint('Logout clean-up failed: $e');
    } finally {
      // Whatever happened above, the user asked to leave the signed-in screens.
      state = AuthState.signedOut;
    }
  }

  /// Deletes the account; on success the app returns to the signed-out screens.
  /// Throws [ApiException] (e.g. wrong password, open bookings) and stays signed in.
  Future<void> deleteAccount(String password) async {
    await _repo.deleteAccount(password);
    state = AuthState.signedOut;
  }

  void cancelOtp() => state = AuthState.signedOut;
}

final onboardingDoneProvider = FutureProvider<bool>((ref) => ref.read(authRepositoryProvider).onboardingDone());

/// Id of the signed-in user (null when signed out). Every per-user provider watches this, so
/// logging out or switching accounts refetches its data instead of showing the previous user's.
final sessionUserIdProvider = Provider<int?>((ref) => ref.watch(authControllerProvider.select((s) => s.user?.id)));

/// Signed-in user's profile picture URL (null when none is set).
final avatarProvider = FutureProvider<String?>((ref) async {
  if (ref.watch(sessionUserIdProvider) == null) return null;
  final path = await ref.read(authRepositoryProvider).avatarPath();
  return path == null || path.isEmpty ? null : AppConfig.assetUrl(path);
});
