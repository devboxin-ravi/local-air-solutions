/// Technician job providers and job action controller.
library;

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:image_picker/image_picker.dart';

import '../../../core/constants/app_constants.dart';
import '../data/job_repository.dart';
import '../domain/job_entities.dart';
import '../domain/job_payment.dart';
import '../../auth/presentation/auth_provider.dart';
import '../../finance/presentation/finance_providers.dart';

final jobRepositoryProvider = Provider<JobRepository>((_) => JobRepository());
final techDashboardProvider = FutureProvider<TechDashboard>((ref) {
  ref.watch(sessionUserIdProvider);
  return ref.read(jobRepositoryProvider).dashboard();
});
final techJobsProvider = FutureProvider.family<({List<Job> jobs, bool fromCache}), String>((ref, scope) {
  ref.watch(sessionUserIdProvider);
  return ref.read(jobRepositoryProvider).jobs(scope);
});
final jobProvider = FutureProvider.family<Job, int>((ref, id) {
  ref.watch(sessionUserIdProvider);
  return ref.read(jobRepositoryProvider).job(id);
});

final jobPaymentProvider = FutureProvider.autoDispose.family<JobPayment, int>((ref, id) async {
  ref.watch(sessionUserIdProvider);
  // Re-read whenever the job itself changes (e.g. work started or completed).
  ref.watch(jobProvider(id));
  final payment = await ref.read(jobRepositoryProvider).payment(id);
  refreshWhilePaymentOpen(ref, open: payment.pendingVerification > 0);
  return payment;
});

final extraServicesProvider = FutureProvider.autoDispose.family<List<ExtraService>, int?>((ref, branchId) => ref.read(jobRepositoryProvider).extraServices(branchId));

/// Takes or chooses one photo; returns its path, or null when cancelled.
final photoPickerProvider = Provider<Future<String?> Function(ImageSource)>(
  (_) => (source) async => (await ImagePicker().pickImage(source: source, imageQuality: Limits.imageQuality, maxWidth: Limits.imageMaxWidth))?.path,
);

/// Chooses several photos from the gallery; empty when cancelled.
final galleryPickerProvider = Provider<Future<List<String>> Function()>(
  (_) => () async => (await ImagePicker().pickMultiImage(imageQuality: Limits.imageQuality, maxWidth: Limits.imageMaxWidth, limit: Limits.maxPhotos)).map((f) => f.path).toList(),
);

/// Runs a job action, then refreshes every job view.
class JobActions {
  JobActions(this._ref);
  final Ref _ref;

  JobRepository get _repo => _ref.read(jobRepositoryProvider);

  void _refresh(int id) {
    _ref.invalidate(jobProvider(id));
    _ref.invalidate(jobPaymentProvider(id));
    _ref.invalidate(techJobsProvider);
    _ref.invalidate(techDashboardProvider);
  }

  Future<void> respond(int id, bool accept, {String? reason}) async {
    await _repo.respond(id, accept, reason: reason);
    _refresh(id);
  }

  Future<void> setStatus(int id, String status) async {
    await _repo.setStatus(id, status);
    _refresh(id);
  }

  Future<void> complete(int id, {required List<int> performed, String? note, String? otp}) async {
    await _repo.complete(id, performedItemIds: performed, note: note, otp: otp);
    _refresh(id);
  }

  Future<void> collect(int id, {required String method, required double amount, int? account, String? reference, String? photoPath, required String idempotencyKey}) async {
    await _repo.collect(id, method: method, amount: amount, account: account, reference: reference, photoPath: photoPath, idempotencyKey: idempotencyKey);
    _refresh(id);
  }

  Future<void> addExtraWork(int id, {required Map<int, int> services, String? note}) async {
    await _repo.addExtraWork(id, services: services, note: note);
    _refresh(id);
  }

  Future<void> removeExtraItem(int id, int itemId) async {
    await _repo.removeExtraItem(id, itemId);
    _refresh(id);
  }

  Future<void> addFinding(int id, String finding, {int? followUpMonths}) async {
    await _repo.addFinding(id, finding, followUpMonths: followUpMonths);
    _refresh(id);
  }

  Future<void> addNote(int id, String note) async {
    await _repo.addNote(id, note);
    _ref.invalidate(jobProvider(id));
  }

  Future<void> removePhoto(int id, int photoId) async {
    await _repo.removePhoto(id, photoId);
    _ref.invalidate(jobProvider(id));
  }

  Future<void> uploadPhotos(int id, String kind, List<String> paths) async {
    await _repo.uploadPhotos(id, kind, paths);
    _ref.invalidate(jobProvider(id));
  }
}

final jobActionsProvider = Provider<JobActions>((ref) => JobActions(ref));
