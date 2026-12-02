/// Application-wide constants: env keys, routes, storage keys, limits, statuses.
library;

abstract class AppConstants {
  // Environment variable keys
  static const String envApiBaseUrl = 'API_BASE_URL';
  static const String envAssetBaseUrl = 'ASSET_BASE_URL';
  static const String envAppEnv = 'APP_ENV';
  static const String envAppName = 'APP_NAME';
  static const String envAppVersion = 'APP_VERSION';
  static const String envSupportPhone = 'SUPPORT_PHONE';
  static const String envSupportWhatsapp = 'SUPPORT_WHATSAPP';
  static const String envFileName = '.env';

  // Storage keys
  static const String storageRefreshToken = 'las_refresh_token';
  static const String storageOnboardingDone = 'las_onboarding_done';
  static const String hiveBoxCache = 'las_cache';
  static const String cacheTechJobsPrefix = 'tech_jobs_';
  static const String cacheFavoriteServices = 'favorite_services';
  static const String cacheTechDashboard = 'tech_dashboard';

  // Roles / user types
  static const String userTypeCustomer = 'CUSTOMER';
  static const String userTypeStaff = 'STAFF';

  // Assets
  static const String logoAsset = 'assets/images/logo.png';
  static const String logoMarkAsset = 'assets/images/logo-mark.png';
  /// Featured promo banner artwork (split AC with cool air, leaves and plant).
  static const String bannerFeaturedAsset = 'assets/images/banner_featured_ac.png';

  // Locale & currency
  static const String locale = 'en_IN';
  static const String currencySymbol = '₹';
  static const String countryCode = '+91';
}

abstract class AppRoutes {
  static const String splash = '/';
  static const String onboarding = '/onboarding';
  static const String login = '/login';
  static const String register = '/register';
  static const String forgotPassword = '/forgot-password';
  static const String otp = '/otp';

  // Customer
  static const String home = '/home';
  static const String services = '/services';
  static const String categoryServices = '/services/category/:id';
  static const String serviceDetail = '/services/:id';
  static const String bookService = '/book';
  static const String repairRequest = '/repair';
  static const String bookings = '/bookings';
  static const String bookingDetail = '/bookings/:id';
  static const String payment = '/payment';
  static const String bookingSuccess = '/booking-success';
  static const String amc = '/amc';
  static const String amcDetail = '/amc/:id';
  static const String profile = '/profile';
  static const String addresses = '/profile/addresses';
  static const String invoices = '/profile/invoices';
  static const String invoiceDetail = '/profile/invoices/:id';
  static const String payments = '/profile/payments';
  static const String reminders = '/profile/reminders';
  static const String support = '/profile/support';
  static const String notifications = '/notifications';

  // Technician
  static const String techDashboard = '/tech';
  static const String techJobs = '/tech/jobs';
  static const String techJobDetail = '/tech/jobs/:id';
  static const String techHistory = '/tech/history';
  static const String techProfile = '/tech/profile';
  static const String techNotifications = '/tech/notifications';

  static String categoryPath(int id) => '/services/category/$id';
  static String servicePath(int id) => '/services/$id';
  static String bookingPath(int id) => '/bookings/$id';
  static String amcPath(int id) => '/amc/$id';
  static String invoicePath(int id) => '/profile/invoices/$id';
  static String techJobPath(int id) => '/tech/jobs/$id';
}

abstract class Limits {
  static const int nameMin = 2;
  static const int nameMax = 100;
  static const int emailMax = 254;
  static const int addressMin = 5;
  static const int addressMax = 500;
  static const int descriptionMax = 2000;
  static const int notesMax = 1000;
  static const int reasonMin = 3;
  static const int findingMax = 900;
  static const int extraWorkNoteMax = 500;
  static const int extraWorkServicesMax = 10;
  static const int quantityMax = 50;
  static const int mobileLength = 10;
  static const int pincodeLength = 6;
  static const int landmarkMax = 200;
  static const int referenceMax = 35;
  static const int passwordMax = 128;

  static const int passwordMin = 8;

  /// Longest that clean-up on the server may hold up a log out.
  static const Duration logoutHookTimeout = Duration(seconds: 4);
  static const int otpLength = 6;
  static const int maxPhotos = 6;
  static const int imageQuality = 70;
  static const double imageMaxWidth = 1600;
  /// Profile pictures are small: square-ish, resized on the phone before upload.
  static const double avatarMaxWidth = 640;
  static const int avatarQuality = 80;
  static const int pageSize = 20;
}

