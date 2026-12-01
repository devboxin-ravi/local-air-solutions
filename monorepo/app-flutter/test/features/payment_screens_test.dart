// Invoice → payment method → UPI → submit for verification, and the technician's payment card.
import 'package:app_flutter/core/config/app_config.dart';
import 'package:app_flutter/core/constants/app_constants.dart';
import 'package:app_flutter/features/assignments/data/job_repository.dart';
import 'package:app_flutter/features/assignments/domain/job_payment.dart';
import 'package:app_flutter/features/assignments/presentation/collect_payment_card.dart';
import 'package:app_flutter/features/assignments/presentation/job_providers.dart';
import 'package:app_flutter/features/catalog/domain/catalog_entities.dart';
import 'package:app_flutter/features/catalog/presentation/catalog_providers.dart';
import 'package:app_flutter/features/finance/domain/finance_entities.dart';
import 'package:app_flutter/features/finance/presentation/finance_providers.dart';
import 'package:app_flutter/features/finance/presentation/finance_screens.dart';
import 'package:app_flutter/shared/themes/app_theme.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_riverpod/misc.dart' show Override;
import 'package:flutter_dotenv/flutter_dotenv.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:image_picker/image_picker.dart' show ImageSource;

PublicSettings _settings({bool upi = true, bool razorpay = true, String upiId = 'test@upi'}) => PublicSettings(
      companyName: 'LAS', tagline: '', supportPhone: '', supportWhatsapp: '', paymentPolicy: 'PAY_AFTER_SERVICE',
      upiEnabled: upi, upiId: upiId, upiPayeeName: 'LAS', cashEnabled: true, razorpayEnabled: razorpay,
    );

Invoice _invoice({double balance = 883, List<InvoicePayment> payments = const [], String? bookingNumber = 'LAS-1'}) => Invoice(
      id: 1, number: 'INV-1', date: '2026-11-30T00:00:00.000Z', status: balance > 0 ? 'ISSUED' : 'PAID', subtotal: 748, discount: 0,
      gstTotal: 135, grandTotal: 883, amountPaid: 883 - balance, balanceDue: balance, isFreeService: false, bookingNumber: bookingNumber, payments: payments,
    );

class _Jobs extends JobRepository {
  (String, String?, String?)? collected;

  @override
  Future<void> collect(int id, {required String method, required double amount, int? account, String? reference, String? photoPath, required String idempotencyKey}) async => collected = (method, reference, photoPath);
}

Future<void> _pump(WidgetTester tester, Widget home, List<Override> overrides) async {
  await tester.binding.setSurfaceSize(const Size(412, 2400));
  await tester.pumpWidget(ProviderScope(overrides: overrides, child: MaterialApp(theme: AppTheme.light, home: home)));
  await tester.pump(const Duration(milliseconds: 50));
  await tester.pump(const Duration(milliseconds: 50));
}

