import { useState, useEffect } from 'react';
import QRCode from 'qrcode';
import {
  X,
  Settings,
  CheckCircle2,
  AlertCircle,
  QrCode,
  Sparkles,
  Copy,
  Check,
  ShieldCheck,
  User,
  Maximize2,
  ArrowLeft,
} from 'lucide-react';
import api from '../utils/axiosConfig';
import { buildUpiPayUri, DEFAULT_PAYEE_NAME, isValidUpiId } from '../utils/upi';

const UpiSettingsModal = ({ isOpen, initialSettings, onClose, onSaveSuccess }) => {
  const [payeeName, setPayeeName] = useState(
    initialSettings?.payeeName || DEFAULT_PAYEE_NAME
  );
  const [upiId, setUpiId] = useState(initialSettings?.upiId || '');
  const [customAmount, setCustomAmount] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState(null);
  const [showFullQr, setShowFullQr] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [hasCopied, setHasCopied] = useState(false);

  const validUpi = isValidUpiId(upiId);
  const parsedAmount = customAmount.trim() ? parseFloat(customAmount) : null;
  const validCustomAmount =
    parsedAmount !== null && !Number.isNaN(parsedAmount) && parsedAmount > 0 ? parsedAmount : null;

  useEffect(() => {
    if (!isOpen || !validUpi) {
      return;
    }

    const uri = buildUpiPayUri({
      upiId: upiId.trim(),
      payeeName: payeeName.trim(),
      amount: validCustomAmount,
    });

    let isMounted = true;
    QRCode.toDataURL(uri, {
      width: 320,
      margin: 1.5,
      color: {
        dark: '#0f172a',
        light: '#ffffff',
      },
    })
      .then((url) => {
        if (isMounted) setQrDataUrl(url);
      })
      .catch(() => {
        if (isMounted) setQrDataUrl(null);
      });

    return () => {
      isMounted = false;
    };
  }, [isOpen, validUpi, upiId, payeeName, validCustomAmount]);

  if (!isOpen) return null;

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setSaveError('');
    setSaveSuccess(false);

    const cleanPayee = payeeName.trim() || DEFAULT_PAYEE_NAME;
    const cleanUpi = upiId.trim();

    try {
      const { data } = await api.put('/api/settings/upi', {
        payeeName: cleanPayee,
        upiId: cleanUpi,
      });
      if (onSaveSuccess) {
        onSaveSuccess({ upiId: data.upiId, payeeName: data.payeeName });
      }
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 2500);
    } catch (err) {
      setSaveError(err.response?.data?.message || 'Failed to save UPI settings');
    } finally {
      setSaving(false);
    }
  };

  const copyUpiUri = () => {
    const uri = buildUpiPayUri({
      upiId: upiId.trim(),
      payeeName: payeeName.trim(),
      amount: validCustomAmount,
    });
    if (!uri) return;
    navigator.clipboard.writeText(uri);
    setHasCopied(true);
    setTimeout(() => setHasCopied(false), 2000);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-3xl border border-[#e1b73e] bg-white p-6 shadow-2xl text-[#673c1c]"
        onClick={(e) => e.stopPropagation()}
      >
        {showFullQr && validUpi && qrDataUrl ? (
          <div className="space-y-4">
            {/* Full View Header with Back Button */}
            <div className="flex items-center justify-between pb-3 border-b border-[#f5eecc]">
              <button
                type="button"
                onClick={() => setShowFullQr(false)}
                className="flex items-center gap-1.5 rounded-xl border border-[#d79e27] bg-[#fbf8eb] px-3 py-1.5 text-xs font-semibold text-[#7b481c] hover:bg-[#f5eecc] transition cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back</span>
              </button>

              <div className="flex items-center gap-1.5 text-xs font-bold text-[#673c1c]">
                <QrCode className="w-4 h-4 text-emerald-600" />
                <span>UPI Payment QR (Full View)</span>
              </div>

              <button
                type="button"
                onClick={onClose}
                className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-700 transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* High-Visibility Big QR Card */}
            <div className="flex flex-col items-center justify-center p-5 sm:p-6 bg-gradient-to-b from-white via-[#fbf8eb] to-emerald-50/40 rounded-2xl border border-[#e8d5a7] shadow-md text-center">
              <div className="p-3 bg-white rounded-2xl shadow-xl border border-gray-200">
                <img
                  src={qrDataUrl}
                  alt="Full UPI QR Code"
                  className="w-56 h-56 sm:w-64 sm:h-64 object-contain"
                />
              </div>

              <div className="mt-4 space-y-1">
                <h3 className="text-base sm:text-lg font-bold text-[#673c1c]">
                  {payeeName || DEFAULT_PAYEE_NAME}
                </h3>
                <p className="text-xs sm:text-sm font-mono text-emerald-700 font-bold">
                  {upiId}
                </p>
                <span className="inline-block mt-2 rounded-full bg-emerald-100 text-emerald-800 px-3 py-0.5 text-[10px] sm:text-xs font-semibold border border-emerald-300">
                  {validCustomAmount
                    ? `Fixed Amount: ₹${validCustomAmount.toFixed(2)}`
                    : 'Free to Edit (Starts at ₹0 / Open Amount)'}
                </span>
              </div>

              {/* Optional Custom Amount Input for on-the-fly QR testing */}
              <div className="w-full max-w-xs mt-3.5 pt-3 border-t border-[#e8d5a7] text-left">
                <label className="text-[11px] font-semibold text-[#965a1a] block mb-1">
                  Custom Amount Preview (Optional)
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-gray-400">₹</span>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={customAmount}
                    onChange={(e) => setCustomAmount(e.target.value)}
                    placeholder="0 (Free to enter any amount)"
                    className="w-full rounded-xl border border-[#d79e27] bg-white pl-7 pr-8 py-1.5 text-xs font-mono text-[#673c1c] placeholder:text-gray-400 focus:border-emerald-600 focus:outline-none"
                  />
                  {customAmount && (
                    <button
                      type="button"
                      onClick={() => setCustomAmount('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-700 text-xs font-bold px-1"
                      title="Reset to free amount"
                    >
                      ✕
                    </button>
                  )}
                </div>
                <p className="text-[10px] text-gray-500 mt-1">
                  {validCustomAmount
                    ? 'Preview QR is currently locked to this amount'
                    : 'Left at 0: Payer can enter any amount when scanning'}
                </p>
              </div>

              <div className="mt-5 flex items-center justify-center gap-2 flex-wrap w-full">
                <button
                  type="button"
                  onClick={copyUpiUri}
                  className="flex items-center justify-center gap-1.5 rounded-xl bg-white hover:bg-gray-100 border border-gray-200 px-4 py-2 text-xs font-semibold text-[#673c1c] transition shadow-xs cursor-pointer"
                >
                  {hasCopied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Copied UPI Link</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy UPI Link</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => setShowFullQr(false)}
                  className="flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 px-5 py-2 text-xs font-semibold text-white shadow-md transition cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back to Settings</span>
                </button>
              </div>
            </div>
          </div>
        ) : (
          <>
            {/* Header */}
            <div className="flex items-center justify-between pb-4 border-b border-[#f5eecc]">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700 ring-1 ring-emerald-300">
                  <Settings className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-[#673c1c]">
                    Organization UPI &amp; QR Settings
                  </h2>
                  <p className="text-xs text-[#965a1a]">
                    Configure Admin UPI ID for installment payment QRs &amp; WhatsApp reminders
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-700 transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Form */}
            <form onSubmit={handleSave} className="space-y-4 pt-4">
              {saveSuccess && (
                <div className="flex items-center gap-2 p-3 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-300 rounded-xl">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>UPI settings saved! Both Admin reminders and Customer Pay QRs will use this UPI ID.</span>
                </div>
              )}

              {saveError && (
                <div className="flex items-center gap-2 p-3 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-xl">
                  <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
                  <span>{saveError}</span>
                </div>
              )}

              {/* Payee Name */}
              <div>
                <label className="text-xs font-semibold text-[#7b481c] mb-1.5 flex items-center gap-1.5">
                  <User className="w-3.5 h-3.5 text-[#bc7b1f]" />
                  <span>Organization / Payee Display Name</span>
                </label>
                <input
                  type="text"
                  value={payeeName}
                  onChange={(e) => setPayeeName(e.target.value)}
                  placeholder="e.g. Shudhara Women Development Organization"
                  className="w-full rounded-xl border border-[#d79e27] bg-[#fbf8eb]/60 px-3.5 py-2.5 text-sm text-[#673c1c] placeholder:text-gray-400 focus:border-emerald-600 focus:outline-none"
                  required
                />
                <p className="text-[11px] text-gray-500 mt-1">
                  Appears in UPI payment requests and pre-payment WhatsApp messages.
                </p>
              </div>

              {/* Primary UPI ID */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-semibold text-[#7b481c] flex items-center gap-1.5">
                    <QrCode className="w-3.5 h-3.5 text-emerald-700" />
                    <span>Primary UPI ID (VPA)</span>
                  </label>
                  {validUpi ? (
                    <span className="text-[11px] font-semibold text-emerald-700 flex items-center gap-1">
                      <CheckCircle2 className="w-3 h-3" />
                      Valid Format
                    </span>
                  ) : (
                    <span className="text-[11px] text-gray-400 font-mono">e.g. swdo@okaxis</span>
                  )}
                </div>
                <input
                  type="text"
                  value={upiId}
                  onChange={(e) => setUpiId(e.target.value)}
                  placeholder="e.g. swdo@okaxis, 9876543210@paytm, org@ybl"
                  className="w-full rounded-xl border border-[#d79e27] bg-[#fbf8eb]/60 px-3.5 py-2.5 text-sm font-mono text-[#673c1c] placeholder:text-gray-400 focus:border-emerald-600 focus:outline-none"
                />
              </div>

              {/* Live Preview Card */}
              {validUpi && qrDataUrl ? (
                <div className="p-4 rounded-2xl bg-gradient-to-br from-emerald-50 via-[#fbf8eb] to-white border border-emerald-200 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-[#673c1c]">
                      <Sparkles className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Dynamic QR Code Preview</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setShowFullQr(true)}
                        className="flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-lg bg-emerald-100 text-emerald-800 hover:bg-emerald-200 border border-emerald-300 transition cursor-pointer"
                        title="Open Full View QR Code"
                      >
                        <Maximize2 className="w-3 h-3" />
                        <span>Full View</span>
                      </button>

                      <button
                        type="button"
                        onClick={copyUpiUri}
                        className="flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-lg bg-white border border-gray-200 text-[#673c1c] hover:text-emerald-700 transition cursor-pointer"
                      >
                        {hasCopied ? (
                          <>
                            <Check className="w-3 h-3 text-emerald-600" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            <span>Copy Link</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row items-center gap-4">
                    <div
                      onClick={() => setShowFullQr(true)}
                      className="p-2.5 bg-white rounded-2xl shadow-md border border-gray-200 shrink-0 cursor-pointer group hover:ring-2 hover:ring-emerald-500 transition relative"
                      title="Click to expand full view QR"
                    >
                      <img
                        src={qrDataUrl}
                        alt="UPI QR Code Preview"
                        className="w-28 h-28 object-contain group-hover:scale-105 transition-transform"
                      />
                      <div className="absolute inset-0 bg-black/5 rounded-2xl opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                        <Maximize2 className="w-4 h-4 text-emerald-700 bg-white/90 p-0.5 rounded shadow" />
                      </div>
                    </div>
                    <div className="space-y-1 text-center sm:text-left">
                      <span className="text-xs font-bold text-[#673c1c] block">
                        {payeeName || DEFAULT_PAYEE_NAME}
                      </span>
                      <span className="text-xs font-mono text-emerald-700 font-semibold block">
                        {upiId}
                      </span>
                      <div className="pt-0.5">
                        <span className="inline-block rounded-md bg-emerald-100 text-emerald-800 px-2 py-0.5 text-[10px] font-semibold border border-emerald-200">
                          {validCustomAmount ? `Amount: ₹${validCustomAmount.toFixed(2)}` : 'Free to Edit (Starts at ₹0)'}
                        </span>
                      </div>
                      <p className="text-[11px] text-gray-600 leading-relaxed pt-1">
                        Left at 0 in settings allows free entry. For customer installments, QRs automatically lock to the installment (+ fine) or your custom Set Amount!
                      </p>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="p-3.5 rounded-2xl bg-[#fbf8eb] border border-[#e8d5a7] text-xs text-[#965a1a] flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <span>
                    Enter your UPI ID (e.g. <code>swdo@okaxis</code> or <code>mobile@paytm</code>) to enable instant QR generation on Customer Pay modals and WhatsApp reminders.
                  </span>
                </div>
              )}

              <div className="flex items-center gap-2 text-[11px] text-gray-500 pt-1">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span>Saved securely to organization settings so customers see live payment QRs too.</span>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-4 border-t border-[#f5eecc]">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl border border-gray-200 bg-gray-100 px-4 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-200 transition cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={saving || (upiId.trim() !== '' && !validUpi)}
                  className="flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 px-5 py-2 text-xs font-semibold text-white shadow-md transition disabled:opacity-50 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{saving ? 'Saving...' : 'Save UPI Settings'}</span>
                </button>
              </div>
            </form>
          </>
        )}
      </div>
    </div>
  );
};

export default UpiSettingsModal;