/// Booking statuses (mirrors backend enum).
abstract class BookingStatus {
  static const String pendingPayment = 'PENDING_PAYMENT';
  static const String paymentVerification = 'PAYMENT_VERIFICATION';
  static const String confirmed = 'CONFIRMED';
  static const String assigned = 'ASSIGNED';
  static const String accepted = 'ACCEPTED';
  static const String onTheWay = 'ON_THE_WAY';
  static const String arrived = 'ARRIVED';
  static const String inProgress = 'IN_PROGRESS';
  static const String completed = 'COMPLETED';
  static const String cancelled = 'CANCELLED';
  static const String rejected = 'REJECTED';
  static const String rescheduled = 'RESCHEDULED';

  /// Customer-facing tracking steps.
  static const List<String> trackingSteps = [confirmed, assigned, onTheWay, arrived, inProgress, completed];
  static const List<String> active = [assigned, accepted, onTheWay, arrived, inProgress];
  static const List<String> upcoming = [pendingPayment, paymentVerification, confirmed, assigned, accepted, onTheWay, arrived, inProgress, rescheduled];
  static const List<String> closed = [completed, cancelled, rejected];
  /// Until the work starts the customer can still complete an online payment chosen while booking.
  static const List<String> beforeWork = [pendingPayment, paymentVerification, confirmed, rescheduled, assigned, accepted, onTheWay, arrived];
  static const List<String> customerCancellable = [pendingPayment, paymentVerification, confirmed, assigned, accepted, rescheduled];
}

/// Fallback home-screen content; the live values come from Admin → Settings → Customer App Home.
abstract class HomeDefaults {
  static const String bannerButtonText = 'Book Now';

  /// Short reassurance points shown under the home banner (from the app's onboarding promises).
  static const List<String> trustPoints = ['Trained technicians', 'Clear pricing', 'GST invoices'];
}

/// Notification events and targets used to open the right page (mirrors backend constants).
abstract class NotificationKeys {
  static const String targetBooking = 'BOOKING';
  static const String targetInvoice = 'INVOICE';
  static const String targetPayment = 'PAYMENT';
  static const String targetAmc = 'AMC';

  static const Set<String> paymentEvents = {'PAYMENT_RECEIVED', 'PAYMENT_REJECTED', 'PAYMENT_PENDING'};
  static const Set<String> invoiceEvents = {'INVOICE_GENERATED'};
  static const Set<String> amcEvents = {'AMC_EXPIRING'};
  static const Set<String> reminderEvents = {'SERVICE_DUE'};

  // Push payload keys
  static const String event = 'event';
  static const String targetType = 'targetType';
  static const String targetId = 'targetId';
}

/// Customer payment states (mirrors backend enums) and the wording shown for them.
abstract class PaymentState {
  static const String unpaid = 'UNPAID';
  static const String pendingVerification = 'PENDING_VERIFICATION';
  static const String partiallyPaid = 'PARTIALLY_PAID';
  static const String paid = 'PAID';
  static const String verified = 'VERIFIED';
  static const String invoiceDraft = 'DRAFT';
  static const String invoiceCancelled = 'CANCELLED';

  /// Invoice list only: the invoice is approved, its payment is still due or being verified.
  static const String invoiceApproved = 'APPROVED';

  static const Map<String, String> labels = {
    unpaid: 'Payment Due',
    pendingVerification: 'Pending',
    partiallyPaid: 'Partly Paid',
    paid: 'Payment Done',
    verified: 'Payment Done',
    invoiceApproved: 'Approved',
  };

  static const String doneNote = 'Payment received and verified. Thank you!';
  static const String pendingNote = 'Our team is verifying your payment.';

  /// How often an open screen re-checks a payment that is not settled yet.
  static const Duration refreshInterval = Duration(seconds: 20);

  /// State of a bill from its totals; a settled bill wins over any payment still in the queue.
  static String of({required double total, required double balance, required double pending}) {
    if (balance <= 0) return paid;
    if (pending > 0) return pendingVerification;
    return balance < total ? partiallyPaid : unpaid;
  }
}

/// Payment methods (mirrors backend enum) and their customer wording.
abstract class PaymentMethods {
  static const String razorpay = 'RAZORPAY';
  static const String upi = 'UPI_MANUAL';
  static const String cash = 'CASH';
  static const String bankTransfer = 'BANK_TRANSFER';

  static const Map<String, String> labels = {razorpay: 'Online', upi: 'UPI', cash: 'Cash', bankTransfer: 'Bank transfer'};

  /// Methods the customer pays with straight after booking.
  static const List<String> payNow = [upi, razorpay];

  static const String bookCash = 'Pay after service (cash/UPI to technician)';
  static const String bookUpi = 'Pay now via UPI';
  static const String bookOnline = 'Pay online now (card / UPI / net banking)';
  static const String confirmBooking = 'Confirm booking';
  static const String bookAndPay = 'Book & pay';
  static const String gstLater = 'GST is added on the final invoice where applicable.';
  static const String gstNow = 'GST, where applicable, is included in the amount you pay now.';

