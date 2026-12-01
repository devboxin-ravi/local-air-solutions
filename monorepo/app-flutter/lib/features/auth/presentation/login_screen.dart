/// Sign in for customers and technicians (role decides the app experience), with optional OTP step.
library;

import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/constants/app_constants.dart';
import '../../../core/network/api_client.dart';
import '../../../core/utils/formatters.dart';
import '../../../shared/themes/app_theme.dart';
import '../../../shared/widgets/app_widgets.dart';
import '../../../shared/widgets/cool_air_hero.dart';
import '../domain/auth_entity.dart';
import 'auth_provider.dart';

class LoginScreen extends ConsumerStatefulWidget {
  const LoginScreen({super.key});
  @override
  ConsumerState<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends ConsumerState<LoginScreen> {
  static const double _heroShare = 0.34;
  static const double _heroMin = 190;
  static const double _heroMax = 360;
  static const double _formMaxWidth = 480;

  final _form = GlobalKey<FormState>();
  final _id = TextEditingController();
  final _pw = TextEditingController();
  final _otp = TextEditingController();
  bool _obscure = true;
  bool _loading = false;
  String? _error;

  @override
  void dispose() {
    _id.dispose();
    _pw.dispose();
    _otp.dispose();
    super.dispose();
  }

  Future<void> _run(Future<void> Function() action) async {
    FocusScope.of(context).unfocus();
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      await action();
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  void _submit() {
    if (!_form.currentState!.validate()) return;
    _run(() => ref.read(authControllerProvider.notifier).login(_id.text, _pw.text));
  }

  void _verify() {
    if (!_form.currentState!.validate()) return;
    _run(() => ref.read(authControllerProvider.notifier).verifyOtp(_otp.text));
  }

  @override
  Widget build(BuildContext context) {
    final otpStep = ref.watch(authControllerProvider.select((s) => s.status == AuthStatus.otpRequired));
    final media = MediaQuery.of(context);
    final heroHeight = (media.size.height * _heroShare).clamp(_heroMin, _heroMax) + media.padding.top;
    // With the keyboard open the sheet slides over the hero so the whole form stays in view.
    final typing = media.viewInsets.bottom > 0;
    final sheetTop = typing ? media.padding.top + Space.lg : heroHeight - Radii.xxl;
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: StatusBarStyles.onBrand,
      child: Scaffold(
        backgroundColor: AppColors.surface,
        body: Stack(children: [
          CoolAirHero(height: heroHeight),
          LayoutBuilder(
            builder: (context, box) => SingleChildScrollView(
              physics: const ClampingScrollPhysics(),
              child: Column(children: [
                AnimatedContainer(duration: Motion.medium, curve: Motion.curve, height: sheetTop),
                Container(
                  width: double.infinity,
                  constraints: BoxConstraints(minHeight: math.max(0, box.maxHeight - sheetTop)),
                  decoration: const BoxDecoration(
                    color: AppColors.surface,
                    borderRadius: BorderRadius.vertical(top: Radius.circular(Radii.xxl)),
                    boxShadow: AppShadows.raised,
                  ),
                  child: Align(
                    alignment: Alignment.topCenter,
                    heightFactor: 1,
                    child: ConstrainedBox(
                      constraints: const BoxConstraints(maxWidth: _formMaxWidth),
                      child: Padding(
                        padding: EdgeInsets.fromLTRB(Space.xxl, Space.xxl, Space.xxl, Space.lg + media.padding.bottom),
                        child: Form(
                          key: _form,
                          autovalidateMode: AutovalidateMode.onUserInteractionIfError,
                          child: AutofillGroup(
                            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                              _SheetHeader(
                                title: otpStep ? LoginTexts.otpTitle : LoginTexts.title,
                                subtitle: otpStep ? LoginTexts.otpSubtitle : LoginTexts.subtitle,
                              ),
                              const SizedBox(height: Space.xl),
                              if (_error case final message?) _ErrorBanner(message),
                              ...(otpStep ? _otpFields() : _signInFields()),
                            ]),
                          ),
                        ),
                      ),
                    ),
                  ),
                ),
              ]),
            ),
          ),
        ]),
      ),
    );
  }

  List<Widget> _signInFields() => [
        TextFormField(
          controller: _id,
          keyboardType: TextInputType.emailAddress,
          textInputAction: TextInputAction.next,
          autofillHints: const [AutofillHints.username],
          maxLength: Limits.emailMax,
          decoration: const InputDecoration(labelText: LoginTexts.identifierLabel, prefixIcon: Icon(Icons.person_outline_rounded), counterText: ''),
          validator: Validators.identifier,
        ),
        const SizedBox(height: Space.lg),
        TextFormField(
          controller: _pw,
          obscureText: _obscure,
          textInputAction: TextInputAction.done,
          autofillHints: const [AutofillHints.password],
          onFieldSubmitted: (_) => _submit(),
          maxLength: Limits.passwordMax,
          decoration: InputDecoration(
            counterText: '',
            labelText: LoginTexts.passwordLabel,
            prefixIcon: const Icon(Icons.lock_outline_rounded),
            suffixIcon: IconButton(
              icon: Icon(_obscure ? Icons.visibility_outlined : Icons.visibility_off_outlined, color: AppColors.slate),
              onPressed: () => setState(() => _obscure = !_obscure),
              tooltip: _obscure ? LoginTexts.showPassword : LoginTexts.hidePassword,
            ),
          ),
          validator: (v) => (v == null || v.isEmpty) ? LoginTexts.passwordRequired : null,
        ),
        Align(
          alignment: Alignment.centerRight,
          child: TextButton(onPressed: () => context.push(AppRoutes.forgotPassword), child: const Text(LoginTexts.forgotPassword)),
        ),
        const SizedBox(height: Space.sm),
        PrimaryButton(label: LoginTexts.signIn, loading: _loading, onPressed: _submit),
        const SizedBox(height: Space.xxl),
        _CreateAccountPrompt(onTap: () => context.push(AppRoutes.register)),
        const SizedBox(height: Space.xxxl),
        const _DeveloperCredit(),
      ];

  List<Widget> _otpFields() => [
        TextFormField(
          controller: _otp,
          keyboardType: TextInputType.number,
          inputFormatters: [FilteringTextInputFormatter.digitsOnly],
          maxLength: Limits.otpLength,
          textAlign: TextAlign.center,
          autofillHints: const [AutofillHints.oneTimeCode],
          style: const TextStyle(fontSize: 26, letterSpacing: 12, fontWeight: FontWeight.w800),
          decoration: const InputDecoration(counterText: '', hintText: LoginTexts.otpHint),
          validator: Validators.otp,
        ),
        const SizedBox(height: Space.lg),
        PrimaryButton(label: LoginTexts.verify, loading: _loading, onPressed: _verify),
        const SizedBox(height: Space.sm),
        TextButton(onPressed: () => ref.read(authControllerProvider.notifier).cancelOtp(), child: const Text(LoginTexts.backToSignIn)),
      ];
}

