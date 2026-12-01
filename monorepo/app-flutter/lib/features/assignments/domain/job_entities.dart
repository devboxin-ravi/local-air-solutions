/// Technician job entities and field-workflow rules. Pure Dart.
library;

import '../../../core/constants/app_constants.dart';

class JobItem {
  const JobItem({required this.id, required this.name, required this.quantity, required this.isPerformed, this.isExtra = false});
  final int id;
  final String name;
  final int quantity;
  final bool isPerformed;

  /// Added on site, over and above what was booked.
  final bool isExtra;
}

typedef JobPhoto = ({int id, String kind, String path, int? uploadedBy});

/// A service the technician can add as extra work.
typedef ExtraService = ({int id, String name, String code, double price});

/// Filters on the technician's My jobs screen.
enum JobTab {
  /// Open jobs scheduled for today.
  today,

  /// Every other open job, including one whose date passed without being finished.
  upcoming,
  completed;

  /// API list this tab is taken from; today and upcoming share one, so they also work offline.
  String get scope => this == completed ? JobScopes.history : JobScopes.active;

  /// [jobs] of this tab; [todayYmd] is the current date as yyyy-MM-dd. Completed is newest first.
  List<Job> select(List<Job> jobs, String todayYmd) => switch (this) {
        today => jobs.where((j) => j.scheduledDate.startsWith(todayYmd)).toList(),
        upcoming => jobs.where((j) => !j.scheduledDate.startsWith(todayYmd)).toList(),
        completed => jobs.where((j) => j.status == BookingStatus.completed).toList().reversed.toList(),
      };
}

class Job {
  const Job({
    required this.id,
    required this.number,
    required this.type,
    required this.status,
    required this.assignmentStatus,
    required this.scheduledDate,
    required this.customerName,
    required this.customerPhone,
    required this.address,
    required this.items,
    this.scheduledTime,
    this.area,
    this.latitude,
    this.longitude,
    this.problemDescription,
    this.instructions,
    this.productName,
    this.branchId,
    this.notes = const [],
    this.photos = const [],
    this.needsCompletionCode = false,
  });

  final int id;
  final String number;
  final String type;
  final String status;
  final String assignmentStatus;
  final String scheduledDate;
  final String? scheduledTime;
  final String customerName;
  final String customerPhone;
  final String address;
  final String? area;
  final double? latitude;
  final double? longitude;
  final String? problemDescription;
  final String? instructions;
  final String? productName;
  final int? branchId;
  final List<JobItem> items;
  final List<({String note, String author, String at, String kind})> notes;
  final List<JobPhoto> photos;

  /// The office asks for a code from the customer before this job can be completed.
  final bool needsCompletionCode;

  /// The technician is at the site: extra work can be added or removed.
  bool get canAddExtraWork => status == 'ARRIVED' || status == 'IN_PROGRESS';
  bool get canRecordFindings => canAddExtraWork || status == 'COMPLETED';

  bool get hasCoordinates => latitude != null && longitude != null;
  String get title => items.isNotEmpty ? items.map((i) => i.name).join(', ') : (problemDescription ?? 'Repair job');

  /// Next field action available to the technician, or null.
  JobAction? get nextAction => switch (status) {
        'ASSIGNED' => JobAction.respond,
        'ACCEPTED' => JobAction.onTheWay,
        'ON_THE_WAY' => JobAction.arrived,
        'ARRIVED' => JobAction.start,
        'IN_PROGRESS' => JobAction.complete,
        _ => null,
      };
}

enum JobAction {
  respond('Accept job', null),
  onTheWay('I’m on the way', 'ON_THE_WAY'),
  arrived('I’ve arrived', 'ARRIVED'),
  start('Start work', 'IN_PROGRESS'),
  complete('Complete job', null);

  const JobAction(this.label, this.targetStatus);
  final String label;
  final String? targetStatus;
}

/// Counters on the technician's dashboard; tapping one lists exactly the jobs it counts.
enum JobFilter {
  today('Today', 'Today’s assignments', 'No jobs today'),
  pending('Pending', 'Waiting for your response', 'No pending jobs'),
  accepted('Accepted', 'Accepted jobs', 'No accepted jobs'),
  working('Working', 'Work in progress', 'No work in progress'),
  done('Done', 'Completed jobs', 'No completed jobs yet');

  const JobFilter(this.label, this.title, this.emptyTitle);
  final String label;
  final String title;
  final String emptyTitle;

  String get scope => switch (this) {
        today => JobScopes.today,
        done => JobScopes.history,
        _ => JobScopes.active,
      };

  int count(TechDashboard d) => switch (this) {
        today => d.today,
        pending => d.pending,
        accepted => d.accepted,
        working => d.inProgress,
        done => d.completed,
      };

  List<Job> select(List<Job> jobs) => switch (this) {
        today => jobs,
        pending => _having(jobs, const [BookingStatus.assigned]),
        accepted => _having(jobs, const [BookingStatus.accepted, BookingStatus.onTheWay, BookingStatus.arrived]),
        working => _having(jobs, const [BookingStatus.inProgress]),
        done => _having(jobs, const [BookingStatus.completed]).reversed.toList(),
      };

  static List<Job> _having(List<Job> jobs, List<String> statuses) => jobs.where((j) => statuses.contains(j.status)).toList();
}

class TechDashboard {
  const TechDashboard({required this.today, required this.pending, required this.accepted, required this.inProgress, required this.completed});
  final int today;
  final int pending;
  final int accepted;
  final int inProgress;
  final int completed;
}
