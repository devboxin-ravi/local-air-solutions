/// Animated brand hero: a split AC blowing cool air with drifting leaves (from the logo).
/// Drawn in code, so it stays crisp at any size. Holds still when the user turns animations off.
/// UI only.
library;

import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../themes/app_theme.dart';

class CoolAirHero extends StatefulWidget {
  const CoolAirHero({super.key, required this.height});
  final double height;

  @override
  State<CoolAirHero> createState() => _CoolAirHeroState();
}

class _CoolAirHeroState extends State<CoolAirHero> with SingleTickerProviderStateMixin {
  late final AnimationController _breeze = AnimationController(vsync: this, duration: Motion.breeze);

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (MediaQuery.disableAnimationsOf(context)) {
      _breeze.stop();
    } else if (!_breeze.isAnimating) {
      _breeze.repeat();
    }
  }

  @override
  void dispose() {
    _breeze.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => ExcludeSemantics(
        child: RepaintBoundary(
          child: DecoratedBox(
            decoration: const BoxDecoration(gradient: AppColors.brandGradient),
            child: SizedBox(
              width: double.infinity,
              height: widget.height,
              child: CustomPaint(painter: _CoolAirPainter(_breeze, MediaQuery.paddingOf(context).top)),
            ),
          ),
        ),
      );
}

class _CoolAirPainter extends CustomPainter {
  _CoolAirPainter(this.breeze, this.topInset) : super(repaint: breeze);
  final Animation<double> breeze;
  final double topInset;

  static const int _ribbons = 7;
  static const int _flakes = 16;
  static const int _leaves = 4;
  static const double _golden = 0.618;
  static const String _display = '24°';

  @override
  void paint(Canvas canvas, Size size) {
    final phase = breeze.value;
    final area = size.height - topInset;
    final w = math.min(size.width * 0.74, area * 1.25);
    final h = w * 0.31;
    final body = Rect.fromLTWH((size.width - w) / 2, topInset + area * 0.13, w, h);
    final slot = Rect.fromLTRB(body.left + w * 0.07, body.top + h * 0.72, body.right - w * 0.07, body.top + h * 0.9);

    // Light pooling behind the unit
    final glow = Rect.fromCircle(center: body.center.translate(0, h * 0.5), radius: w * 0.85);
    canvas.drawRect(Offset.zero & size,
        Paint()..shader = RadialGradient(colors: [AppColors.sky.withValues(alpha: 0.38), AppColors.sky.withValues(alpha: 0)]).createShader(glow));

    _unit(canvas, body, slot);
    _air(canvas, size, slot, phase);
    _drift(canvas, size, slot, phase);
  }

  void _air(Canvas c, Size size, Rect slot, double phase) {
    final length = size.height - slot.bottom;
    // Soft mist: each ribbon widens and fades as it falls, with a blur so edges never look solid.
    final paint = Paint()
      ..maskFilter = const MaskFilter.blur(BlurStyle.normal, 5)
      ..shader = LinearGradient(
        begin: Alignment.topCenter,
        end: Alignment.bottomCenter,
        colors: [Colors.white.withValues(alpha: 0.75), Colors.white.withValues(alpha: 0.26), Colors.white.withValues(alpha: 0)],
        stops: const [0, 0.4, 0.95],
      ).createShader(Rect.fromLTWH(0, slot.bottom, size.width, length));
    const steps = 22;
    for (var i = 0; i < _ribbons; i++) {
      final spread = (i - (_ribbons - 1) / 2) / ((_ribbons - 1) / 2);
      final x0 = slot.left + slot.width * (i + 0.5) / _ribbons;
      final lane = slot.width / _ribbons;
      final left = <Offset>[];
      final right = <Offset>[];
      for (var s = 0; s <= steps; s++) {
        final p = s / steps;
        final sway = math.sin(p * 4.2 + i * 0.9 - phase * 2 * math.pi) * 14 * p;
        final x = x0 + spread * slot.width * 0.24 * p * p + sway;
        final half = lane * (0.2 + (i.isEven ? 0.5 : 0.22) * p);
        left.add(Offset(x - half, slot.bottom + length * p));
        right.add(Offset(x + half, slot.bottom + length * p));
      }
      c.drawPath(Path()..addPolygon([...left, ...right.reversed], true), paint);
    }
  }