/// Logo, title and one-line subtitle at the top of the sheet.
class _SheetHeader extends StatelessWidget {
  const _SheetHeader({required this.title, required this.subtitle});
  final String title;
  final String subtitle;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      const BrandLogo(height: 46),
      const SizedBox(height: Space.lg),
      Text(title, style: t.headlineMedium),
      const SizedBox(height: Space.xs),
      Text(subtitle, style: t.bodyLarge?.copyWith(color: AppColors.slate, letterSpacing: 0)),
    ]);
  }
}

class _ErrorBanner extends StatelessWidget {
  const _ErrorBanner(this.message);
  final String message;

  @override
  Widget build(BuildContext context) => Semantics(
        liveRegion: true,
        child: Container(
          margin: const EdgeInsets.only(bottom: Space.lg),
          padding: const EdgeInsets.all(Space.md),
          decoration: BoxDecoration(color: AppColors.redSoft, borderRadius: BorderRadius.circular(Radii.md)),
          child: Row(children: [
            const Icon(Icons.error_outline, color: AppColors.red, size: 20),
            const SizedBox(width: Space.sm),
            Expanded(child: Text(message, style: const TextStyle(color: AppColors.red, fontWeight: FontWeight.w600))),
          ]),
        ),
      );
}

/// One line: muted question followed by an arrowed text link. Wraps on narrow screens.
class _CreateAccountPrompt extends StatelessWidget {
  const _CreateAccountPrompt({required this.onTap});
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    return Wrap(alignment: WrapAlignment.center, crossAxisAlignment: WrapCrossAlignment.center, children: [
      Text(LoginTexts.newHere, textAlign: TextAlign.center, style: t.bodyMedium?.copyWith(letterSpacing: 0)),
      TextButton(
        onPressed: onTap,
        style: TextButton.styleFrom(
          padding: const EdgeInsets.symmetric(horizontal: Space.sm),
          textStyle: t.labelLarge?.copyWith(letterSpacing: 0),
        ),
        child: const Row(mainAxisSize: MainAxisSize.min, children: [
          Flexible(child: Text(LoginTexts.createAccount)),
          SizedBox(width: Space.xs),
          Icon(Icons.arrow_forward_rounded, size: 17),
        ]),
      ),
    ]);
  }
}

class _DeveloperCredit extends StatelessWidget {
  const _DeveloperCredit();

  @override
  Widget build(BuildContext context) {
    final style = Theme.of(context).textTheme.bodySmall?.copyWith(letterSpacing: 0);
    return Text.rich(
      TextSpan(text: LoginTexts.developedBy, style: style, children: [
        TextSpan(text: LoginTexts.developerName, style: style?.copyWith(color: AppColors.blue, fontWeight: FontWeight.w700)),
      ]),
      textAlign: TextAlign.center,
    );
  }
}
