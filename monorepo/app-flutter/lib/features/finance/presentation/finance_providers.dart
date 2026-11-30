/// Invoices, payments, AMC and reminders providers.
library;

import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/constants/app_constants.dart';
import '../data/finance_repository.dart';
import '../domain/finance_entities.dart';
import '../../auth/presentation/auth_provider.dart';

final financeRepositoryProvider = Provider<FinanceRepository>((_) => FinanceRepository());
/// Re-checks the server shortly while a payment is not settled, so an approval made in the office
/// shows up on an open screen without a manual refresh.
void refreshWhilePaymentOpen(Ref ref, {required bool open}) {
  if (!open || !ref.mounted) return;
  final timer = Timer(PaymentState.refreshInterval, ref.invalidateSelf);
  ref.onDispose(timer.cancel);
}

final invoicesProvider = FutureProvider.autoDispose<List<Invoice>>((ref) async {
  ref.watch(sessionUserIdProvider);
  final list = await ref.read(financeRepositoryProvider).invoices();
  refreshWhilePaymentOpen(ref, open: list.any((i) => i.awaitsPayment));
  return list;
});
final invoiceProvider = FutureProvider.autoDispose.family<Invoice, int>((ref, id) async {
  ref.watch(sessionUserIdProvider);
  final invoice = await ref.read(financeRepositoryProvider).invoice(id);
  refreshWhilePaymentOpen(ref, open: invoice.awaitsPayment);
  return invoice;
});
final paymentsProvider = FutureProvider.autoDispose<List<PaymentRecord>>((ref) async {
  ref.watch(sessionUserIdProvider);
  final list = await ref.read(financeRepositoryProvider).payments();
  refreshWhilePaymentOpen(ref, open: list.any((p) => p.status == PaymentState.pendingVerification));
  return list;
});
final amcListProvider = FutureProvider<List<AmcContract>>((ref) {
  ref.watch(sessionUserIdProvider);
  return ref.read(financeRepositoryProvider).amcContracts();
});
final amcProvider = FutureProvider.family<AmcContract, int>((ref, id) {
  ref.watch(sessionUserIdProvider);
  return ref.read(financeRepositoryProvider).amc(id);
});
final remindersProvider = FutureProvider<List<Reminder>>((ref) {
  ref.watch(sessionUserIdProvider);
  return ref.read(financeRepositoryProvider).reminders();
});