  static const String upiTitle = 'UPI';
  static const String upiHint = 'GPay, PhonePe, Paytm or any UPI app';
  static const String onlineTitle = 'Online payment';
  static const String onlineHint = 'Card, net banking or wallet, confirmed instantly';
  static String payTechnician(String amount) => 'Pay $amount to the technician';
  static String payOffice(String amount) => '$amount to be paid at our office';
  static const String payTechnicianHint = 'By cash or UPI after the service. The technician records it and our office verifies it.';
  static const String payOfficeHint = 'Please contact our office to pay this invoice.';
  static const String photoAttached = 'Photo attached';
  static const String noneAvailable = 'Online payment is not available right now. Please contact support.';
  static const String upiNotSet = 'Our UPI ID is not available yet. Please choose another method or contact support.';
  static const String noUpiApp = 'No UPI app found. Scan the QR or copy the UPI ID.';
}

/// Wording on the My bookings tab.
abstract class BookingTabTexts {
  static const String title = 'My bookings';
  static const String subtitle = 'Track and manage your service visits';
  static const String today = 'Today';
  static const String upcoming = 'Upcoming';
  static const String completed = 'Completed';
  static const String todayEmpty = 'No bookings for today';
  static const String todayEmptyHint = 'Visits scheduled for today appear here.';
  static const String upcomingEmpty = 'No upcoming bookings';
  static const String upcomingEmptyHint = 'Book a service and track it here.';
  static const String completedEmpty = 'No completed bookings';
  static const String completedEmptyHint = 'Completed and cancelled bookings appear here.';
  static const String bookService = 'Book a service';
}

/// Wording on the technician's My jobs and Job history screens.
abstract class JobTabTexts {
  static const String title = 'My jobs';
  static const String subtitle = 'Your assigned service visits';
  static const String today = 'Today';
  static const String upcoming = 'Upcoming';
  static const String completed = 'Completed';
  static const String todayEmpty = 'No jobs for today';
  static const String upcomingEmpty = 'No upcoming jobs';
  static const String completedEmpty = 'No completed jobs yet';
  static const String historyTitle = 'Job history';
  static const String historySubtitle = 'Completed and closed jobs';
}

/// Wording on the technician's dashboard and job cards.
abstract class TechDashboardTexts {
  static const String greeting = 'Hi';
  static const String notifications = 'Notifications';
  static const String todayProgress = 'Today’s progress';
  static const String noJobsToday = 'No jobs scheduled for today';
  static String progress(int done, int total) => '$done of $total done';
  static String jobCount(int n) => n == 1 ? '1 job' : '$n jobs';
  static const String emptyHint = 'New assignments appear here instantly.';
  static const String call = 'Call customer';
  static const String navigate = 'Navigate';
  static const String jobDone = 'Job completed';
  static const String noAction = 'No action needed';
}

/// What the technician is told about the customer's payment.
abstract class JobPaymentTexts {
  static const String paid = 'Customer has paid';
  static String paidHint(String amount) => '$amount received and verified. Nothing to collect.';
  static const String verifying = 'Payment made, verification pending';
  static String verifyingHint(String amount) => '$amount is being verified by the office. Do not collect again.';
  static const String partlyPaid = 'Partly paid';
  static String partlyPaidHint(String received, String due) => '$received paid or being verified. Collect the remaining $due.';
  static const String due = 'Payment not received';
  static String dueHint(String amount) => 'Collect $amount from the customer.';
  static const String byCustomer = 'Paid by customer in app';
  static const String unavailable = 'Payment status could not be loaded.';
}

/// Payment photo the technician can attach to a UPI collection.
abstract class PaymentPhotoTexts {
  static const String hint = 'Payment photo (optional)';
  static const String camera = 'Take photo';
  static const String gallery = 'Upload';
  static const String remove = 'Remove payment photo';
}

/// Form messages on the technician's job page.
abstract class JobFormTexts {
  static const String pickWork = 'Select the work that was performed.';
  static const String tooManyServices = 'Add at most ${Limits.extraWorkServicesMax} services at a time.';
}

/// Wording for job photos.
abstract class JobPhotoTexts {
  static String addTitle(String kind) => 'Add $kind photo';
  static const String camera = 'Take photo';
  static const String cameraHint = 'Open the camera';
  static const String gallery = 'Upload from gallery';
  static const String galleryHint = 'Choose one or more photos';
  static const String remove = 'Remove photo';
  static const String removeTitle = 'Remove this photo?';
  static const String removeMessage = 'It will be deleted from this job.';
  static const String removed = 'Photo removed';
}

