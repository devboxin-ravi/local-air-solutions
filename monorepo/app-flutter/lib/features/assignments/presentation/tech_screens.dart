/// Technician app: today dashboard, job lists, history, profile.
/// Designed for outdoor use: high contrast, large touch targets, minimal steps.
library;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/config/app_config.dart';
import '../../../core/constants/app_constants.dart';
import '../../../core/utils/formatters.dart';
import '../../../core/utils/launcher.dart';
import '../../../shared/themes/app_theme.dart';
import '../../../shared/widgets/app_widgets.dart';
import '../../auth/presentation/auth_provider.dart';
import '../../auth/presentation/avatar_picker.dart';
import '../../notifications/presentation/notifications_screen.dart';
import '../domain/job_entities.dart';
import 'job_providers.dart';

class JobCard extends StatelessWidget {
  const JobCard({super.key, required this.job, required this.onTap, this.showDate = false});
  final Job job;
  final VoidCallback onTap;

  /// Adds the visit date to the time, for lists that cover several days.
  final bool showDate;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    final date = Fmt.dateOnlyShort(job.scheduledDate);
    final when = showDate ? [date, job.scheduledTime].whereType<String>().join(' · ') : job.scheduledTime ?? date;
    final (statusColor, _) = StatusColors.of(job.status);
    return AppCard(
      onTap: onTap,
      padding: EdgeInsets.zero,
      child: ClipRRect(
        borderRadius: BorderRadius.circular(Radii.lg),
        child: DecoratedBox(
          // Status stripe: the state of a job is readable at a glance, outdoors.
          decoration: BoxDecoration(border: Border(left: BorderSide(color: statusColor, width: 4))),
          child: Padding(
            padding: const EdgeInsets.all(Space.lg),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Row(children: [
                const Icon(Icons.schedule_rounded, size: 18, color: AppColors.blue),
                const SizedBox(width: 6),
                Expanded(child: Text(when, style: const TextStyle(fontWeight: FontWeight.w800, color: AppColors.blue))),
                const SizedBox(width: Space.sm),
                StatusBadge(job.status),
              ]),
              const SizedBox(height: Space.md),
              Row(children: [
                CircleAvatar(
                  radius: 22,
                  backgroundColor: AppColors.blueSoft,
                  child: Text(job.customerName.isEmpty ? '?' : job.customerName.characters.first.toUpperCase(), style: const TextStyle(color: AppColors.blue, fontWeight: FontWeight.w800, fontSize: 18)),
                ),
                const SizedBox(width: Space.md),
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(job.customerName, maxLines: 1, overflow: TextOverflow.ellipsis, style: t.titleMedium),
                    const SizedBox(height: 2),
                    Text(job.title, maxLines: 2, overflow: TextOverflow.ellipsis, style: t.bodyMedium?.copyWith(letterSpacing: 0)),
                  ]),
                ),
                const Icon(Icons.chevron_right_rounded, color: AppColors.slateLight),
              ]),
              const SizedBox(height: Space.md),
              Row(children: [
                const Icon(Icons.location_on_rounded, size: 18, color: AppColors.green),
                const SizedBox(width: 4),
                Expanded(child: Text(job.area ?? job.address, maxLines: 1, overflow: TextOverflow.ellipsis, style: t.bodySmall?.copyWith(fontWeight: FontWeight.w600, letterSpacing: 0))),
                const SizedBox(width: Space.sm),
                Text(job.number, style: t.bodySmall?.copyWith(letterSpacing: 0)),
              ]),
              const Divider(height: Space.xxl),
              Row(children: [
                Expanded(child: _JobFooter(job: job)),
                const SizedBox(width: Space.sm),
                _RoundAction(icon: Icons.call_rounded, tooltip: TechDashboardTexts.call, color: AppColors.greenDark, background: AppColors.greenSoft, onPressed: () => Launcher.call(job.customerPhone)),
                const SizedBox(width: Space.sm),
                _RoundAction(icon: Icons.navigation_rounded, tooltip: TechDashboardTexts.navigate, color: AppColors.blue, background: AppColors.blueSoft, onPressed: () => openJobDirections(job)),
              ]),
            ]),
          ),
        ),
      ),
    );
  }
}

/// What the technician has to do next, or that nothing is left.
class _JobFooter extends StatelessWidget {
  const _JobFooter({required this.job});
  final Job job;

  @override
  Widget build(BuildContext context) {
    final next = job.nextAction;
    final done = job.status == BookingStatus.completed;
    final (icon, label, color) = next != null
        ? (Icons.arrow_forward_rounded, 'Next: ${next.label}', AppColors.blue)
        : done
            ? (Icons.check_circle_rounded, TechDashboardTexts.jobDone, AppColors.greenDark)
            : (Icons.info_outline_rounded, TechDashboardTexts.noAction, AppColors.slate);
    return Row(children: [
      Icon(icon, size: 18, color: color),
      const SizedBox(width: 6),
      Expanded(child: Text(label, maxLines: 2, overflow: TextOverflow.ellipsis, style: TextStyle(color: color, fontWeight: FontWeight.w700, fontSize: 13.5))),
    ]);
  }
}

