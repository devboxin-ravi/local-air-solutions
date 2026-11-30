/// In-app notifications data access.
library;

import '../../../core/constants/api_constants.dart';
import '../../../core/network/api_client.dart';

class AppNotification {
  const AppNotification({required this.id, required this.title, required this.body, required this.createdAt, required this.read, this.event = '', this.targetType, this.targetId});
  final int id;
  final String title;
  final String body;
  final String createdAt;
  final bool read;
  final String event;

  /// Record this notification is about, when the server could find it.
  final String? targetType;
  final int? targetId;
}

class NotificationRepository {
  NotificationRepository({ApiClient? client}) : _api = client ?? ApiClient.instance;
  final ApiClient _api;

  Future<List<AppNotification>> list() => _api
      .getPage(ApiConstants.notifications, query: {'pageSize': 50}, item: (j) {
        final target = j['target'] as Map?;
        return AppNotification(
          id: (j['id'] as num).toInt(),
          title: j['title'] as String,
          body: j['body'] as String,
          createdAt: j['createdAt'] as String,
          read: j['readAt'] != null,
          event: j['eventType'] as String? ?? '',
          targetType: target?['type'] as String?,
          targetId: (target?['id'] as num?)?.toInt(),
        );
      })
      .then((p) => p.items);

  Future<void> markAllRead() => _api.post(ApiConstants.notificationsRead, body: {'ids': 'all'}, parse: (_) {});
}