  void _unit(Canvas c, Rect body, Rect slot) {
    final w = body.width;
    final h = body.height;
    final shape = RRect.fromRectAndRadius(body, Radius.circular(h * 0.2));
    c.drawShadow(Path()..addRRect(shape.shift(const Offset(0, 5))), AppColors.navy, 12, false);
    c.drawRRect(
        shape,
        Paint()
          ..shader = const LinearGradient(
            begin: Alignment.topCenter,
            end: Alignment.bottomCenter,
            colors: [Colors.white, Color(0xFFF3F6FA), Color(0xFFD8E0EA)],
            stops: [0, 0.62, 1],
          ).createShader(body));
    c.drawLine(
        Offset(body.left + w * 0.02, body.top + h * 0.62),
        Offset(body.right - w * 0.02, body.top + h * 0.62),
        Paint()
          ..color = AppColors.border
          ..strokeWidth = 1.2);

    // Lit temperature display and power light
    final temp = TextPainter(
      text: TextSpan(text: _display, style: TextStyle(color: AppColors.blue.withValues(alpha: 0.75), fontSize: h * 0.22, fontWeight: FontWeight.w700)),
      textDirection: TextDirection.ltr,
    )..layout();
    temp.paint(c, Offset(body.right - w * 0.09 - temp.width, body.top + h * 0.2));
    temp.dispose();
    c.drawCircle(Offset(body.left + w * 0.09, body.top + h * 0.33), h * 0.035, Paint()..color = AppColors.green);

    // Outlet, louvres and flap
    c.drawRRect(RRect.fromRectAndRadius(slot, Radius.circular(h * 0.06)), Paint()..color = AppColors.navy);
    final slat = Paint()
      ..color = AppColors.slateLight.withValues(alpha: 0.5)
      ..strokeWidth = 1;
    for (var x = slot.left + 8; x < slot.right - 6; x += 9) {
      c.drawLine(Offset(x, slot.top + 2), Offset(x, slot.bottom - 2), slat);
    }
    c.drawLine(
        Offset(slot.left + 3, slot.bottom),
        Offset(slot.right - 3, slot.bottom),
        Paint()
          ..color = Colors.white
          ..strokeWidth = 2.6
          ..strokeCap = StrokeCap.round);
  }

  /// Cool specks and leaves carried down by the air; whole-number speeds keep the loop seamless.
  void _drift(Canvas c, Size size, Rect slot, double phase) {
    final length = size.height - slot.bottom;
    for (var k = 0; k < _flakes; k++) {
      final p = (k * _golden + phase) % 1;
      final lane = (k * _golden * 7) % 1;
      final x = slot.left + slot.width * lane + (lane - 0.5) * slot.width * 0.5 * p + math.sin((p * 2 + k) * math.pi) * 6;
      c.drawCircle(Offset(x, slot.bottom + length * p), 1.2 + (k % 3) * 0.7, Paint()..color = Colors.white.withValues(alpha: 0.65 * math.sin(p * math.pi)));
    }
    for (var k = 0; k < _leaves; k++) {
      final p = (k / _leaves + phase) % 1;
      final side = k.isEven ? -1.0 : 1.0;
      final x = slot.center.dx + side * slot.width * (0.3 + 0.3 * p) + math.sin((p * 2 + k) * math.pi) * 14;
      c.save();
      c.translate(x, slot.bottom + length * (0.08 + 0.8 * p));
      c.rotate(side * (0.5 + p * 2.4));
      _leaf(c, 15 + (k % 2) * 5, math.sin(p * math.pi));
      c.restore();
    }
  }

  void _leaf(Canvas c, double s, double alpha) {
    final shape = Path()
      ..moveTo(0, -s / 2)
      ..quadraticBezierTo(s * 0.55, -s * 0.1, 0, s / 2)
      ..quadraticBezierTo(-s * 0.55, -s * 0.1, 0, -s / 2);
    c.drawPath(shape, Paint()..color = AppColors.green.withValues(alpha: alpha));
    c.drawLine(
        Offset(0, -s * 0.3),
        Offset(0, s * 0.62),
        Paint()
          ..color = AppColors.greenDark.withValues(alpha: alpha)
          ..strokeWidth = 1
          ..strokeCap = StrokeCap.round);
  }

  @override
  bool shouldRepaint(_CoolAirPainter old) => old.topInset != topInset;
}
