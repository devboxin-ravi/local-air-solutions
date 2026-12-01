import 'package:app_flutter/core/constants/app_constants.dart';
import 'package:app_flutter/core/utils/formatters.dart';
import 'package:app_flutter/features/assignments/domain/job_entities.dart';
import 'package:app_flutter/features/auth/domain/auth_entity.dart';
import 'package:app_flutter/features/bookings/domain/booking_entities.dart';
import 'package:app_flutter/features/catalog/domain/catalog_entities.dart';
import 'package:flutter_test/flutter_test.dart';

ServiceItem svc(int id, String type, double price) => ServiceItem(
      id: id,
      code: 'S$id',
      name: 'Service $id',
      categoryId: 1,
      categoryName: 'AC',
      pricingType: type,
      price: price,
      durationMinutes: 60,
      gstApplicable: true,
      gstRate: 18,
    );

void main() {
  group('BookingDraft', () {
    test('estimate counts only priced services', () {
      final d = BookingDraft(type: 'SERVICE')
        ..setQty(svc(1, 'FIXED', 499), 2)
        ..setQty(svc(2, 'QUOTATION', 0), 1)
        ..setQty(svc(3, 'FREE', 0), 1);
      expect(d.estimate, 998);
      expect(d.hasQuotationItems, isTrue);
    });

    test('quantity 0 removes a line and quantity is clamped', () {
      final s = svc(1, 'FIXED', 100);
      final d = BookingDraft(type: 'SERVICE')..setQty(s, 99);
      expect(d.lines[1]!.qty, 50);
      d.setQty(s, 0);
      expect(d.lines, isEmpty);
    });

    test('step validation', () {
      final service = BookingDraft(type: 'SERVICE');
      expect(service.validateStep(0), isNotNull);
      service.setQty(svc(1, 'FIXED', 100), 1);
      expect(service.validateStep(0), isNull);
      expect(service.validateStep(1), isNotNull);
      service.addressId = 5;
      expect(service.validateStep(1), isNull);
      expect(service.validateStep(2), isNotNull);

      final repair = BookingDraft(type: 'REPAIR')..problemDescription = 'no';
      expect(repair.validateStep(0), isNotNull);
      repair.problemDescription = 'AC is not cooling';
      expect(repair.validateStep(0), isNull);
    });

    test('payload formats date and items', () {
      final d = BookingDraft(type: 'SERVICE')
        ..setQty(svc(7, 'FIXED', 100), 2)
        ..addressId = 3
        ..date = DateTime(2026, 3, 9);
      final p = d.toPayload();
      expect(p['scheduledDate'], '2026-03-09');
      expect(p['items'], [
        {'serviceId': 7, 'quantity': 2}
      ]);
    });
  });

  group('My bookings tabs', () {
    BookingTab tabOf(String status, String date) => BookingTab.of(
          BookingSummary(
            id: 1,
            number: 'B1',
            type: 'SERVICE',
            status: status,
            paymentStatus: 'UNPAID',
            scheduledDate: '${date}T00:00:00.000Z',
            estimatedTotal: 0,
            title: 'AC',
          ),
          '2026-12-01',
        );
    test('open visits are split by date', () {
      expect(tabOf(BookingStatus.assigned, '2026-12-01'), BookingTab.today);
      expect(tabOf(BookingStatus.onTheWay, '2026-12-03'), BookingTab.upcoming);
      expect(tabOf(BookingStatus.confirmed, '2026-11-28'), BookingTab.upcoming, reason: 'an unfinished older visit must stay visible');
    });
    test('finished visits are completed even when dated today', () {
      for (final s in BookingStatus.closed) {
        expect(tabOf(s, '2026-12-01'), BookingTab.completed);
      }
    });
  });

  group('My jobs tabs', () {
    Job job(int id, String status, String date) => Job(
          id: id,
          number: 'LAS$id',
          type: 'SERVICE',
          status: status,
          assignmentStatus: 'ACCEPTED',
          scheduledDate: '${date}T00:00:00.000Z',
          customerName: 'A',
          customerPhone: '+91',
          address: 'X',
          items: const [],
        );
    List<int> ids(JobTab tab, List<Job> jobs) => tab.select(jobs, '2026-12-01').map((j) => j.id).toList();

    test('open jobs are in today or upcoming, never both and never lost', () {
      final open = [job(1, BookingStatus.accepted, '2026-11-28'), job(2, BookingStatus.assigned, '2026-12-01'), job(3, BookingStatus.onTheWay, '2026-12-03')];
      expect(ids(JobTab.today, open), [2]);
      expect(ids(JobTab.upcoming, open), [1, 3]);
    });
    test('completed leaves out cancelled jobs and shows the newest first', () {
      final closed = [job(1, BookingStatus.completed, '2026-11-20'), job(2, BookingStatus.cancelled, '2026-11-25'), job(3, BookingStatus.completed, '2026-12-01')];
      expect(ids(JobTab.completed, closed), [3, 1]);
    });
  });

  group('Dashboard counters', () {
    Job job(int id, String status) =>
        Job(id: id, number: 'L', type: 'SERVICE', status: status, assignmentStatus: 'ACCEPTED', scheduledDate: '2026-12-01', customerName: 'A', customerPhone: '+91', address: 'X', items: const []);
    test('every open status is listed under exactly one counter', () {
      const open = [BookingStatus.assigned, BookingStatus.accepted, BookingStatus.onTheWay, BookingStatus.arrived, BookingStatus.inProgress];
      for (final s in open) {
        final hits = [JobFilter.pending, JobFilter.accepted, JobFilter.working].where((f) => f.select([job(1, s)]).isNotEmpty);
        expect(hits, hasLength(1), reason: s);
      }
    });
    test('done leaves out cancelled jobs', () {
      expect(JobFilter.done.select([job(1, BookingStatus.completed), job(2, BookingStatus.cancelled), job(3, BookingStatus.completed)]).map((j) => j.id), [3, 1]);
    });
  });

  group('Job workflow', () {
    Job job(String status) => Job(id: 1, number: 'LAS', type: 'SERVICE', status: status, assignmentStatus: 'ASSIGNED', scheduledDate: '2026-01-01', customerName: 'A', customerPhone: '+91', address: 'X', items: const []);

    test('next action follows the field sequence', () {
      expect(job('ASSIGNED').nextAction, JobAction.respond);
      expect(job('ACCEPTED').nextAction?.targetStatus, 'ON_THE_WAY');
      expect(job('ON_THE_WAY').nextAction?.targetStatus, 'ARRIVED');
      expect(job('ARRIVED').nextAction?.targetStatus, 'IN_PROGRESS');
      expect(job('IN_PROGRESS').nextAction, JobAction.complete);
      expect(job('COMPLETED').nextAction, isNull);
    });
  });

  group('Role routing', () {
    test('technician vs customer', () {
      const tech = AppUser(id: 1, name: 'Ravi K', mobile: '9', userType: 'STAFF', roles: ['TECHNICIAN'], staffId: 3);
      const cust = AppUser(id: 2, name: 'Anita', mobile: '9', userType: 'CUSTOMER', roles: ['CUSTOMER'], customerId: 4);
      expect(tech.isTechnician, isTrue);
      expect(cust.isTechnician, isFalse);
      expect(cust.isCustomer, isTrue);
      expect(tech.firstName, 'Ravi');
    });
  });

  group('Validators', () {
    test('mobile, pin, password, email', () {
      expect(Validators.mobile('9876543210'), isNull);
      expect(Validators.mobile('1234567890'), isNotNull);
      expect(Validators.pincode('452010'), isNull);
      expect(Validators.pincode('052010'), isNotNull);
      expect(Validators.password('abcdefgh'), isNotNull);
      expect(Validators.password('abcd1234'), isNull);
      expect(Validators.optionalEmail(''), isNull);
      expect(Validators.optionalEmail('bad@'), isNotNull);
      expect(Validators.name('Ñandú José'), isNull);
    });

    test('humanize', () {
      expect(Fmt.humanize('ON_THE_WAY'), 'On The Way');
    });
  });

  group('payment state', () {
    test('follows balance, then pending payments', () {
      expect(PaymentState.of(total: 883, balance: 883, pending: 0), PaymentState.unpaid);
      expect(PaymentState.of(total: 883, balance: 883, pending: 883), PaymentState.pendingVerification);
      expect(PaymentState.of(total: 883, balance: 383, pending: 0), PaymentState.partiallyPaid);
      expect(PaymentState.of(total: 883, balance: 0, pending: 0), PaymentState.paid);
    });
    test('a settled bill stays done while a duplicate payment is queued', () {
      expect(PaymentState.of(total: 883, balance: 0, pending: 883), PaymentState.paid);
    });
    test('verified payments read as Payment Done', () {
      expect(PaymentState.labels[PaymentState.paid], 'Payment Done');
      expect(PaymentState.labels[PaymentState.verified], 'Payment Done');
    });
  });

  test('money is whole rupees, rounded up', () {
    expect(Fmt.money(824.82), '₹825');
    expect(Fmt.money(883.0000001), '₹883');
    expect(Fmt.money(0), '₹0');
    expect(Fmt.moneyExact(134.64), '₹134.64');
    expect(Fmt.moneyExact(748), '₹748');
  });

  test('email follows the server rule', () {
    for (final ok in ['a@b.in', 'first.last+x@mail.example.com']) {
      expect(Validators.optionalEmail(ok), isNull, reason: ok);
    }
    for (final bad in ['a@b', 'a@b.c', 'a..b@c.com', '.a@c.com', 'a@c_d.com', 'a b@c.com']) {
      expect(Validators.optionalEmail(bad), isNotNull, reason: bad);
    }
  });

  group('form validators', () {
    test('name needs a letter', () {
      expect(Validators.name('Ravi 1'), isNull);
      expect(Validators.name('रवि'), isNull);
      expect(Validators.name('12345'), isNotNull);
      expect(Validators.name('A'), isNotNull);
    });
    test('identifier accepts mobile, email or username only', () {
      for (final ok in ['9000000005', 'a@b.co', 'tech', 'Ravi.k_1']) {
        expect(Validators.identifier(ok), isNull, reason: ok);
      }
      for (final bad in ['', '12345', '90000000051', 'a@b', 'has space']) {
        expect(Validators.identifier(bad), isNotNull, reason: bad);
      }
    });
    test('payment reference', () {
      expect(Validators.reference('412345678901'), isNull);
      expect(Validators.reference('12345'), isNotNull);
      expect(Validators.reference('UTR 123456'), isNotNull);
    });
    test('amount', () {
      final v = Validators.amount(max: 883);
      expect(v('883'), isNull);
      expect(Validators.amount(max: 824.82)('825'), isNull);
      expect(Validators.amount(max: 824.82)('826'), isNotNull);
      for (final bad in ['', '0', '10.5', '884', '1.2.3']) {
        expect(v(bad), isNotNull, reason: bad);
      }
    });
    test('otp', () {
      expect(Validators.otp('123456'), isNull);
      expect(Validators.otp('12a456'), isNotNull);
      expect(Validators.optionalOtp(''), isNull);
      expect(Validators.optionalOtp('12'), isNotNull);
    });
  });
}
