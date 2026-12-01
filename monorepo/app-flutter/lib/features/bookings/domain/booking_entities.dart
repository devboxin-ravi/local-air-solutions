/// Booking entities and booking-draft business rules. Pure Dart.
library;

import '../../../core/constants/app_constants.dart';
import '../../catalog/domain/catalog_entities.dart';

class BookingLine {
  const BookingLine({required this.serviceName, required this.quantity, required this.unitPrice, required this.lineTotal, this.serviceId});
  final int? serviceId;
  final String serviceName;
  final int quantity;
  final double unitPrice;
  final double lineTotal;
}

class TimelineEvent {
  const TimelineEvent({required this.status, required this.at, this.note});
  final String status;
  final DateTime at;
  final String? note;
}

class BookingSummary {
  const BookingSummary({
    required this.id,
    required this.number,
    required this.type,
    required this.status,
    required this.paymentStatus,
    required this.scheduledDate,
    required this.estimatedTotal,
    required this.title,
    this.scheduledTime,
    this.technicianName,
    this.paymentMethod,
    this.amountDue,
  });

  final int id;
  final String number;
  final String type;
  final String status;
  final String paymentStatus;
  final String scheduledDate;
  final String? scheduledTime;
  final double estimatedTotal;
  final String title;
  final String? technicianName;

  /// Chosen while booking.
  final String? paymentMethod;

  /// Still to pay, GST included and less what is paid or being verified. Only the booking's own page has it.
  final double? amountDue;

  /// Something is left to pay on an open booking the customer chose to pay for up front.
  bool get canPayNow =>
      (amountDue ?? 0) > 0 &&
      BookingStatus.beforeWork.contains(status) &&
      (status == BookingStatus.pendingPayment || PaymentMethods.payNow.contains(paymentMethod));
}

/// Filters on the My bookings tab. Every booking is in exactly one of them.
enum BookingTab {
  /// Open visits scheduled for today.
  today,

  /// Every other open visit, including one whose date passed without being finished.
  upcoming,

  /// Finished: completed, cancelled or rejected.
  completed;

  /// [todayYmd] is the current date as yyyy-MM-dd.
  static BookingTab of(BookingSummary b, String todayYmd) {
    if (BookingStatus.closed.contains(b.status)) return completed;
    return b.scheduledDate.startsWith(todayYmd) ? today : upcoming;
  }
}

class BookingDetail {
  const BookingDetail({
    required this.summary,
    required this.items,
    required this.timeline,
    required this.address,
    this.technicianName,
    this.technicianPhone,
    this.invoices = const [],
    this.payments = const [],
    this.photos = const [],
  });

  final BookingSummary summary;
  final List<BookingLine> items;
  final List<TimelineEvent> timeline;
  final String address;
  final String? technicianName;
  final String? technicianPhone;
  final List<({int id, String number, double total, double balance, String status})> invoices;
  final List<({String method, double amount, String status})> payments;
  final List<({String kind, String path})> photos;

  Iterable<({int id, String number, double total, double balance, String status})> get _issued =>
      invoices.where((i) => i.status != PaymentState.invoiceDraft && i.status != PaymentState.invoiceCancelled);

  /// Submitted or collected, waiting for the office to verify.
  double get pendingVerification => payments.where((p) => p.status == PaymentState.pendingVerification).fold(0, (s, p) => s + p.amount);

  /// What the customer should see; issued invoices decide once they exist.
  String get paymentState => _issued.isEmpty
      ? summary.paymentStatus
      : PaymentState.of(
          total: _issued.fold(0, (s, i) => s + i.total),
          balance: _issued.fold(0, (s, i) => s + i.balance),
          pending: pendingVerification,
        );
}

/// Customer booking draft with validation and estimate rules.
class BookingDraft {
  BookingDraft({required this.type});

  final String type; // SERVICE | REPAIR
  final Map<int, ({ServiceItem service, int qty})> lines = {};
  int? productId;
  String problemCategory = '';
  String problemDescription = '';
  int? addressId;
  DateTime? date;
  TimeSlot? slot;
  String instructions = '';
  String paymentMethod = 'CASH';

  bool get isRepair => type == 'REPAIR';

  double get estimate => lines.values.fold(0, (s, l) => s + l.service.billablePrice * l.qty);

  /// The payment screen opens right after booking; a job priced on inspection has nothing to pay yet.
  bool get paysNow => estimate > 0 && PaymentMethods.payNow.contains(paymentMethod);
  bool get hasQuotationItems => lines.values.any((l) => l.service.isQuotation) || isRepair;

  void setQty(ServiceItem s, int qty) {
    if (qty <= 0) {
      lines.remove(s.id);
    } else {
      lines[s.id] = (service: s, qty: qty.clamp(1, 50));
    }
  }

  /// Returns the first validation problem for a step, or null when valid.
  String? validateStep(int step) {
    switch (step) {
      case 0:
        if (!isRepair && lines.isEmpty) return 'Select at least one service';
        if (isRepair && problemDescription.trim().length < 5) return 'Describe the problem (at least 5 characters)';
        return null;
      case 1:
        return addressId == null ? 'Choose a service address' : null;
      case 2:
        return date == null ? 'Pick a date' : null;
      default:
        return null;
    }
  }

  Map<String, dynamic> toPayload() => {
        'bookingType': type,
        'addressId': addressId,
        'productId': productId,
        'items': lines.values.map((l) => {'serviceId': l.service.id, 'quantity': l.qty}).toList(),
        'scheduledDate': date == null ? null : '${date!.year.toString().padLeft(4, '0')}-${date!.month.toString().padLeft(2, '0')}-${date!.day.toString().padLeft(2, '0')}',
        'slotId': slot?.id,
        'problemCategory': problemCategory.trim().isEmpty ? null : problemCategory.trim(),
        'problemDescription': problemDescription.trim().isEmpty ? null : problemDescription.trim(),
        'instructions': instructions.trim().isEmpty ? null : instructions.trim(),
        'paymentMethod': paymentMethod,
      };
}
