/**
 * Auto-generated UPI QR from a UPI ID (no hosted image URL). UI only.
 */

import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { cn } from '@/lib/utils';

const upiPaymentUri = (upiId: string, payeeName?: string | null) => {
  const params = new URLSearchParams({ pa: upiId.trim(), cu: 'INR' });
  const name = payeeName?.trim();
  if (name) params.set('pn', name);
  return `upi://pay?${params.toString()}`;
};

export const UpiQrCode = ({
  upiId,
  payeeName,
  size = 128,
  className,
}: {
  upiId: string;
  payeeName?: string | null;
  size?: number;
  className?: string;
}) => {
  const [src, setSrc] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (!upiId.trim()) {
      setSrc(null);
      return;
    }
    QRCode.toDataURL(upiPaymentUri(upiId, payeeName), {
      width: size,
      margin: 1,
      errorCorrectionLevel: 'M',
    })
      .then((url) => {
        if (!cancelled) setSrc(url);
      })
      .catch(() => {
        if (!cancelled) setSrc(null);
      });
    return () => {
      cancelled = true;
    };
  }, [upiId, payeeName, size]);

  if (!src) return null;
  return <img src={src} alt={`UPI QR for ${upiId}`} width={size} height={size} className={cn('rounded-md bg-white p-1', className)} />;
};
