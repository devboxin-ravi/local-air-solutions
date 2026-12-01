/// Pure formatting & validation helpers (no Flutter UI, no I/O).
library;

import 'package:intl/intl.dart';

import '../constants/app_constants.dart';

abstract class Fmt {
  static final _paise = NumberFormat.currency(locale: AppConstants.locale, symbol: AppConstants.currencySymbol, decimalDigits: 2);
  static final _rupees = NumberFormat.currency(locale: AppConstants.locale, symbol: AppConstants.currencySymbol, decimalDigits: 0);
  static final _date = DateFormat('dd MMM yyyy');
  static final _dateShort = DateFormat('EEE, dd MMM');
  static final _dateTime = DateFormat('dd MMM, hh:mm a');
  static final _ymd = DateFormat('yyyy-MM-dd');

  static double toNum(dynamic v) => v == null ? 0 : (v is num ? v.toDouble() : double.tryParse("$v") ?? 0);
  /// Whole rupees, always up: 824.82 → 825 (float noise never adds a rupee).
  static double ceilRupee(dynamic v) => (toNum(v) - 1e-6).ceilToDouble().clamp(0, double.infinity);

  /// Amounts people pay or read: whole rupees, rounded up.
  static String money(dynamic v) => _rupees.format(ceilRupee(v));

  /// Tax lines, which must add up: paise shown only when there are any.
  static String moneyExact(dynamic v) {
    final n = toNum(v);
    return (n - n.roundToDouble()).abs() < 0.005 ? _rupees.format(n) : _paise.format(n);
  }
  static DateTime? parse(dynamic v) => v == null ? null : DateTime.tryParse('$v')?.toLocal();
  static String date(dynamic v) => parse(v) == null ? '—' : _date.format(parse(v)!);
  static String dateShort(dynamic v) => parse(v) == null ? '—' : _dateShort.format(parse(v)!);
  static String dateTime(dynamic v) => parse(v) == null ? '—' : _dateTime.format(parse(v)!);
  static String ymd(DateTime d) => _ymd.format(d);

  /// Date-only values from the API are UTC midnight — format without timezone shift.
  static String dateOnly(dynamic v) {
    final d = DateTime.tryParse('$v');
    return d == null ? '—' : _date.format(DateTime(d.year, d.month, d.day));
  }

  /// Pieces of a date-only value for calendar-style tiles: "23", "NOV", "Mon".
  static String dayOfMonth(dynamic v) => _datePart(v, DateFormat('dd'));
  static String monthAbbr(dynamic v) => _datePart(v, DateFormat('MMM')).toUpperCase();
  static String weekdayAbbr(dynamic v) => _datePart(v, DateFormat('EEE'));
  static String _datePart(dynamic v, DateFormat f) {
    final d = DateTime.tryParse('$v');
    return d == null ? '—' : f.format(DateTime(d.year, d.month, d.day));
  }

  static String dateOnlyShort(dynamic v) {
    final d = DateTime.tryParse('$v');
    return d == null ? '—' : _dateShort.format(DateTime(d.year, d.month, d.day));
  }

  static String humanize(String? s) => s == null || s.isEmpty
      ? ''
      : s.toLowerCase().split('_').map((w) => w.isEmpty ? w : '${w[0].toUpperCase()}${w.substring(1)}').join(' ');

  static String relative(dynamic v) {
    final d = parse(v);
    if (d == null) return '—';
    final diff = DateTime.now().difference(d);
    if (diff.inMinutes < 1) return 'just now';
    if (diff.inHours < 1) return '${diff.inMinutes}m ago';
    if (diff.inDays < 1) return '${diff.inHours}h ago';
    if (diff.inDays < 7) return '${diff.inDays}d ago';
    return date(v);
  }
}

abstract class Validators {
  static final _mobile = RegExp(r'^[6-9]\d{9}$');
  static final _pincode = RegExp(r'^[1-9]\d{5}$');
  // Same shape the server accepts.
  static final _email = RegExp(r"^(?!\.)(?!.*\.\.)[A-Z0-9_'+.-]*[A-Z0-9_+-]@([A-Z0-9][A-Z0-9-]*\.)+[A-Z]{2,}$", caseSensitive: false);
  static final _username = RegExp(r'^[a-z][a-z0-9._]{2,29}$', caseSensitive: false);
  static final _letter = RegExp(r'\p{L}', unicode: true);
  static final _reference = RegExp(r'^[A-Za-z0-9][A-Za-z0-9/_-]{5,34}$');
  static final _otp = RegExp(r'^\d{6}$');
  static final _amount = RegExp(r'^\d+$');
  static final _password = RegExp(r'^(?=.*[A-Za-z])(?=.*\d).+$');

  static String? required(String? v) => (v == null || v.trim().isEmpty) ? Messages.required : null;

  static String? name(String? v) {
    final t = v?.trim() ?? '';
    if (t.length < Limits.nameMin) return 'Enter at least ${Limits.nameMin} characters';
    if (t.length > Limits.nameMax) return 'Maximum ${Limits.nameMax} characters';
    return _letter.hasMatch(t) ? null : Messages.nameLetters;
  }

  static String? mobile(String? v) => _mobile.hasMatch(v?.trim() ?? '') ? null : Messages.mobile;
  static String? optionalEmail(String? v) => (v == null || v.trim().isEmpty) ? null : (_email.hasMatch(v.trim()) && v.trim().length <= Limits.emailMax ? null : Messages.email);
  static String? pincode(String? v) => _pincode.hasMatch(v?.trim() ?? '') ? null : Messages.pincode;
  static String? password(String? v) => (v != null && v.length >= Limits.passwordMin && v.length <= Limits.passwordMax && _password.hasMatch(v)) ? null : Messages.password;
  /// Mobile, email or (staff) username.
  static String? identifier(String? v) {
    final t = v?.trim() ?? '';
    if (t.isEmpty) return Messages.required;
    return _mobile.hasMatch(t) || _username.hasMatch(t) || (_email.hasMatch(t) && t.length <= Limits.emailMax) ? null : Messages.identifier;
  }

  static String? reference(String? v) => _reference.hasMatch(v?.trim() ?? '') ? null : Messages.reference;
  static String? otp(String? v) => _otp.hasMatch(v?.trim() ?? '') ? null : Messages.otp;
  static String? optionalOtp(String? v) => (v == null || v.trim().isEmpty) ? null : otp(v);

  /// Whole rupees up to [max] rounded up.
  static String? Function(String?) amount({required double max}) => (v) {
        final t = v?.trim() ?? '';
        final n = double.tryParse(t);
        if (n == null || n <= 0) return Messages.amount;
        if (!_amount.hasMatch(t)) return Messages.amountDecimals;
        return n > Fmt.ceilRupee(max) ? 'Cannot exceed ${Fmt.money(max)}' : null;
      };

  static String? Function(String?) length(int min, int max, {String label = 'This field'}) => (v) {
        final t = v?.trim() ?? '';
        if (t.length < min) return min <= 1 ? Messages.required : '$label needs at least $min characters';
        if (t.length > max) return 'Maximum $max characters';
        return null;
      };
}
