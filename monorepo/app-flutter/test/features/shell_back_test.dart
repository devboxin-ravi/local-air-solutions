/// System back inside the bottom-navigation shells: other tabs return to the first tab,
/// and only the first tab lets the app close.
library;

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:app_flutter/features/home/presentation/app_shells.dart';

GoRouter _router(Widget Function(StatefulNavigationShell shell) shellBuilder, List<String> tabs) => GoRouter(
      initialLocation: '/${tabs.first}',
      routes: [
        StatefulShellRoute.indexedStack(
          builder: (_, __, shell) => shellBuilder(shell),
          branches: [
            for (final t in tabs) StatefulShellBranch(routes: [GoRoute(path: '/$t', builder: (_, __) => Text('page $t'))]),
          ],
        ),
      ],
    );

Future<void> _pumpRouter(WidgetTester tester, GoRouter router) async {
  await tester.pumpWidget(MaterialApp.router(routerConfig: router));
  await tester.pumpAndSettle();
}

void main() {
  testWidgets('customer: back on Profile goes to Home, back on Home closes the app', (tester) async {
    final router = _router((s) => CustomerShell(shell: s), ['home', 'services', 'bookings', 'amc', 'profile']);
    await _pumpRouter(tester, router);

    router.go('/profile');
    await tester.pumpAndSettle();
    expect(find.text('page profile'), findsOneWidget);

    final handledOnProfile = await tester.binding.handlePopRoute();
    await tester.pumpAndSettle();
    expect(handledOnProfile, isTrue, reason: 'the app handles back itself instead of closing');
    expect(find.text('page home'), findsOneWidget);

    final handledOnHome = await tester.binding.handlePopRoute();
    expect(handledOnHome, isFalse, reason: 'on Home, back is left to the system, which closes the app');
  });

  testWidgets('technician: back on Jobs goes to Today', (tester) async {
    final router = _router((s) => TechnicianShell(shell: s), ['today', 'jobs', 'history', 'profile']);
    await _pumpRouter(tester, router);

    router.go('/jobs');
    await tester.pumpAndSettle();
    await tester.binding.handlePopRoute();
    await tester.pumpAndSettle();
    expect(find.text('page today'), findsOneWidget);
  });
}
