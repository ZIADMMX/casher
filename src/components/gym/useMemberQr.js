import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import * as subscriptionsApi from '../../api/subscriptions.js';

/**
 * The member's QR image. It carries the member's own secret card code ("GM-<id>-<secret>"), so every card is different.
 * If that code cannot be loaded there is no image: a plain "GM-<id>" QR would be the same for anyone who guesses the id.
 */
export default function useMemberQr(customerId, size = 240) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    let alive = true;
    setUrl('');
    if (!customerId) return undefined;
    Promise.resolve()
      .then(() => subscriptionsApi.getGymMemberCode(customerId))
      .then((r) => QRCode.toDataURL(r.qr, { margin: 4, width: size, errorCorrectionLevel: 'Q' }))
      .then((u) => alive && setUrl(u))
      .catch(() => alive && setUrl(''));
    return () => { alive = false; };
  }, [customerId, size]);
  return url;
}
