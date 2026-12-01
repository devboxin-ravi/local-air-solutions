// Technician dashboard: tapping a counter lists its jobs, and nothing overflows on a small phone
// with large text.
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:app_flutter/core/constants/app_constants.dart';
import 'package:app_flutter/features/assignments/domain/job_entities.dart';
import 'package:app_flutter/features/assignments/presentation/job_providers.dart';
import 'package:app_flutter/features/assignments/presentation/tech_screens.dart';
import 'package:app_flutter/features/auth/domain/auth_entity.dart';
import 'package:app_flutter/features/auth/presentation/auth_provider.dart';
import 'package:app_flutter/features/notifications/presentation/notifications_screen.dart';
import 'package:app_flutter/shared/themes/app_theme.dart';

class _Technician extends AuthController {
  @override
  AuthState build() => const AuthState(
        status: AuthStatus.authenticated,
        user: AppUser(id: 2, name: 'Raipur Technician', mobile: '9000000011', userType: 'STAFF', roles: ['TECHNICIAN'], staffId: 1),
      );
}

Job _job(int id, String status) => Job(
      id: id,
      number: 'LAS-2026-00000$id',
      type: 'SERVICE',
      status: status,
      assignmentStatus: 'ACCEPTED',
      scheduledDate: '2026-12-01T00:00:00.000Z',
      scheduledTime: '13:00-15:00',
      customerName: 'Customer $id',
      customerPhone: '+919000000005',
      address: 'Raipur',
      problemDescription: 'AC Electrical Repair, AC Noise Problem and gas refilling',
      items: const [],
    );

Future<void> _pump(WidgetTester tester, double scale, Map<String, List<Job>> lists) async {
  await tester.binding.setSurfaceSize(const Size(360, 1400));
  addTearDown(() => tester.binding.setSurfaceSize(null));
  await tester.pumpWidget(ProviderScope(
    overrides: [
      authControllerProvider.overrideWith(_Technician.new),
      avatarProvider.overrideWith((_) async => null),
      notificationsProvider.overrideWith((_) async => const []),
      techDashboardProvider.overrideWith((_) async => const TechDashboard(today: 2, pending: 1, accepted: 1, inProgress: 1, completed: 12)),
      techJobsProvider.overrideWith((_, scope) async => (jobs: lists[scope] ?? const <Job>[], fromCache: false)),
    ],
    child: MaterialApp(
      theme: AppTheme.light,
      builder: (context, child) => MediaQuery(data: MediaQuery.of(context).copyWith(textScaler: TextScaler.linear(scale)), child: child!),
      home: const TechDashboardScreen(),
    ),
  ));
  await tester.pumpAndSettle();
}

void main() {
  for (final scale in const [1.0, 1.3]) {
    testWidgets('each counter lists its jobs, text x$scale', (tester) async {
      await _pump(tester, scale, {
        JobScopes.today: [_job(1, BookingStatus.completed), _job(2, BookingStatus.inProgress)],
        JobScopes.active: [_job(2, BookingStatus.inProgress), _job(3, BookingStatus.assigned), _job(4, BookingStatus.onTheWay)],
        JobScopes.history: [_job(1, BookingStatus.completed), _job(5, BookingStatus.cancelled)],
      });
      expect(find.text(TechDashboardTexts.progress(1, 2)), findsOneWidget);
      final expected = {
        JobFilter.today: [1, 2],
        JobFilter.pending: [3],
        JobFilter.accepted: [4],
        JobFilter.working: [2],
        JobFilter.done: [1],
      };
      for (final MapEntry(key: filter, value: ids) in expected.entries) {
        await tester.tap(find.text(filter.label).first);
        await tester.pumpAndSettle();
        expect(find.text(filter.title), findsOneWidget);
        for (var id = 1; id <= 5; id++) {
          expect(find.text('Customer $id'), ids.contains(id) ? findsOneWidget : findsNothing, reason: '${filter.label}: job $id');
        }
      }
      expect(tester.takeException(), isNull);
    });
  }

  testWidgets('no jobs shows the empty state', (tester) async {
    await _pump(tester, 1, const {});
    expect(find.text(JobFilter.today.emptyTitle), findsOneWidget);
    expect(find.text(TechDashboardTexts.noJobsToday), findsOneWidget);
    expect(tester.takeException(), isNull);
  });
}