void main() {
  setUpAll(() {
    dotenv.loadFromString(envString: 'API_BASE_URL=http://127.0.0.1:9/api/v1\nASSET_BASE_URL=http://127.0.0.1:9\nAPP_ENV=test');
    AppConfig.initialize();
  });

  testWidgets('payments list says Pending, not Verification Pending', (tester) async {
    PaymentRecord record(int id, String status) => PaymentRecord(id: id, number: 'PAY-$id', method: 'CASH', amount: 825, status: status, date: '2026-11-30T00:00:00.000Z');
    await _pump(tester, const PaymentsScreen(), [
      paymentsProvider.overrideWith((_) async => [record(1, PaymentState.pendingVerification), record(2, PaymentState.verified)]),
    ]);
    expect(find.text('Pending'), findsOneWidget);
    expect(find.text('Verification Pending'), findsNothing);
    expect(find.text('Payment Done'), findsOneWidget);
  });

  testWidgets('invoice list: a generated invoice is Approved until money is received', (tester) async {
    const pending = InvoicePayment(method: 'CASH', amount: 883, status: PaymentState.pendingVerification, date: '2026-11-30T00:00:00.000Z');
    await _pump(tester, const InvoicesScreen(), [
      invoicesProvider.overrideWith((_) async => [_invoice(), _invoice(payments: const [pending]), _invoice(balance: 383), _invoice(balance: 0)]),
    ]);
    expect(find.text('Approved'), findsNWidgets(2)); // unpaid, and paid but not verified yet
    expect(find.text('Partly Paid'), findsOneWidget);
    expect(find.text('Payment Done'), findsOneWidget);
    expect(_invoice().paymentState, PaymentState.unpaid, reason: 'the invoice page still says payment is due');
    await tester.pumpWidget(const SizedBox()); // stops the screen's refresh timer
  });

  Future<void> invoice(WidgetTester tester, Invoice inv, {PublicSettings? settings}) => _pump(tester, const InvoiceDetailScreen(invoiceId: 1), [
        invoiceProvider.overrideWith((_, __) async => inv),
        publicSettingsProvider.overrideWith((_) async => settings ?? _settings()),
      ]);

  testWidgets('an invoice is never paid from the app', (tester) async {
    await invoice(tester, _invoice());
    expect(find.text(PaymentMethods.payTechnician('₹883')), findsOneWidget);
    expect(find.text(PaymentMethods.upiTitle), findsNothing);
    expect(find.text(PaymentMethods.onlineTitle), findsNothing);
  });

  testWidgets('an invoice without a job is paid at the office', (tester) async {
    await invoice(tester, _invoice(bookingNumber: null));
    expect(find.text(PaymentMethods.payOffice('₹883')), findsOneWidget);
  });

  testWidgets('cash waiting for verification hides payment options', (tester) async {
    await invoice(tester, _invoice(payments: const [InvoicePayment(method: 'CASH', amount: 883, status: 'PENDING_VERIFICATION', date: '2026-11-30T00:00:00.000Z')]));
    expect(find.text('Pending'), findsWidgets);
    expect(find.byType(PayLaterNotice), findsNothing);
  });

  testWidgets('settled invoice shows Payment Done and no options', (tester) async {
    await invoice(tester, _invoice(balance: 0));
    expect(find.text('Payment Done'), findsWidgets);
    expect(find.byType(PayLaterNotice), findsNothing);
  });

  testWidgets('UPI: submit for verification appears after paying', (tester) async {
    await _pump(tester, const PaymentScreen(args: (bookingId: 1, amount: 883, label: 'LAS-1', method: null)), [publicSettingsProvider.overrideWith((_) async => _settings())]);
    expect(find.text('Pay with UPI app'), findsOneWidget);
    expect(find.text('Submit for verification'), findsNothing);
    await tester.tap(find.text('I have paid'));
    await tester.pump();
    expect(find.text('2. Submit for verification'), findsOneWidget);
    expect(find.text('UPI reference / UTR number *'), findsOneWidget);
    await tester.tap(find.text(PaymentMethods.onlineTitle));
    await tester.pump();
    expect(find.text('2. Submit for verification'), findsNothing);
    expect(tester.takeException(), isNull);
  });

  testWidgets('UPI without an ID cannot be submitted', (tester) async {
    await _pump(tester, const PaymentScreen(args: (bookingId: 1, amount: 883, label: 'LAS-1', method: null)), [publicSettingsProvider.overrideWith((_) async => _settings(upiId: '', razorpay: false))]);
    expect(find.text(PaymentMethods.upiNotSet), findsOneWidget);
    expect(find.text('I have paid'), findsNothing);
  });

  for (final source in [PaymentPhotoTexts.camera, PaymentPhotoTexts.gallery]) {
    testWidgets('technician records UPI with the UTR and a photo: $source', (tester) async {
      const payment = JobPayment(
        bookingNumber: 'LAS-1', amountDue: 1770, pendingVerification: 0, canCollect: true, upiEnabled: true, cashEnabled: true, defaultAccount: 1, entries: [],
        accounts: [UpiAccount(key: 1, label: 'PNB', upiId: 'test@upi', payeeName: 'LAS')],
      );
      final jobs = _Jobs();
      ImageSource? used;
      await _pump(tester, const Scaffold(body: CollectPaymentCard(jobId: 1)), [
        jobPaymentProvider.overrideWith((_, __) async => payment),
        jobRepositoryProvider.overrideWithValue(jobs),
        photoPickerProvider.overrideWithValue((s) async {
          used = s;
          return 'payment.jpg';
        }),
      ]);
      await tester.tap(find.text('Collect payment'));
      await tester.pumpAndSettle();
      await tester.tap(find.text(source));
      await tester.pump(const Duration(milliseconds: 100));
      expect(used, source == PaymentPhotoTexts.camera ? ImageSource.camera : ImageSource.gallery);
      expect(find.text(PaymentMethods.photoAttached), findsOneWidget);

      // The photo does not replace the UTR.
      await tester.tap(find.text('Record UPI payment'));
      await tester.pump();
      expect(jobs.collected, isNull);

      await tester.enterText(find.byType(TextField), '412345678901');
      await tester.tap(find.text('Record UPI payment'));
      await tester.pump(const Duration(milliseconds: 300));
      expect(jobs.collected, ('UPI_MANUAL', '412345678901', 'payment.jpg'));
      await tester.pump(const Duration(seconds: 6));
      expect(tester.takeException(), isNull);
    });
  }

  testWidgets('technician confirms cash and sees what the office decided', (tester) async {
    const payment = JobPayment(
      bookingNumber: 'LAS-1', amountDue: 589, pendingVerification: 0, canCollect: true, upiEnabled: false, cashEnabled: true, accounts: [],
      entries: [
        JobPaymentEntry(number: 'PAY-2', method: 'CASH', amount: 589, status: 'REJECTED', rejectionReason: 'Cash not received'),
        JobPaymentEntry(number: 'PAY-1', method: 'CASH', amount: 4127, status: 'VERIFIED'),
      ],
    );
    await _pump(tester, const Scaffold(body: CollectPaymentCard(jobId: 1)), [jobPaymentProvider.overrideWith((_, __) async => payment)]);
    expect(find.textContaining('Cash not received'), findsOneWidget);
    expect(find.text('Verified'), findsOneWidget);
    await tester.tap(find.text('Collect payment'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Received in cash'));
    await tester.pumpAndSettle();
    expect(find.text('Cash received?'), findsOneWidget);
    await tester.tap(find.text('Not yet'));
    await tester.pumpAndSettle();
    expect(find.text('Cash received?'), findsNothing);
    expect(tester.takeException(), isNull);
  });
}