class _RoundAction extends StatelessWidget {
  const _RoundAction({required this.icon, required this.tooltip, required this.color, required this.background, required this.onPressed});
  final IconData icon;
  final String tooltip;
  final Color color;
  final Color background;
  final VoidCallback onPressed;

  @override
  Widget build(BuildContext context) => IconButton(
        onPressed: onPressed,
        tooltip: tooltip,
        icon: Icon(icon, size: 20),
        style: IconButton.styleFrom(foregroundColor: color, backgroundColor: background, fixedSize: const Size.square(Sizes.iconBox)),
      );
}

class TechDashboardScreen extends ConsumerStatefulWidget {
  const TechDashboardScreen({super.key});

  @override
  ConsumerState<TechDashboardScreen> createState() => _TechDashboardScreenState();
}

class _TechDashboardScreenState extends ConsumerState<TechDashboardScreen> {
  JobFilter _filter = JobFilter.today;

  @override
  Widget build(BuildContext context) {
    final jobs = ref.watch(techJobsProvider(_filter.scope));
    return Scaffold(
      body: RefreshIndicator(
        onRefresh: () async {
          ref.invalidate(techDashboardProvider);
          ref.invalidate(notificationsProvider);
          ref.invalidate(techJobsProvider);
          final _ = await ref.read(techJobsProvider(_filter.scope).future);
        },
        child: CustomScrollView(physics: const AlwaysScrollableScrollPhysics(), slivers: [
          SliverToBoxAdapter(child: _DashboardHeader(selected: _filter, onSelect: (f) => setState(() => _filter = f))),
          ...jobs.when(
            data: (r) => _list(_filter.select(r.jobs), r.fromCache),
            loading: () => const [SliverPadding(padding: EdgeInsets.all(Space.page), sliver: SliverToBoxAdapter(child: LoadingView(rows: 3)))],
            error: (e, _) => [SliverToBoxAdapter(child: ErrorView(message: friendlyError(e), onRetry: () => ref.invalidate(techJobsProvider(_filter.scope))))],
          ),
        ]),
      ),
    );
  }

  List<Widget> _list(List<Job> jobs, bool fromCache) => [
        SliverPadding(
          padding: const EdgeInsets.fromLTRB(Space.page, Space.xl, Space.page, 0),
          sliver: SliverToBoxAdapter(
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              if (fromCache) _OfflineBanner(),
              SectionHeader(_filter.title, subtitle: TechDashboardTexts.jobCount(jobs.length)),
              if (jobs.isEmpty) EmptyView(title: _filter.emptyTitle, message: TechDashboardTexts.emptyHint, icon: Icons.event_available_rounded),
            ]),
          ),
        ),
        SliverPadding(
          padding: const EdgeInsets.fromLTRB(Space.page, 0, Space.page, Space.page),
          sliver: SliverList.separated(
            itemCount: jobs.length,
            separatorBuilder: (_, __) => const SizedBox(height: Space.md),
            itemBuilder: (_, i) => JobCard(job: jobs[i], showDate: _filter != JobFilter.today, onTap: () => context.push(AppRoutes.techJobPath(jobs[i].id))),
          ),
        ),
      ];
}

/// Greeting, today's progress and the tappable counters.
class _DashboardHeader extends ConsumerWidget {
  const _DashboardHeader({required this.selected, required this.onSelect});
  final JobFilter selected;
  final ValueChanged<JobFilter> onSelect;

