/// Standard UPI deep link carrying the exact amount; any UPI app can open or scan it.
String upiPaymentLink({required String upiId, required String payeeName, required double amount, required String note}) {
  final query = {'pa': upiId, 'pn': payeeName, 'am': amount.toStringAsFixed(2), 'cu': 'INR', 'tn': note};
  return 'upi://pay?${query.entries.map((e) => '${e.key}=${Uri.encodeComponent(e.value)}').join('&')}';
}
