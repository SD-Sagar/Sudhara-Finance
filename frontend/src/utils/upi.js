export const DEFAULT_PAYEE_NAME = 'Shudhara Women Development Organization';

export function isValidUpiId(upiId) {
  const trimmed = String(upiId || '').trim();
  return trimmed.length >= 4 && trimmed.includes('@');
}

/**
 * Returns the effective QR/UPI payment amount for an installment:
 * - If admin set customQrAmount (including 0 for open-amount QR), returns customQrAmount.
 * - Otherwise defaults to installment.amount + (installment.fine || 0).
 */
export function getEffectiveQrAmount(inst) {
  if (!inst) return 0;
  if (inst.customQrAmount !== null && inst.customQrAmount !== undefined) {
    return Number(inst.customQrAmount);
  }
  return Number(inst.amount || 0) + Number(inst.fine || 0);
}

/**
 * Builds standard NPCI UPI payment deep link (matching SD-Ledger)
 * Format: upi://pay?pa=<UPI_ID>&pn=<NAME>&cu=INR[&am=<AMOUNT>][&tn=<NOTE>]
 * Omitting `am` when amount is null or <= 0 creates an open-amount (free to edit from ₹0) QR.
 */
export function buildUpiPayUri({ upiId, payeeName, amount, noteTitle }) {
  const cleanUpi = String(upiId || '').trim();
  if (!cleanUpi) return '';

  const queryParts = [
    `pa=${encodeURIComponent(cleanUpi)}`,
    `pn=${encodeURIComponent(String(payeeName || '').trim() || DEFAULT_PAYEE_NAME)}`,
    'cu=INR',
  ];

  const numericAmount = amount != null ? Number(amount) : null;
  if (numericAmount !== null && !Number.isNaN(numericAmount) && numericAmount > 0) {
    queryParts.push(`am=${numericAmount.toFixed(2)}`);
  }

  if (noteTitle) {
    const cleanNote = String(noteTitle)
      .replace(/[^a-zA-Z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .substring(0, 30);
    if (cleanNote) {
      queryParts.push(`tn=${encodeURIComponent(cleanNote)}`);
    }
  }

  return `upi://pay?${queryParts.join('&')}`;
}

export function buildQrServerUrl(upiUri) {
  if (!upiUri) return '';
  return `https://api.qrserver.com/v1/create-qr-code/?size=350x350&data=${encodeURIComponent(upiUri)}`;
}