/// Job lists the API offers (mirrors the backend).
abstract class JobScopes {
  static const String today = 'today';
  static const String active = 'active';
  static const String history = 'history';
}

/// Wording on the sign-in screen.
abstract class LoginTexts {
  static const String title = 'Welcome back';
  static const String subtitle = 'Sign in to book services or manage your jobs.';
  static const String identifierLabel = 'Mobile number or email';
  static const String passwordLabel = 'Password';
  static const String passwordRequired = 'Enter your password';
  static const String showPassword = 'Show password';
  static const String hidePassword = 'Hide password';
  static const String forgotPassword = 'Forgot password?';
  static const String signIn = 'Sign in';
  static const String newHere = 'New to Local Air Solutions?';
  static const String createAccount = 'Create account';
  static const String developedBy = 'Developed by - ';
  static const String developerName = 'DeveloperBox AI Factory';
  static const String otpTitle = 'Verify it’s you';
  static const String otpSubtitle = 'Enter the 6-digit code we sent you.';
  static const String otpHint = '••••••';
  static const String verify = 'Verify & continue';
  static const String backToSignIn = 'Back to sign in';
}

abstract class Messages {
  static const String networkError = 'Can’t reach the server. Check your internet connection.';
  static const String genericError = 'Something went wrong. Please try again.';
  static const String appAccountNotSupported = 'This app is for customers and technicians. Please sign in to the admin panel instead.';
  static const String paymentCancelled = 'Payment cancelled — you can try again any time.';
  static const String paymentFailed = 'Payment failed. Please try again.';
  static const String paymentExternalWallet = 'Finish the payment in your wallet app — it will be confirmed automatically.';
  static const String paymentSuccess = 'Payment successful — thank you!';
  static const String sessionExpired = 'Your session expired. Please sign in again.';
  static const String required = 'This field is required';
  static const String mobile = 'Enter a valid 10-digit mobile number';
  static const String email = 'Enter a valid email';
  static const String identifier = 'Enter a valid mobile number, email or username';
  static const String nameLetters = 'Enter a name, not only numbers or symbols';
  static const String reference = 'Reference is 6-35 letters or numbers, without spaces';
  static const String otp = 'Enter the 6-digit code';
  static const String amount = 'Enter a valid amount';
  static const String amountDecimals = 'Enter whole rupees, without paise';
  static const String pincode = 'Enter a valid 6-digit PIN code';
  static const String password = 'Min 8 characters with a letter and a number';
  static const String offlineData = 'Showing saved data — you’re offline';
  static const String loadingList = 'Loading…';
  static const String listLoadFailed = 'Couldn’t load the list.';
  static const String tryAgain = 'Try again';
  static const String noCitiesForState = 'We don’t serve this state yet';
  static const String locationServiceOff = 'Turn on location (GPS) to use your current location.';
  static const String locationDenied = 'Location permission is needed to fill your address.';
  static const String locationDeniedForever = 'Location permission is blocked. Allow it in app settings.';
  static const String locationFailed = 'Couldn’t get your location. Please try again or type the address.';
  static const String locationFilled = 'Address filled from your location — please check the house / flat number.';
  static const String locationOutsideArea = 'We couldn’t match your state / city — please select it.';
}

/// Current-location lookup for the address form.
abstract class LocationConfig {
  static const Duration fixTimeout = Duration(seconds: 20);

  /// Stop refining the GPS fix once it is at least this accurate (metres).
  static const double targetAccuracyMeters = 20;

  /// Plus codes (e.g. "7MJ8+XQ") returned by the geocoder are not useful as a street line.
  static final RegExp plusCodePattern = RegExp(r'^[23456789CFGHJMPQRVWX]{2,8}\+[23456789CFGHJMPQRVWX]*$', caseSensitive: false);
  static const String geocodeLanguage = 'en';
  static const String geocodeCountry = 'IN';
  static const String useCurrentLabel = 'Use my current location';
  static const String detectingLabel = 'Detecting location…';
  static const String settingsAction = 'Settings';
}

/// Bundled service photos (Pexels License, see assets/IMAGE_CREDITS.md). A photo uploaded
/// for a service in the admin panel always takes priority over these defaults.
abstract class ServiceImages {
  static const String splitAc = 'assets/images/service_split_ac.jpg';
  static const String windowAc = 'assets/images/service_window_ac.jpg';
  static const String outdoorUnit = 'assets/images/service_outdoor_unit.jpg';
  static const String acRepair = 'assets/images/service_ac_repair.jpg';
  static const String washerGeyser = 'assets/images/service_washer_geyser.jpg';
  static const String fridge = 'assets/images/service_fridge.jpg';
  static const String electrical = 'assets/images/service_electrical.jpg';
  static const String commercial = 'assets/images/service_commercial.jpg';
}
