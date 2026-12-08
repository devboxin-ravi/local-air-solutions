import { describe, expect, it } from 'vitest';
import { coordinatesError, formatCoordinates, formatMoney, formatMoneyExact, humanize, initials, mapsDirectionsUrl, mapsPointUrl, parseCoordinates, priceLabel, serialNumber } from './utils';
import { customerSchema, masterSchemas, paymentSchema, serviceSchema } from './validation';
import { NAVIGATION, SETTINGS_MENU } from '@/constants/navigation';

describe('formatting helpers', () => {
  it('formats INR money', () => {
    expect(formatMoney(1177.64)).toBe('₹1,178');
    expect(formatMoney('100000')).toBe('₹1,00,000');
    expect(formatMoney(883.0000001)).toBe('₹883');
    expect(formatMoney(-0.2)).toBe('₹-1');
    expect(formatMoneyExact(134.64)).toBe('₹134.64');
    expect(formatMoneyExact(748)).toBe('₹748');
  });
  it('humanizes enums and builds initials', () => {
    expect(humanize('PAYMENT_VERIFICATION')).toBe('Payment Verification');
    expect(initials('Rahul Kumar Verma')).toBe('RK');
  });
  it('labels prices by pricing type', () => {
    expect(priceLabel({ pricingType: 'STARTING', basePrice: 499 })).toBe('From ₹499');
    expect(priceLabel({ pricingType: 'QUOTATION', basePrice: 0 })).toBe('On quotation');
  });
  it('never invents coordinates for maps', () => {
    expect(mapsDirectionsUrl(22.7, 75.8)).toContain('destination=22.7,75.8');
    expect(mapsDirectionsUrl(null, null, 'MG Road Indore')).toContain('search/?api=1&query=MG%20Road%20Indore');
  });
});

describe('coordinates field', () => {
  it('reads a pair as copied from Google Maps', () => {
    expect(parseCoordinates('21.2514, 81.6296')).toEqual({ latitude: 21.2514, longitude: 81.6296 });
    expect(parseCoordinates(' 22.7533,75.8937 ')).toEqual({ latitude: 22.7533, longitude: 75.8937 });
  });
  it.each(['', '21.2514', '21.2514 81.6296', '91, 81', '21, 181', 'a, b', '21.2, 81.6, 3', '1.262552, 81.648768', '81.6296, 21.2514'])('rejects %j', (text) => {
    expect(parseCoordinates(text)).toBeNull();
  });
  it('explains a point outside India, such as a dropped first digit', () => {
    expect(coordinatesError('1.262552, 81.648768')).toContain('outside India');
    expect(coordinatesError('81.6296, 21.2514')).toContain('outside India');
    expect(coordinatesError('21.262552')).toContain('Enter latitude, longitude');
    expect(coordinatesError('21.262552, 81.648768')).toBeNull();
    expect(coordinatesError('')).toBeNull();
  });
  it('opens the exact point', () => {
    expect(mapsPointUrl(21.2514, 81.6296)).toBe('https://www.google.com/maps/search/?api=1&query=21.2514%2C81.6296');
  });
  it('shows saved values and leaves empty ones blank', () => {
    expect(formatCoordinates('21.2514000', '81.6296')).toBe('21.2514, 81.6296');
    expect(formatCoordinates(null, null)).toBe('');
    expect(formatCoordinates('21.2514', null)).toBe('21.2514, ');
  });
  it('saves as separate latitude and longitude', () => {
    const base = { branchId: '1', name: 'Civil Lines', pincodes: '', radiusKm: '', isActive: true };
    const schema = masterSchemas['service-areas'];
    expect(schema.parse({ ...base, coordinates: '21.2514, 81.6296' })).toMatchObject({ latitude: 21.2514, longitude: 81.6296 });
    const cleared = schema.parse({ ...base, coordinates: '' });
    expect(cleared).toMatchObject({ latitude: null, longitude: null });
    expect(cleared).not.toHaveProperty('coordinates');
    expect(schema.safeParse({ ...base, coordinates: '21.2514' }).success).toBe(false);
  });
});

describe('form validation', () => {
  it('validates customer mobile and allows unicode names', () => {
    const base = { fullName: 'Ñandú José', mobile: '9876543210', customerType: 'INDIVIDUAL', status: 'ACTIVE' };
    expect(customerSchema.safeParse(base).success).toBe(true);
    expect(customerSchema.safeParse({ ...base, mobile: '12345' }).success).toBe(false);
  });
  it('requires a price for fixed services but not for quotations', () => {
    const s = { categoryId: 1, code: 'AC-1', name: 'AC Service', durationMinutes: 60, pricingType: 'FIXED', basePrice: 0, gstApplicable: true, gstRate: 18, reminderEligible: false, isPopular: false, isActive: true, skillIds: [], branchIds: [] };
    expect(serviceSchema.safeParse(s).success).toBe(false);
    expect(serviceSchema.safeParse({ ...s, pricingType: 'QUOTATION' }).success).toBe(true);
  });
  it('requires a reference for non-cash payments', () => {
    expect(paymentSchema.safeParse({ method: 'UPI_MANUAL', amount: 100, referenceNumber: '', receivedBy: 'Ravi' }).success).toBe(false);
    expect(paymentSchema.safeParse({ method: 'CASH', amount: 100, referenceNumber: '', receivedBy: 'Ravi' }).success).toBe(true);
    expect(paymentSchema.safeParse({ method: 'CASH', amount: 100, referenceNumber: '', receivedBy: '' }).success).toBe(false);
  });
});

describe('top navigation', () => {
  it('has the 9 top-bar modules in order with no sidebar', () => {
    expect(NAVIGATION.map((m) => m.label)).toEqual(['Dashboard', 'Bookings', 'Assignments', 'Customers', 'AMC', 'Accounts', 'Purchase', 'Reports', 'Master Data']);
  });
  it('keeps Settings out of the top bar, in the profile menu', () => {
    expect(SETTINGS_MENU.permission).toBeTruthy();
    expect(SETTINGS_MENU.children.length).toBeGreaterThan(0);
  });
  it('every module is permission-gated (itself or every item) and has submenu items', () => {
    NAVIGATION.forEach((m) => {
      expect(!!m.permission || m.children.every((c) => !!c.permission)).toBe(true);
      expect(m.children.length).toBeGreaterThan(0);
    });
  });
});

describe('table serial numbers', () => {
  it('starts at 1 for unpaginated tables', () => {
    expect(serialNumber(0)).toBe(1);
    expect(serialNumber(4)).toBe(5);
  });

  it('continues across pages', () => {
    expect(serialNumber(0, 2, 10)).toBe(11);
    expect(serialNumber(9, 3, 20)).toBe(50);
  });
});
