// Invoice → payment method → UPI → submit for verification, and the technician's payment card.
import 'package:app_flutter/core/constants/app_constants.dart';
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
import 'package:flutter_test/flutter_test.dart';

PublicSettings _settings({bool upi = true, bool razorpay = true, String upiId = 'test@upi'}) => PublicSettings(
      companyName: 'LAS', tagline: '', supportPhone: '', supportWhatsapp: '', paymentPolicy: 'PAY_AFTER_SERVICE',
      upiEnabled: upi, upiId: upiId, upiPayeeName: 'LAS', cashEnabled: true, razorpayEnabled: razorpay,
    );

Invoice _invoice({double balance = 883, List<InvoicePayment> payments = const []}) => Invoice(
      id: 1, number: 'INV-1', date: '2026-11-30T00:00:00.000Z', status: balance > 0 ? 'ISSUED' : 'PAID', subtotal: 748, discount: 0,
      gstTotal: 135, grandTotal: 883, amountPaid: 883 - balance, balanceDue: balance, isFreeService: false, bookingNumber: 'LAS-1', payments: payments,
    );

Future<void> _pump(WidgetTester tester, Widget home, List<Override> overrides) async {
  await tester.binding.setSurfaceSize(const Size(412, 2400));
  await tester.pumpWidget(ProviderScope(overrides: overrides, child: MaterialApp(theme: AppTheme.light, home: home)));
  await tester.pump(const Duration(milliseconds: 50));
  await tester.pump(const Duration(milliseconds: 50));
}

void main() {
  Future<void> invoice(WidgetTester tester, Invoice inv, {PublicSettings? settings}) => _pump(tester, const InvoiceDetailScreen(invoiceId: 1), [
        invoiceProvider.overrideWith((_, __) async => inv),
        publicSettingsProvider.overrideWith((_) async => settings ?? _settings()),
      ]);

  testWidgets('unpaid invoice offers UPI and online payment', (tester) async {
    await invoice(tester, _invoice());
    expect(find.text(PaymentMethods.upiTitle), findsOneWidget);
    expect(find.text(PaymentMethods.onlineTitle), findsOneWidget);
  });

  testWidgets('disabled methods are hidden', (tester) async {
    await invoice(tester, _invoice(), settings: _settings(razorpay: false));
    expect(find.text(PaymentMethods.upiTitle), findsOneWidget);
    expect(find.text(PaymentMethods.onlineTitle), findsNothing);
  });

  testWidgets('cash waiting for verification hides payment options', (tester) async {
    await invoice(tester, _invoice(payments: const [InvoicePayment(method: 'CASH', amount: 883, status: 'PENDING_VERIFICATION', date: '2026-11-30T00:00:00.000Z')]));
    expect(find.text('Verification Pending'), findsWidgets);
    expect(find.text(PaymentMethods.upiTitle), findsNothing);
  });

  testWidgets('settled invoice shows Payment Done and no options', (tester) async {
    await invoice(tester, _invoice(balance: 0));
    expect(find.text('Payment Done'), findsWidgets);
    expect(find.text(PaymentMethods.upiTitle), findsNothing);
  });

  testWidgets('UPI: submit for verification appears after paying', (tester) async {
    await _pump(tester, const PaymentScreen(args: (bookingId: null, invoiceId: 1, amount: 883, label: 'INV-1', method: null, technician: null)), [publicSettingsProvider.overrideWith((_) async => _settings())]);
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

  testWidgets('UPI without an ID cannot be submitted; cash is still offered', (tester) async {
    await _pump(tester, const PaymentScreen(args: (bookingId: null, invoiceId: 1, amount: 883, label: 'INV-1', method: null, technician: null)), [publicSettingsProvider.overrideWith((_) async => _settings(upiId: '', razorpay: false))]);
    expect(find.text(PaymentMethods.upiNotSet), findsOneWidget);
    expect(find.text('I have paid'), findsNothing);
    await tester.tap(find.text(PaymentMethods.cashTitle));
    await tester.pump();
    expect(find.text(PaymentMethods.cashNote), findsOneWidget);
    await tester.tap(find.text(PaymentMethods.submitLabel));
    await tester.pumpAndSettle();
    // The name of the person who took the cash is mandatory.
    expect(find.text(PaymentMethods.cashConfirmTitle), findsNothing);
    await tester.enterText(find.widgetWithText(TextFormField, PaymentMethods.cashPaidToLabel), 'Ramesh');
    await tester.tap(find.text(PaymentMethods.submitLabel));
    await tester.pumpAndSettle();
    expect(find.textContaining('to Ramesh on'), findsOneWidget);
    expect(find.text(PaymentMethods.cashConfirmTitle), findsOneWidget);
  });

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
