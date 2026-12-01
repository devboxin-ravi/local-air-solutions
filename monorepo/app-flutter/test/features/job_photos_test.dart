// Job page: removing a wrong photo, and completing with or without a customer code.
import 'dart:async';

import 'package:app_flutter/core/config/app_config.dart';
import 'package:app_flutter/core/constants/app_constants.dart';
import 'package:app_flutter/features/assignments/data/job_repository.dart';
import 'package:app_flutter/features/assignments/domain/job_entities.dart';
import 'package:app_flutter/features/assignments/domain/job_payment.dart';
import 'package:app_flutter/features/assignments/presentation/collect_payment_card.dart';
import 'package:app_flutter/features/assignments/presentation/job_detail_screen.dart';
import 'package:app_flutter/features/assignments/presentation/job_providers.dart';
import 'package:app_flutter/features/auth/presentation/auth_provider.dart';
import 'package:app_flutter/features/catalog/presentation/catalog_providers.dart';
import 'package:app_flutter/features/catalog/domain/catalog_entities.dart';
import 'package:app_flutter/shared/themes/app_theme.dart';
import 'package:flutter/material.dart';
import 'package:flutter_dotenv/flutter_dotenv.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

const _me = 7;

class _Jobs extends JobRepository {
  final List<int> removed = [];
  (String, List<String>)? uploaded;

  @override
  Future<void> uploadPhotos(int id, String kind, List<String> paths) async => uploaded = (kind, paths);

  @override
  Future<void> removePhoto(int id, int photoId) async => removed.add(photoId);
}

Future<_Jobs> _pump(WidgetTester tester, String status, {bool needsCode = false, JobPayment? payment, List<JobItem> items = const []}) async {
  await tester.binding.setSurfaceSize(const Size(412, 3000));
  addTearDown(() => tester.binding.setSurfaceSize(null));
  final jobs = _Jobs();
  final job = Job(
    id: 1, number: 'LAS-1', type: 'SERVICE', status: status, assignmentStatus: 'ACCEPTED', scheduledDate: '2026-12-01T00:00:00.000Z',
    customerName: 'Customer', customerPhone: '+919000000005', address: 'Raipur', items: items, needsCompletionCode: needsCode,
    photos: const [
      (id: 11, kind: 'BEFORE', path: '/a.jpg', uploadedBy: _me),
      (id: 12, kind: 'CUSTOMER_UPLOAD', path: '/b.jpg', uploadedBy: 99),
    ],
  );
  await tester.pumpWidget(ProviderScope(
    overrides: [
      sessionUserIdProvider.overrideWithValue(_me),
      jobRepositoryProvider.overrideWithValue(jobs),
      photoPickerProvider.overrideWithValue((_) async => 'camera.jpg'),
      galleryPickerProvider.overrideWithValue(() async => ['a.jpg', 'b.jpg']),
      jobProvider.overrideWith((_, __) async => job),
      jobPaymentProvider.overrideWith((_, __) => payment == null ? Completer<JobPayment>().future : Future.value(payment)),
      publicSettingsProvider.overrideWith((_) => Completer<PublicSettings>().future),
    ],
    child: MaterialApp(theme: AppTheme.light, home: const JobDetailScreen(jobId: 1)),
  ));
  await tester.pump(const Duration(milliseconds: 50));
  await tester.pump(const Duration(milliseconds: 500));
  return jobs;
}

