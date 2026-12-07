import { useEffect, useRef, useState } from 'react';
import { Camera, Upload, RotateCw, ScanLine, RefreshCw, X, Check, AlertCircle } from 'lucide-react';
import { parseFilledCustomerForm } from '../utils/formOcrParser';

const FIELD_LABELS = [
  { key: 'name', label: 'Full Name' },
  { key: 'email', label: 'Email Address' },
  { key: 'maritalStatus', label: 'Marital Status' },
  { key: 'mobileNumber', label: 'Mobile Number' },
  { key: 'whatsappNumber', label: 'WhatsApp Number' },
  { key: 'aadhaar', label: 'Aadhaar Number' },
  { key: 'pan', label: 'PAN Number' },
  { key: 'voterId', label: 'Voter ID' },
  { key: 'permanentAddress', label: 'Permanent Address' },
];

const FormScanModal = ({ isOpen, onClose, onApplyFields }) => {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const containerRef = useRef(null);
  const fileInputRef = useRef(null);
  const dragState = useRef(null);

  const [step, setStep] = useState('source'); // 'source' | 'camera' | 'crop' | 'scanning' | 'result'
  const [facingMode, setFacingMode] = useState('environment');
  const [cameraError, setCameraError] = useState('');
  const [capturedDataUrl, setCapturedDataUrl] = useState('');
  const [crop, setCrop] = useState({ x: 4, y: 8, w: 92, h: 72 });
  const [progress, setProgress] = useState({ pct: 0, text: '' });
  const [scanResult, setScanResult] = useState({ extracted: {}, rawText: '', error: '' });
  const [showRawText, setShowRawText] = useState(false);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  };

  const startCamera = async (mode) => {
    stopCamera();
    setCameraError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: mode },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
    } catch (err) {
      setCameraError(
        err?.name === 'NotAllowedError'
          ? 'Camera permission denied. Please allow camera access or use Upload Image instead.'
          : 'Unable to access camera on this device. Please use Upload Image instead.'
      );
    }
  };

  useEffect(() => {
    if (!isOpen) {
      stopCamera();
    }
    return () => stopCamera();
  }, [isOpen]);

  if (!isOpen) return null;

  const openCameraStep = () => {
    setStep('camera');
    setFacingMode('environment');
    startCamera('environment');
  };

  const handleSwitchCamera = () => {
    const next = facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(next);
    startCamera(next);
  };

  const handleCapturePhoto = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;

    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    const dataUrl = canvas.toDataURL('image/png');
    stopCamera();
    setCapturedDataUrl(dataUrl);
    setCrop({ x: 4, y: 10, w: 92, h: 68 });
    setStep('crop');
  };

  const handleUploadFile = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      setCapturedDataUrl(String(reader.result || ''));
      setCrop({ x: 3, y: 8, w: 94, h: 72 });
      setStep('crop');
    };
    reader.readAsDataURL(file);
  };

  const handleRotate = () => {
    if (!capturedDataUrl) return;
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.height;
      canvas.height = img.width;
      const ctx = canvas.getContext('2d');
      ctx.translate(canvas.width / 2, canvas.height / 2);
      ctx.rotate((90 * Math.PI) / 180);
      ctx.drawImage(img, -img.width / 2, -img.height / 2);
      setCapturedDataUrl(canvas.toDataURL('image/png'));
      setCrop({ x: 4, y: 8, w: 92, h: 72 });
    };
    img.src = capturedDataUrl;
  };

  const getPointerPos = (e) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || !rect.width || !rect.height) return { px: 0, py: 0 };
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    return {
      px: ((clientX - rect.left) / rect.width) * 100,
      py: ((clientY - rect.top) / rect.height) * 100,
    };
  };

  const startDrag = (e, mode) => {
    e.stopPropagation();
    const { px, py } = getPointerPos(e);
    dragState.current = { mode, startX: px, startY: py, initial: { ...crop } };
  };

  const onPointerMove = (e) => {
    if (!dragState.current) return;
    const { px, py } = getPointerPos(e);
    const { mode, startX, startY, initial } = dragState.current;
    const dx = px - startX;
    const dy = py - startY;
    const minSize = 15;

    if (mode === 'move') {
      const nx = Math.max(0, Math.min(100 - initial.w, initial.x + dx));
      const ny = Math.max(0, Math.min(100 - initial.h, initial.y + dy));
      setCrop({ ...initial, x: nx, y: ny });
    } else if (mode === 'se') {
      const nw = Math.max(minSize, Math.min(100 - initial.x, initial.w + dx));
      const nh = Math.max(minSize, Math.min(100 - initial.y, initial.h + dy));
      setCrop({ ...initial, w: nw, h: nh });
    } else if (mode === 'nw') {
      const maxDx = initial.w - minSize;
      const maxDy = initial.h - minSize;
      const clampedDx = Math.max(-initial.x, Math.min(maxDx, dx));
      const clampedDy = Math.max(-initial.y, Math.min(maxDy, dy));
      setCrop({
        x: initial.x + clampedDx,
        y: initial.y + clampedDy,
        w: initial.w - clampedDx,
        h: initial.h - clampedDy,
      });
    } else if (mode === 'ne') {
      const maxDy = initial.h - minSize;
      const clampedDy = Math.max(-initial.y, Math.min(maxDy, dy));
      const nw = Math.max(minSize, Math.min(100 - initial.x, initial.w + dx));
      setCrop({
        x: initial.x,
        y: initial.y + clampedDy,
        w: nw,
        h: initial.h - clampedDy,
      });
    } else if (mode === 'sw') {
      const maxDx = initial.w - minSize;
      const clampedDx = Math.max(-initial.x, Math.min(maxDx, dx));
      const nh = Math.max(minSize, Math.min(100 - initial.y, initial.h + dy));
      setCrop({
        x: initial.x + clampedDx,
        y: initial.y,
        w: initial.w - clampedDx,
        h: nh,
      });
    }
  };

  const stopDrag = () => {
    dragState.current = null;
  };

  const handleRunOcr = async () => {
    if (!capturedDataUrl) return;
    setStep('scanning');
    setProgress({ pct: 5, text: 'Preparing cropped area...' });
    setScanResult({ extracted: {}, rawText: '', error: '' });

    try {
      const img = await new Promise((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = reject;
        el.src = capturedDataUrl;
      });

      const sx = Math.round((crop.x / 100) * img.width);
      const sy = Math.round((crop.y / 100) * img.height);
      const sw = Math.max(40, Math.round((crop.w / 100) * img.width));
      const sh = Math.max(40, Math.round((crop.h / 100) * img.height));

      const cropCanvas = document.createElement('canvas');
      cropCanvas.width = sw;
      cropCanvas.height = sh;
      const ctx = cropCanvas.getContext('2d');
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);

      const croppedBlob = await new Promise((resolve) =>
        cropCanvas.toBlob((blob) => resolve(blob), 'image/png')
      );

      const { extracted, rawText } = await parseFilledCustomerForm(
        croppedBlob || cropCanvas.toDataURL('image/png'),
        (pct, text) => setProgress({ pct, text })
      );

      setScanResult({ extracted, rawText, error: '' });
      setStep('result');
    } catch {
      setScanResult({
        extracted: {},
        rawText: '',
        error: 'OCR engine failed to process this image. Please check internet connection or try a clearer photo.',
      });
      setStep('result');
    }
  };

  const detectedKeys = Object.keys(scanResult.extracted || {});

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      onMouseMove={onPointerMove}
      onMouseUp={stopDrag}
      onTouchMove={onPointerMove}
      onTouchEnd={stopDrag}
    >
      <div className="bg-white rounded-2xl shadow-2xl max-w-2xl w-full overflow-hidden border border-[#d79e27] flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 bg-[#fbf8eb] border-b border-[#e8d5a7]">
          <div>
            <h3 className="font-bold text-[#673c1c] text-base flex items-center gap-2">
              <ScanLine className="w-5 h-5 text-[#bc7b1f]" />
              Scan Filled Registration Form (Auto-Fill)
            </h3>
            <p className="text-xs text-[#965a1a]">
              {step === 'source' && 'Choose Camera or Upload Photo — readable fields will auto-fill'}
              {step === 'camera' && 'Frame ONLY from "Full Name" down to "Permanent Address" and capture'}
              {step === 'crop' && 'Crop around the filled text fields (Full Name → Permanent Address) and rotate if sideways'}
              {step === 'scanning' && 'Reading text from your form...'}
              {step === 'result' && 'Review detected fields before filling the form'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onClose();
            }}
            className="p-1.5 rounded-lg text-[#7b481c] hover:bg-[#f5eecc] transition"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4">
          {step === 'source' && (
            <>
              {/* Clear Conditions Checklist */}
              <div className="bg-[#fbf8eb] border border-[#e1b73e] rounded-xl p-4 text-sm text-[#7b481c] space-y-2">
                <p className="font-bold text-[#673c1c]">Scanning Conditions (For Best Accuracy):</p>
                <ul className="list-disc pl-5 space-y-1 text-xs text-[#965a1a]">
                  <li>
                    <strong>What to show:</strong> Frame the <strong>upper text fields</strong> from{' '}
                    <strong>Full Name</strong> down to <strong>Permanent Address</strong>. You do not need to include the bottom KYC photo boxes or signature.
                  </li>
                  <li>
                    <strong>Writing style:</strong> Write clearly in <strong>CAPITAL LETTERS</strong> with a dark pen (or use a typed/printed form).
                  </li>
                  <li>
                    <strong>Lighting &amp; Angle:</strong> Place the paper flat in bright, even light without shadows or blur.
                  </li>
                  <li>
                    <strong>Partial Auto-Fill:</strong> Only fields that can be clearly read will be auto-filled; unreadable fields stay blank for manual entry. Pictures are always uploaded manually below.
                  </li>
                </ul>
              </div>

              {/* Camera vs Upload Buttons */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                <button
                  type="button"
                  onClick={openCameraStep}
                  className="flex flex-col items-center justify-center gap-2 p-6 rounded-xl border-2 border-[#bc7b1f] bg-[#bc7b1f] text-white hover:bg-[#965a1a] transition shadow-md cursor-pointer"
                >
                  <Camera className="w-8 h-8" />
                  <span className="font-bold text-base">Open Camera to Scan</span>
                  <span className="text-xs text-[#f5eecc]">Live camera preview + crop frame</span>
                </button>

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex flex-col items-center justify-center gap-2 p-6 rounded-xl border-2 border-dashed border-[#d79e27] bg-[#fbf8eb] text-[#7b481c] hover:bg-[#f5eecc] transition cursor-pointer"
                >
                  <Upload className="w-8 h-8 text-[#bc7b1f]" />
                  <span className="font-bold text-base">Upload Form Photo</span>
                  <span className="text-xs text-[#965a1a]">Pick an image from your device &amp; crop</span>
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleUploadFile}
                  className="hidden"
                />
              </div>
            </>
          )}

          {step === 'camera' && (
            <div className="bg-neutral-900 rounded-xl overflow-hidden flex flex-col items-center justify-center min-h-[300px] relative">
              {cameraError ? (
                <div className="text-center text-red-300 px-6 py-8 text-sm space-y-3">
                  <p>{cameraError}</p>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="px-4 py-2 rounded-lg bg-[#bc7b1f] text-white font-semibold"
                  >
                    Upload Photo Instead
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleUploadFile}
                    className="hidden"
                  />
                </div>
              ) : (
                <>
                  <video
                    ref={videoRef}
                    autoPlay
                    playsInline
                    muted
                    className="max-h-[55vh] w-auto object-contain"
                  />
                  {/* Visual framing guide */}
                  <div className="pointer-events-none absolute inset-4 border-2 border-dashed border-[#e1b73e]/80 rounded-lg flex items-start justify-center p-2">
                    <span className="bg-black/65 text-[#f5eecc] text-[11px] px-2.5 py-1 rounded-full font-medium">
                      Align Full Name → Permanent Address inside this box
                    </span>
                  </div>
                </>
              )}
            </div>
          )}

          {step === 'crop' && (
            <div className="bg-neutral-900 rounded-xl p-3 flex items-center justify-center min-h-[300px]">
              <div ref={containerRef} className="relative inline-block select-none touch-none">
                <img
                  src={capturedDataUrl}
                  alt="Form preview"
                  className="max-h-[55vh] w-auto block rounded"
                  draggable={false}
                />
                <div
                  onMouseDown={(e) => startDrag(e, 'move')}
                  onTouchStart={(e) => startDrag(e, 'move')}
                  style={{
                    left: `${crop.x}%`,
                    top: `${crop.y}%`,
                    width: `${crop.w}%`,
                    height: `${crop.h}%`,
                  }}
                  className="absolute border-2 border-[#e1b73e] bg-[#e1b73e]/10 cursor-move shadow-[0_0_0_9999px_rgba(0,0,0,0.5)]"
                >
                  {['nw', 'ne', 'sw', 'se'].map((corner) => {
                    const posClass =
                      corner === 'nw'
                        ? '-top-2 -left-2 cursor-nwse-resize'
                        : corner === 'ne'
                        ? '-top-2 -right-2 cursor-nesw-resize'
                        : corner === 'sw'
                        ? '-bottom-2 -left-2 cursor-nesw-resize'
                        : '-bottom-2 -right-2 cursor-nwse-resize';
                    return (
                      <div
                        key={corner}
                        onMouseDown={(e) => startDrag(e, corner)}
                        onTouchStart={(e) => startDrag(e, corner)}
                        className={`absolute w-4 h-4 bg-[#bc7b1f] border-2 border-white rounded-full ${posClass}`}
                      />
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {step === 'scanning' && (
            <div className="py-12 px-4 text-center space-y-4">
              <div className="w-12 h-12 mx-auto border-4 border-[#e1b73e]/30 border-t-[#bc7b1f] rounded-full animate-spin" />
              <p className="font-bold text-[#7b481c]">{progress.text || 'Scanning form...'}</p>
              <div className="max-w-sm mx-auto bg-gray-200 rounded-full h-2.5 overflow-hidden">
                <div
                  className="bg-[#bc7b1f] h-full transition-all duration-300"
                  style={{ width: `${progress.pct}%` }}
                />
              </div>
              <p className="text-xs text-gray-500">{progress.pct}%</p>
            </div>
          )}

          {step === 'result' && (
            <div className="space-y-4">
              {scanResult.error ? (
                <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm flex items-start gap-2">
                  <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
                  <span>{scanResult.error}</span>
                </div>
              ) : detectedKeys.length === 0 ? (
                <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-sm space-y-1">
                  <p className="font-bold">No readable fields could be detected.</p>
                  <p className="text-xs">
                    All fields will remain blank so you can fill them manually, or try retaking/cropping closer to the text in brighter light.
                  </p>
                </div>
              ) : (
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm">
                  Detected <strong>{detectedKeys.length}</strong> readable field(s). Unreadable fields will remain blank.
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {FIELD_LABELS.map(({ key, label }) => {
                  const val = scanResult.extracted?.[key];
                  return (
                    <div
                      key={key}
                      className={`p-2.5 rounded-lg border text-xs ${
                        val
                          ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
                          : 'bg-gray-50 border-gray-200 text-gray-500'
                      }`}
                    >
                      <span className="font-bold block">{label}</span>
                      <span className="break-all">
                        {val || 'Not detected (will stay blank)'}
                      </span>
                    </div>
                  );
                })}
              </div>

              {scanResult.rawText && (
                <div>
                  <button
                    type="button"
                    onClick={() => setShowRawText((v) => !v)}
                    className="text-xs text-[#bc7b1f] hover:underline font-semibold"
                  >
                    {showRawText ? 'Hide Raw Scanned Text' : 'View Raw Scanned Text'}
                  </button>
                  {showRawText && (
                    <pre className="mt-2 p-3 bg-slate-50 border border-slate-200 rounded-lg text-[11px] font-mono text-slate-700 max-h-40 overflow-y-auto whitespace-pre-wrap">
                      {scanResult.rawText}
                    </pre>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 bg-[#fbf8eb] border-t border-[#e8d5a7]">
          {step === 'source' && (
            <button
              type="button"
              onClick={onClose}
              className="ml-auto px-4 py-2 rounded-lg border border-[#d79e27] text-[#7b481c] text-sm font-medium hover:bg-[#f5eecc] transition"
            >
              Cancel
            </button>
          )}

          {step === 'camera' && (
            <>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    stopCamera();
                    setStep('source');
                  }}
                  className="px-3 py-2 rounded-lg border border-[#d79e27] text-[#7b481c] text-sm font-medium hover:bg-[#f5eecc] transition"
                >
                  Back
                </button>
                <button
                  type="button"
                  onClick={handleSwitchCamera}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#d79e27] text-[#7b481c] text-sm font-medium hover:bg-[#f5eecc] transition"
                >
                  <RefreshCw className="w-4 h-4" />
                  Switch Camera
                </button>
              </div>
              <button
                type="button"
                disabled={!!cameraError}
                onClick={handleCapturePhoto}
                className="flex items-center gap-2 px-5 py-2 rounded-lg bg-[#bc7b1f] text-white text-sm font-semibold hover:bg-[#965a1a] disabled:opacity-50 transition"
              >
                <Camera className="w-4 h-4" />
                Capture Form
              </button>
            </>
          )}

          {step === 'crop' && (
            <>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setStep('source')}
                  className="px-3 py-2 rounded-lg border border-[#d79e27] text-[#7b481c] text-sm font-medium hover:bg-[#f5eecc] transition"
                >
                  Change Photo
                </button>
                <button
                  type="button"
                  onClick={handleRotate}
                  className="flex items-center gap-1 px-3 py-2 rounded-lg border border-[#d79e27] text-[#7b481c] text-sm font-medium hover:bg-[#f5eecc] transition"
                >
                  <RotateCw className="w-4 h-4" />
                  Rotate
                </button>
              </div>
              <button
                type="button"
                onClick={handleRunOcr}
                className="flex items-center gap-1.5 px-5 py-2 rounded-lg bg-[#bc7b1f] text-white text-sm font-semibold hover:bg-[#965a1a] transition"
              >
                <ScanLine className="w-4 h-4" />
                Scan Cropped Area
              </button>
            </>
          )}

          {step === 'scanning' && (
            <span className="text-xs text-[#965a1a] ml-auto">Please wait...</span>
          )}

          {step === 'result' && (
            <>
              <button
                type="button"
                onClick={() => setStep('source')}
                className="px-4 py-2 rounded-lg border border-[#d79e27] text-[#7b481c] text-sm font-medium hover:bg-[#f5eecc] transition"
              >
                Try Another Photo
              </button>
              {detectedKeys.length > 0 ? (
                <button
                  type="button"
                  onClick={() => {
                    onApplyFields(scanResult.extracted);
                    onClose();
                  }}
                  className="flex items-center gap-1.5 px-5 py-2 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 transition"
                >
                  <Check className="w-4 h-4" />
                  Fill {detectedKeys.length} Field(s) into Form
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onClose}
                  className="px-5 py-2 rounded-lg bg-[#bc7b1f] text-white text-sm font-semibold hover:bg-[#965a1a] transition"
                >
                  Close &amp; Fill Manually
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default FormScanModal;
