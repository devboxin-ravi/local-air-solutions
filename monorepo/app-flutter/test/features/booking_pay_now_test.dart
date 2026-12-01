// Booking with "Pay now via UPI" opens the UPI payment right after the booking is made.
import 'package:app_flutter/core/config/app_config.dart';
import 'package:app_flutter/core/constants/app_constants.dart';
import 'package:app_flutter/features/account/presentation/account_providers.dart';
import 'package:app_flutter/features/bookings/data/booking_repository.dart';
import 'package:app_flutter/features/bookings/domain/booking_entities.dart';
import 'package:app_flutter/features/bookings/presentation/book_flow_screen.dart';
import 'package:app_flutter/features/bookings/presentation/booking_providers.dart';
import 'package:app_flutter/features/bookings/presentation/bookings_screens.dart';
import 'package:app_flutter/features/catalog/domain/catalog_entities.dart';
import 'package:app_flutter/features/catalog/presentation/catalog_providers.dart';
import 'package:app_flutter/features/finance/presentation/finance_screens.dart';
import 'package:app_flutter/shared/themes/app_theme.dart';
import 'package:flutter/material.dart';
import 'package:flutter_dotenv/flutter_dotenv.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';

const _settings = PublicSettings(
  companyName: 'LAS', tagline: '', supportPhone: '', supportWhatsapp: '', paymentPolicy: 'PAY_AFTER_SERVICE',
  upiEnabled: true, upiId: 'test@upi', upiPayeeName: 'LAS', cashEnabled: true, razorpayEnabled: false,
);

BookingSummary _booking({String? method, String payment = PaymentState.unpaid, String status = BookingStatus.confirmed, double? due = 2949}) => BookingSummary(
      id: 9, number: 'LAS-9', type: 'SERVICE', status: status, paymentStatus: payment,
      scheduledDate: '2026-12-03T00:00:00.000Z', estimatedTotal: 2499, title: 'AC Gas Refilling', paymentMethod: method, amountDue: due,
    );

class _Bookings extends BookingRepository {
  String? chosen;

  @override
  Future<BookingSummary> create(BookingDraft draft) async {
    chosen = draft.paymentMethod;
    return _booking(method: chosen, due: null); // the create response has no amount to pay
  }

  @override
  Future<BookingDetail> detail(int id) async => BookingDetail(summary: _booking(method: chosen), items: const [], timeline: const [], address: '');
}

class _Flow extends BookingFlowController {
  _Flow(this.pricing);
  final String pricing;

  @override
  BookingFlowState build() {
    final draft = BookingDraft(type: 'SERVICE')
      ..addressId = 1
      ..date = DateTime(2026, 12, 3)
      ..setQty(ServiceItem(id: 1, code: 'S1', name: 'AC Gas Refilling', categoryId: 1, categoryName: 'AC', pricingType: pricing, price: 2499, durationMinutes: 60, gstApplicable: false, gstRate: 0), 1);
    return BookingFlowState(draft: draft, step: BookingFlowController.lastStep);
  }
}

Future<void> _pump(WidgetTester tester, {String pricing = 'FIXED', double scale = 1}) async {
  await tester.binding.setSurfaceSize(const Size(360, 1800));
  addTearDown(() => tester.binding.setSurfaceSize(null));
  final router = GoRouter(initialLocation: '/flow', routes: [
    GoRoute(path: '/flow', builder: (_, __) => const BookFlowScreen()),
    GoRoute(path: AppRoutes.bookingSuccess, builder: (_, s) => BookingSuccessScreen(booking: s.extra as BookingSummary?)),
    GoRoute(path: AppRoutes.payment, builder: (_, s) => PaymentScreen(args: s.extra! as PaymentArgs)),
  ]);
  await tester.pumpWidget(ProviderScope(
    overrides: [
      bookingFlowProvider.overrideWith(() => _Flow(pricing)),
      bookingRepositoryProvider.overrideWithValue(_Bookings()),
      publicSettingsProvider.overrideWith((_) async => _settings),
      addressesProvider.overrideWith((_) async => const []),
    ],
    child: MaterialApp.router(
      theme: AppTheme.light,
      routerConfig: router,
      builder: (context, child) => MediaQuery(data: MediaQuery.of(context).copyWith(textScaler: TextScaler.linear(scale)), child: child!),
    ),
  ));
  await tester.pumpAndSettle();
}

void main() {
  setUpAll(() {
    dotenv.loadFromString(envString: 'API_BASE_URL=http://127.0.0.1:9/api/v1\nASSET_BASE_URL=http://127.0.0.1:9\nAPP_ENV=test');
    AppConfig.initialize();
  });

  for (final scale in const [1.0, 1.3]) {
    testWidgets('UPI: booking then the UPI payment for the exact amount, text x$scale', (tester) async {
      await _pump(tester, scale: scale);
      expect(find.text(PaymentMethods.confirmBooking), findsOneWidget);
      await tester.tap(find.text(PaymentMethods.bookUpi));
      await tester.pumpAndSettle();
      await tester.tap(find.text(PaymentMethods.bookAndPay));
      await tester.pumpAndSettle();
      expect(find.byType(PaymentScreen), findsOneWidget);
      expect(find.text('Paying for LAS-9'), findsOneWidget);
      expect(find.text('1. Pay ₹2,949 by UPI'), findsOneWidget);
      expect(find.text('Pay with UPI app'), findsOneWidget);

      // Leaving without paying keeps the booking and offers to pay again.
      await tester.pageBack();
      await tester.pumpAndSettle();
      expect(find.text('Pay ₹2,949'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });
  }

  testWidgets('pay after service does not open a payment', (tester) async {
    await _pump(tester);
    await tester.tap(find.text(PaymentMethods.confirmBooking));
    await tester.pumpAndSettle();
    expect(find.byType(PaymentScreen), findsNothing);
    expect(find.byType(BookingSuccessScreen), findsOneWidget);
    expect(find.text('Pay ₹2,949'), findsNothing);
  });

  testWidgets('a job priced on inspection has nothing to pay now', (tester) async {
    await _pump(tester, pricing: 'QUOTATION');
    expect(find.text(PaymentMethods.bookUpi), findsNothing);
    expect(find.text(PaymentMethods.confirmBooking), findsOneWidget);
  });

  test('pay now is offered only while something is due on an open booking', () {
    expect(_booking(method: PaymentMethods.upi).canPayNow, isTrue);
    expect(_booking(method: PaymentMethods.cash).canPayNow, isFalse);
    expect(_booking(method: PaymentMethods.upi, payment: PaymentState.partiallyPaid, due: 450).canPayNow, isTrue);
    expect(_booking(method: PaymentMethods.upi, payment: PaymentState.pendingVerification, due: 0).canPayNow, isFalse);
    expect(_booking(method: PaymentMethods.upi, payment: PaymentState.paid, due: 0).canPayNow, isFalse);
    expect(_booking(method: PaymentMethods.upi, status: BookingStatus.cancelled).canPayNow, isFalse);
    expect(_booking(method: PaymentMethods.upi, due: null).canPayNow, isFalse);
    for (final s in const [BookingStatus.inProgress, BookingStatus.completed]) {
      expect(_booking(method: PaymentMethods.upi, status: s).canPayNow, isFalse, reason: 'the technician collects once work has started');
    }
    expect(_booking(method: PaymentMethods.cash, status: BookingStatus.pendingPayment).canPayNow, isTrue);
  });
}