void main() {
  setUpAll(() {
    dotenv.loadFromString(envString: 'API_BASE_URL=http://127.0.0.1:9/api/v1\nASSET_BASE_URL=http://127.0.0.1:9\nAPP_ENV=test');
    AppConfig.initialize();
  });

  testWidgets('removes an own photo after confirming; others have no cross', (tester) async {
    final jobs = await _pump(tester, BookingStatus.inProgress);
    final cross = find.byTooltip(JobPhotoTexts.remove);
    expect(cross, findsOneWidget);

    await tester.tap(cross);
    await tester.pump(const Duration(milliseconds: 500));
    await tester.tap(find.text('Cancel'));
    await tester.pump(const Duration(milliseconds: 500));
    expect(jobs.removed, isEmpty);

    await tester.tap(cross);
    await tester.pump(const Duration(milliseconds: 500));
    await tester.tap(find.text('Remove'));
    await tester.pump(const Duration(milliseconds: 500));
    expect(jobs.removed, [11]);
    await tester.pump(const Duration(seconds: 6));
  });

  for (final (kind, choice, paths) in [
    ('Before', JobPhotoTexts.camera, ['camera.jpg']),
    ('Before', JobPhotoTexts.gallery, ['a.jpg', 'b.jpg']),
    ('After', JobPhotoTexts.camera, ['camera.jpg']),
    ('After', JobPhotoTexts.gallery, ['a.jpg', 'b.jpg']),
  ]) {
    testWidgets('$kind photo: $choice', (tester) async {
      final jobs = await _pump(tester, BookingStatus.inProgress);
      await tester.tap(find.widgetWithIcon(TextButton, Icons.add_a_photo_outlined).at(kind == 'Before' ? 0 : 1));
      await tester.pump(const Duration(milliseconds: 500));
      await tester.pump(const Duration(milliseconds: 500));
      expect(find.text(JobPhotoTexts.addTitle(kind)), findsOneWidget);
      await tester.tap(find.text(choice));
      await tester.pump(const Duration(milliseconds: 500));
      await tester.pump(const Duration(milliseconds: 500));
      expect(jobs.uploaded?.$1, kind.toUpperCase());
      expect(jobs.uploaded?.$2, paths);
      await tester.pump(const Duration(seconds: 6));
      expect(tester.takeException(), isNull);
    });
  }

  testWidgets('a completed job keeps its photos', (tester) async {
    await _pump(tester, BookingStatus.completed);
    expect(find.byTooltip(JobPhotoTexts.remove), findsNothing);
  });

  JobPayment pay({double due = 0, double pending = 0, String? status}) => JobPayment(
        bookingNumber: 'LAS-1', amountDue: due, pendingVerification: pending, canCollect: due > 0, upiEnabled: true, cashEnabled: true, accounts: const [],
        entries: [if (status != null) JobPaymentEntry(number: 'PAY-1', method: PaymentMethods.upi, amount: 1770, status: status, byCustomer: true)],
      );
  for (final (name, payment, title) in [
    ('verified', pay(status: PaymentState.verified), JobPaymentTexts.paid),
    ('waiting for the office', pay(pending: 1770, status: PaymentState.pendingVerification), JobPaymentTexts.verifying),
    ('extra work after paying', pay(due: 590, status: PaymentState.verified), JobPaymentTexts.partlyPaid),
    ('not paid', pay(due: 1770), JobPaymentTexts.due),
    ('rejected', pay(due: 1770, status: 'REJECTED'), JobPaymentTexts.due),
  ]) {
    testWidgets('completing shows the payment: $name', (tester) async {
      await _pump(tester, BookingStatus.inProgress, payment: payment);
      await tester.tap(find.text('Complete job'));
      await tester.pump(const Duration(milliseconds: 500));
      await tester.pump(const Duration(milliseconds: 500));
      expect(find.descendant(of: find.byType(JobPaymentStatusView), matching: find.text(title)), findsOneWidget);
      if (payment.entries.isNotEmpty) expect(find.text(JobPaymentTexts.byCustomer), findsOneWidget);
      expect(tester.takeException(), isNull);
    });
  }

  testWidgets('a job cannot be completed with no work ticked', (tester) async {
    await _pump(tester, BookingStatus.inProgress, items: const [JobItem(id: 1, name: 'AC Gas Refilling', quantity: 1, isPerformed: false)]);
    await tester.tap(find.text('Complete job'));
    await tester.pump(const Duration(milliseconds: 500));
    await tester.pump(const Duration(milliseconds: 500));
    await tester.tap(find.byType(CheckboxListTile));
    await tester.pump();
    await tester.tap(find.text('Mark as completed'));
    await tester.pump(const Duration(milliseconds: 500));
    expect(find.text(JobFormTexts.pickWork), findsOneWidget);
    expect(find.text('Mark as completed'), findsOneWidget);
  });

  test('a free job says nothing about payment', () => expect(pay().status, JobPaymentStatus.none));

  for (final needsCode in const [false, true]) {
    testWidgets('completing asks for a customer code only when the office requires it: $needsCode', (tester) async {
      await _pump(tester, BookingStatus.inProgress, needsCode: needsCode);
      await tester.tap(find.text('Complete job'));
      await tester.pump(const Duration(milliseconds: 500));
      await tester.pump(const Duration(milliseconds: 500));
      expect(find.text('Mark as completed'), findsOneWidget);
      expect(find.textContaining('Customer confirmation code'), needsCode ? findsOneWidget : findsNothing);
    });
  }
}
