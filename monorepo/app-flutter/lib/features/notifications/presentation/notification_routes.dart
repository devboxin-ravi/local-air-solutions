/// Which page a notification opens, for the in-app list and for tapped push messages.
library;

import '../../../core/constants/app_constants.dart';

/// Null when there is nothing to open.
String? notificationRoute({required bool isTechnician, required String event, String? targetType, int? targetId}) {
  if (isTechnician) return targetType == NotificationKeys.targetBooking && targetId != null ? AppRoutes.techJobPath(targetId) : null;
  if (targetId != null) {
    switch (targetType) {
      case NotificationKeys.targetBooking:
        return AppRoutes.bookingPath(targetId);
      case NotificationKeys.targetInvoice:
        return AppRoutes.invoicePath(targetId);
      case NotificationKeys.targetAmc:
        return AppRoutes.amcPath(targetId);
      case NotificationKeys.targetPayment:
        return AppRoutes.payments;
    }
  }
  if (NotificationKeys.paymentEvents.contains(event)) return AppRoutes.payments;
  if (NotificationKeys.invoiceEvents.contains(event)) return AppRoutes.invoices;
  if (NotificationKeys.reminderEvents.contains(event)) return AppRoutes.reminders;
  if (NotificationKeys.amcEvents.contains(event)) return AppRoutes.amc;
  return null;
}