  static const Map<JobFilter, IconData> _icons = {
    JobFilter.today: Icons.today_rounded,
    JobFilter.pending: Icons.pending_actions_rounded,
    JobFilter.accepted: Icons.thumb_up_alt_rounded,
    JobFilter.working: Icons.handyman_rounded,
    JobFilter.done: Icons.task_alt_rounded,
  };

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final user = ref.watch(authControllerProvider).user;
    final dash = ref.watch(techDashboardProvider);
    final avatar = ref.watch(avatarProvider).value;
    final todayJobs = ref.watch(techJobsProvider(JobScopes.today)).value?.jobs;
    return GradientHeader(
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          CircleAvatar(
            radius: 24,
            backgroundColor: Colors.white,
            foregroundImage: avatar == null ? null : NetworkImage(avatar),
            // Offline: keep the icon instead of reporting an image error.
            onForegroundImageError: avatar == null ? null : (_, __) {},
            child: const Icon(Icons.engineering_rounded, color: AppColors.blue),
          ),
          const SizedBox(width: Space.md),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(Fmt.dateShort(DateTime.now().toIso8601String()), style: TextStyle(color: Colors.white.withValues(alpha: 0.78), fontSize: 13, fontWeight: FontWeight.w500)),
              Text('${TechDashboardTexts.greeting}, ${user?.firstName ?? ''}', maxLines: 1, overflow: TextOverflow.ellipsis, style: Theme.of(context).textTheme.headlineSmall?.copyWith(color: Colors.white)),
            ]),
          ),
          GlassIconButton(icon: Icons.notifications_none_rounded, tooltip: TechDashboardTexts.notifications, badge: ref.watch(unreadCountProvider), onPressed: () => context.push(AppRoutes.techNotifications)),
        ]),
        const SizedBox(height: Space.xl),
        if (todayJobs != null) ...[_TodayProgress(jobs: todayJobs), const SizedBox(height: Space.lg)],
        dash.when(
          data: (d) => Row(children: [
            for (final f in JobFilter.values) ...[
              if (f != JobFilter.values.first) const SizedBox(width: Space.sm),
              Expanded(child: _StatTile(label: f.label, value: f.count(d), icon: _icons[f]!, selected: f == selected, onTap: () => onSelect(f))),
            ],
          ]),
          loading: () => const SizedBox(height: 96),
          error: (e, _) => Text(friendlyError(e), style: const TextStyle(color: Colors.white)),
        ),
      ]),
    );
  }
}

class _TodayProgress extends StatelessWidget {
  const _TodayProgress({required this.jobs});
  final List<Job> jobs;

  @override
  Widget build(BuildContext context) {
    final total = jobs.length;
    final done = jobs.where((j) => j.status == BookingStatus.completed).length;
    const style = TextStyle(color: Colors.white, fontWeight: FontWeight.w600, fontSize: 13.5);
    if (total == 0) return const Text(TechDashboardTexts.noJobsToday, style: style);
    return Column(children: [
      Row(children: [
        const Expanded(child: Text(TechDashboardTexts.todayProgress, style: style)),
        Text(TechDashboardTexts.progress(done, total), style: style.copyWith(fontWeight: FontWeight.w800)),
      ]),
      const SizedBox(height: Space.sm),
      ClipRRect(
        borderRadius: BorderRadius.circular(Radii.pill),
        child: LinearProgressIndicator(value: done / total, minHeight: 8, color: AppColors.green, backgroundColor: Colors.white.withValues(alpha: 0.2)),
      ),
    ]);
  }
}

/// Tappable counter; the selected one turns white and drives the list below.
class _StatTile extends StatelessWidget {
  const _StatTile({required this.label, required this.value, required this.icon, required this.selected, required this.onTap});
  final String label;
  final int value;
  final IconData icon;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final radius = BorderRadius.circular(Radii.md);
    return Semantics(
      button: true,
      selected: selected,
      child: AnimatedContainer(
        duration: Motion.medium,
        curve: Motion.curve,
        decoration: BoxDecoration(
          color: Colors.white.withValues(alpha: selected ? 1 : 0.12),
          borderRadius: radius,
          border: Border.all(color: Colors.white.withValues(alpha: selected ? 1 : 0.22)),
          boxShadow: selected ? AppShadows.raised : null,
        ),
        child: Material(
          type: MaterialType.transparency,
          child: InkWell(
            onTap: onTap,
            borderRadius: radius,
            child: Padding(
              padding: const EdgeInsets.symmetric(vertical: Space.md, horizontal: Space.xs),
              child: Column(children: [
                Icon(icon, color: selected ? AppColors.blue : AppColors.green, size: 20),
                const SizedBox(height: Space.xs),
                Text('$value', style: TextStyle(color: selected ? AppColors.navy : Colors.white, fontSize: 20, fontWeight: FontWeight.w800)),
                FittedBox(
                  fit: BoxFit.scaleDown,
                  child: Text(label, style: TextStyle(color: selected ? AppColors.blue : Colors.white.withValues(alpha: 0.85), fontSize: 11.5, fontWeight: selected ? FontWeight.w700 : FontWeight.w500)),
                ),
              ]),
            ),
          ),
        ),
      ),
    );
  }
}

class _OfflineBanner extends StatelessWidget {
  @override
  Widget build(BuildContext context) => Container(
        margin: const EdgeInsets.only(bottom: Space.md),
        padding: const EdgeInsets.all(Space.md),
        decoration: BoxDecoration(color: AppColors.amberSoft, borderRadius: BorderRadius.circular(Radii.md)),
        child: const Row(children: [Icon(Icons.cloud_off_rounded, color: AppColors.amber), SizedBox(width: Space.sm), Expanded(child: Text(Messages.offlineData, style: TextStyle(fontWeight: FontWeight.w600, color: AppColors.navy)))]),
      );
}

