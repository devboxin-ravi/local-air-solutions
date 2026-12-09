/**
 * UPI payment URI + QR PNG for bills (quotations / invoices).
 */

import QRCode from 'qrcode';

/** Standard UPI deep link used by payment apps to prefill the payee. */
export const upiPaymentUri = (upiId: string, payeeName?: string): string => {
  const params = new URLSearchParams({ pa: upiId.trim(), cu: 'INR' });
  const name = payeeName?.trim();
  if (name) params.set('pn', name);
  return `upi://pay?${params.toString()}`;
};

/** PNG buffer of a UPI QR code for embedding in PDFs. */
export const upiQrPng = async (upiId: string, payeeName?: string, size = 160): Promise<Buffer> =>
  QRCode.toBuffer(upiPaymentUri(upiId, payeeName), {
    type: 'png',
    width: size,
    margin: 1,
    errorCorrectionLevel: 'M',
  });
