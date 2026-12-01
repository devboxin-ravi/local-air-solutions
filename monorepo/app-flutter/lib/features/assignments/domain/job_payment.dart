/// Pay-after-service: what is due on a job and the UPI link behind the technician's QR.
library;

import '../../../core/constants/app_constants.dart';
import '../../../core/utils/upi_link.dart';

class UpiAccount {
  const UpiAccount({required this.key, required this.label, required this.upiId, required this.payeeName});

  final int key;
  final String label;
  final String upiId;
  final String payeeName;

  /// Standard UPI deep link carrying the exact amount; any UPI app can scan it.
  String paymentLink({required double amount, required String note}) => upiPaymentLink(upiId: upiId, payeeName: payeeName, amount: amount, note: note);
}

/// Money recorded on the job and what the office decided about it.
class JobPaymentEntry {
  const JobPaymentEntry({required this.number, required this.method, required this.amount, required this.status, this.rejectionReason, this.byCustomer = false});

  final String number;
  final String method;
  final double amount;
  final String status;
  final String? rejectionReason;

  /// The customer paid this in the app while booking.
  final bool byCustomer;
}

/// Where the customer's payment for a job stands.
enum JobPaymentStatus { none, due, partlyPaid, verifying, paid }

class JobPayment {
  const JobPayment({
    required this.bookingNumber,
    required this.amountDue,
    required this.pendingVerification,
    required this.canCollect,
    required this.upiEnabled,
    required this.cashEnabled,
    required this.accounts,
    this.entries = const [],
    this.invoiceNumber,
    this.defaultAccount,
  });

  final String bookingNumber;
  final String? invoiceNumber;
  final double amountDue;

  /// Already recorded but not yet verified by the office.
  final double pendingVerification;
  final bool canCollect;
  final bool upiEnabled;
  final bool cashEnabled;
  final List<UpiAccount> accounts;
  final int? defaultAccount;
  final List<JobPaymentEntry> entries;

  double get verified => entries.where((e) => e.status == PaymentState.verified).fold(0, (s, e) => s + e.amount);

  JobPaymentStatus get status {
    if (amountDue > 0) return verified + pendingVerification > 0 ? JobPaymentStatus.partlyPaid : JobPaymentStatus.due;
    if (pendingVerification > 0) return JobPaymentStatus.verifying;
    return verified > 0 ? JobPaymentStatus.paid : JobPaymentStatus.none;
  }

  /// Nothing to show when no money is due and none was recorded.
  bool get isRelevant => status != JobPaymentStatus.none || entries.isNotEmpty;

  UpiAccount? account(int? key) {
    for (final a in accounts) {
      if (a.key == key) return a;
    }
    return accounts.isEmpty ? null : accounts.first;
  }
}