class TechJobsScreen extends ConsumerWidget {
  const TechJobsScreen({super.key, this.history = false});
  final bool history;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    if (history) {
      return Scaffold(
        appBar: pageAppBar(context, title: JobTabTexts.historyTitle, subtitle: JobTabTexts.historySubtitle),
        body: const _JobList(scope: JobScopes.history, emptyTitle: JobTabTexts.completedEmpty),
      );
    }
    return DefaultTabController(
      length: JobTab.values.length,
      child: Scaffold(
        appBar: pageAppBar(
          context,
          title: JobTabTexts.title,
          subtitle: JobTabTexts.subtitle,
          bottom: const SegmentedTabs(labels: [JobTabTexts.today, JobTabTexts.upcoming, JobTabTexts.completed]),
        ),
        body: TabBarView(children: [
          for (final tab in JobTab.values)
            _JobList(
              scope: tab.scope,
              tab: tab,
              emptyTitle: switch (tab) {
                JobTab.today => JobTabTexts.todayEmpty,
                JobTab.upcoming => JobTabTexts.upcomingEmpty,
                JobTab.completed => JobTabTexts.completedEmpty,
              },
            ),
        ]),
      ),
    );
  }
}

class _JobList extends ConsumerWidget {
  const _JobList({required this.scope, required this.emptyTitle, this.tab});
  final String scope;
  final String emptyTitle;

  /// Narrows the list to one filter; null shows everything in [scope].
  final JobTab? tab;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final value = ref.watch(techJobsProvider(scope));
    return RefreshIndicator(
      onRefresh: () => ref.refresh(techJobsProvider(scope).future),
      child: value.when(
        data: (r) {
          final jobs = tab?.select(r.jobs, Fmt.ymd(DateTime.now())) ?? r.jobs;
          if (jobs.isEmpty) return ListView(children: [const SizedBox(height: 100), EmptyView(title: emptyTitle, icon: Icons.work_off_outlined)]);
          return ListView.separated(
            padding: const EdgeInsets.fromLTRB(Space.page, Space.xs, Space.page, Space.page),
            itemCount: jobs.length + (r.fromCache ? 1 : 0),
            separatorBuilder: (_, __) => const SizedBox(height: Space.md),
            itemBuilder: (_, i) {
              if (r.fromCache && i == 0) return _OfflineBanner();
              final j = jobs[i - (r.fromCache ? 1 : 0)];
              return JobCard(job: j, showDate: tab != JobTab.today, onTap: () => context.push(AppRoutes.techJobPath(j.id)));
            },
          );
        },
        loading: () => const LoadingView(),
        error: (e, _) => ErrorView(message: friendlyError(e), onRetry: () => ref.invalidate(techJobsProvider(scope))),
      ),
    );
  }
}

class TechProfileScreen extends ConsumerWidget {
  const TechProfileScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final user = ref.watch(authControllerProvider).user;
    final t = Theme.of(context).textTheme;
    return Scaffold(
      appBar: pageAppBar(context, title: 'Profile'),
      body: ListView(padding: const EdgeInsets.fromLTRB(Space.page, Space.xs, Space.page, Space.page), children: [
        ProfileHeaderCard(
          initials: (user?.name.isNotEmpty ?? false) ? user!.name.substring(0, 1).toUpperCase() : '?',
          name: user?.name ?? '',
          lines: ['${AppConstants.countryCode} ${user?.mobile ?? ''}'],
          badge: 'Technician',
          avatarUrl: ref.watch(avatarProvider).value,
          onAvatarTap: () => changeAvatar(context, ref),
        ),
        const SizedBox(height: Space.xl),
        MenuGroup(title: 'Work', items: [
          MenuEntry(icon: Icons.history_rounded, label: 'Job history', subtitle: 'Completed and closed jobs', onTap: () => context.go(AppRoutes.techHistory)),
          MenuEntry(icon: Icons.notifications_none_rounded, label: 'Notifications', tint: (AppColors.violet, AppColors.violetSoft), onTap: () => context.push(AppRoutes.techNotifications)),
        ]),
        const SizedBox(height: Space.xl),
        MenuGroup(items: [
          MenuEntry(
            icon: Icons.logout_rounded,
            label: 'Log out',
            destructive: true,
            onTap: () async {
              if (await confirmDialog(context, title: 'Log out?', message: 'Unsynced actions will be lost.', confirm: 'Log out', destructive: true)) {
                await ref.read(authControllerProvider.notifier).logout();
              }
            },
          ),
        ]),
        const SizedBox(height: Space.xl),
        Center(child: Text('${AppConfig.appName} · Technician v${AppConfig.appVersion}', style: t.bodySmall)),
      ]),
    );
  }
}

/// Opens directions to the job location (verified coordinates or address search).
Future<void> openJobDirections(Job job) => Launcher.directions(lat: job.latitude, lng: job.longitude, address: job.address);
