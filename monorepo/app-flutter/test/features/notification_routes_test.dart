import 'package:app_flutter/core/constants/app_constants.dart';
import 'package:app_flutter/features/auth/presentation/auth_provider.dart';
import 'package:app_flutter/features/auth/domain/auth_entity.dart';
import 'package:app_flutter/features/notifications/data/notification_repository.dart';
import 'package:app_flutter/features/notifications/presentation/notification_routes.dart';
import 'package:app_flutter/features/notifications/presentation/notifications_screen.dart';
import 'package:app_flutter/shared/themes/app_theme.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';

class _Customer extends AuthController {
  @override
  AuthState build() => const AuthState(
        status: AuthStatus.authenticated,
        user: AppUser(id: 1, name: 'Test', mobile: '9000000005', userType: 'CUSTOMER', roles: ['CUSTOMER'], customerId: 1),
      );
}

void main() {
  test('routes by target, then by event', () {
    String? r(String event, [String? type, int? id, bool tech = false]) => notificationRoute(isTechnician: tech, event: event, targetType: type, targetId: id);
    expect(r('ARRIVED', 'BOOKING', 13), AppRoutes.bookingPath(13));
    expect(r('INVOICE_GENERATED', 'INVOICE', 40), AppRoutes.invoicePath(40));
    expect(r('PAYMENT_RECEIVED', 'INVOICE', 40), AppRoutes.invoicePath(40));
    expect(r('PAYMENT_RECEIVED', 'PAYMENT', 4), AppRoutes.payments);
    expect(r('AMC_EXPIRING', 'AMC', 2), AppRoutes.amcPath(2));
    expect(r('AMC_EXPIRING'), AppRoutes.amc);
    expect(r('SERVICE_DUE'), AppRoutes.reminders);
    expect(r('ARRIVED'), isNull);
    expect(r('NEW_JOB', 'BOOKING', 13, true), AppRoutes.techJobPath(13));
    expect(r('PAYMENT_RECEIVED', 'INVOICE', 1, true), isNull);
  });

  testWidgets('tapping a notification opens its page', (tester) async {
    final router = GoRouter(routes: [
      GoRoute(path: '/', builder: (_, __) => const NotificationsScreen()),
      GoRoute(path: AppRoutes.invoiceDetail, builder: (_, s) => Scaffold(body: Text('invoice ${s.pathParameters['id']}'))),
    ]);
    await tester.pumpWidget(ProviderScope(
      overrides: [
        authControllerProvider.overrideWith(_Customer.new),
        notificationsProvider.overrideWith((_) async => const [
              AppNotification(id: 1, title: 'Invoice generated', body: 'b', createdAt: '2026-11-30T00:00:00.000Z', read: true, event: 'INVOICE_GENERATED', targetType: 'INVOICE', targetId: 40),
              AppNotification(id: 2, title: 'Other', body: 'b', createdAt: '2026-11-30T00:00:00.000Z', read: true),
            ]),
      ],
      child: MaterialApp.router(theme: AppTheme.light, routerConfig: router),
    ));
    await tester.pumpAndSettle();
    expect(find.byIcon(Icons.chevron_right_rounded), findsOneWidget);
    await tester.tap(find.text('Invoice generated'));
    await tester.pumpAndSettle();
    expect(find.text('invoice 40'), findsOneWidget);
  });
}
