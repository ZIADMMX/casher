import QRCode from 'qrcode';
import * as subscriptionsApi from '../api/subscriptions.js';
import { whatsappUrl } from './whatsapp.js';

// Sized for the phone camera and for printing: 1080x1350 px, QR 860 px, pure black on white, 4-module quiet zone.
const W = 1080;
const H = 1350;
const QR_SIZE = 860;

export const memberCardMessage = (name) => `أهلاً ${name}، ده كارت دخولك للجيم. وريه للسكانر عند الاستقبال وهتدخل على طول.`;

export const memberCardWhatsappUrl = (member) => whatsappUrl(member.phone, memberCardMessage(member.name));

/** The member's entry card as an HD PNG blob: big QR, the name and the GM code. Throws if the code cannot be loaded. */
export async function buildMemberCardBlob(member) {
  const { qr } = await subscriptionsApi.getGymMemberCode(member.id);
  const qrCanvas = document.createElement('canvas');
  await QRCode.toCanvas(qrCanvas, qr, { width: QR_SIZE, margin: 4, errorCorrectionLevel: 'Q', color: { dark: '#000000', light: '#ffffff' } });

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, W, H);
  ctx.drawImage(qrCanvas, (W - QR_SIZE) / 2, 70, QR_SIZE, QR_SIZE);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#111111';
  ctx.direction = 'rtl';
  ctx.font = 'bold 72px Cairo, Tahoma, sans-serif';
  ctx.fillText(String(member.name || '').slice(0, 28), W / 2, 1090, W - 120);
  ctx.direction = 'ltr';
  ctx.font = 'bold 64px Consolas, monospace';
  ctx.fillText(member.code || `GM-${member.id}`, W / 2, 1190);
  ctx.font = '40px Tahoma, sans-serif';
  ctx.fillStyle = '#555555';
  ctx.direction = 'rtl';
  ctx.fillText('وريه للسكانر عند الاستقبال', W / 2, 1270);

  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('تعذر عمل الكارت'))), 'image/png'));
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * WhatsApp cannot attach a file from a link, so the card is copied to the clipboard and the chat opens with the
 * message typed in: the cashier presses Ctrl+V, then send. If the clipboard refuses images the card is downloaded instead.
 */
export async function sendMemberCardWhatsapp(member) {
  const blob = await buildMemberCardBlob(member);
  let copied = false;
  try {
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
    copied = true;
  } catch {
    downloadBlob(blob, `${member.code}.png`);
  }
  window.open(memberCardWhatsappUrl(member), '_blank');
  return copied;
}
