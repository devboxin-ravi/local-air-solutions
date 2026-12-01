// The technician's My jobs screen: Today / Upcoming / Completed show the right jobs and the job
// cards fit on a small phone with large text.
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:app_flutter/core/constants/app_constants.dart';
import 'package:app_flutter/core/utils/formatters.dart';
import 'package:app_flutter/features/assignments/domain/job_entities.dart';
import 'package:app_flutter/features/assignments/presentation/job_providers.dart';
import 'package:app_flutter/features/assignments/presentation/tech_screens.dart';
import 'package:app_flutter/shared/themes/app_theme.dart';

Job _job(int id, String status, DateTime date) => Job(
      id: id,
      number: 'LAS-2026-00000$id',
      type: 'SERVICE',
      status: status,
      assignmentStatus: 'ACCEPTED',
      scheduledDate: '${Fmt.ymd(date)}T00:00:00.000Z',
      scheduledTime: '13:00-15:00',
      customerName: 'Customer $id',
      customerPhone: '+919000000005',
      address: 'Raipur',
      items: const [],
    );

void main() {
  for (final scale in const [1.0, 1.3]) {
    testWidgets('each tab lists its own jobs, text x$scale', (tester) async {
      await tester.binding.setSurfaceSize(const Size(360, 800));
      addTearDown(() => tester.binding.setSurfaceSize(null));
      final now = DateTime.now();
      final lists = {
        JobScopes.active: [_job(1, BookingStatus.onTheWay, now), _job(2, BookingStatus.accepted, now.add(const Duration(days: 2)))],
        JobScopes.history: [_job(3, BookingStatus.completed, now.subtract(const Duration(days: 3))), _job(4, BookingStatus.cancelled, now)],
      };
      await tester.pumpWidget(ProviderScope(
        overrides: [techJobsProvider.overrideWith((_, scope) async => (jobs: lists[scope]!, fromCache: false))],
        child: MaterialApp(
          theme: AppTheme.light,
          builder: (context, child) => MediaQuery(data: MediaQuery.of(context).copyWith(textScaler: TextScaler.linear(scale)), child: child!),
          home: const TechJobsScreen(),
        ),
      ));
      await tester.pumpAndSettle();
      expect(find.text('Customer 1'), findsOneWidget);
      expect(find.text('Customer 2'), findsNothing);

      await tester.tap(find.text(JobTabTexts.upcoming));
      await tester.pumpAndSettle();
      expect(find.text('Customer 2'), findsOneWidget);
      expect(find.textContaining('${Fmt.dateOnlyShort(Fmt.ymd(now.add(const Duration(days: 2))))} · 13:00-15:00'), findsOneWidget);

      await tester.tap(find.widgetWithText(Tab, JobTabTexts.completed));
      await tester.pumpAndSettle();
      expect(find.text('Customer 3'), findsOneWidget);
      expect(find.text('Customer 4'), findsNothing);
      expect(tester.takeException(), isNull);
    });
  }
}
