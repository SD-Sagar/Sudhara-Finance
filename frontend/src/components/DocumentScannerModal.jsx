import React, { useEffect, useRef, useState } from 'react';
import { Camera, RotateCw, Check, X, RefreshCw } from 'lucide-react';

/**
 * Reusable Camera Capture + Smart Crop + Auto-Compress Modal.
 * - Opens camera (prefers rear camera for documents, front/rear toggleable).
 * - After capture, shows a smart pre-selected crop box that can be dragged/resized.
 * - Compresses the cropped result to <= 145KB JPEG and returns a File via onCapture(file).
 */
const DocumentScannerModal = ({ isOpen, fieldName, fieldLabel, onClose, onCapture }) => {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const containerRef = useRef(null);

  const [step, setStep] = useState('camera'); // 'camera' | 'crop'
  const [facingMode, setFacingMode] = useState(fieldName === 'photo' ? 'user' : 'environment');
  const [cameraError, setCameraError] = useState('');
  const [capturedDataUrl, setCapturedDataUrl] = useState('');
  const [imgSize, setImgSize] = useState({ width: 0, height: 0 });
  const [processing, setProcessing] = useState(false);

  // Crop box in percentage (0..100) of the displayed image
  const [crop, setCrop] = useState({ x: 10, y: 15, w: 80, h: 70 });
  const dragState = useRef(null);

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
          ? 'Camera permission denied. Please allow camera access in your browser.'
          : 'Unable to access camera on this device.'
      );
    }
  };

  useEffect(() => {
    if (!isOpen) {
      stopCamera();
      return;
    }
    setStep('camera');
    setCapturedDataUrl('');
    const initialMode = fieldName === 'photo' ? 'user' : 'environment';
    setFacingMode(initialMode);
    startCamera(initialMode);

    return () => stopCamera();
  }, [isOpen, fieldName]);

  if (!isOpen) return null;

  const getDefaultCrop = (w, h) => {
    // Smart pre-selection based on field type
    if (fieldName === 'photo') {
      // Centered portrait box
      return { x: 22, y: 12, w: 56, h: 76 };
    }
    // Document card aspect (~1.58:1) centered
    if (w >= h) {
      return { x: 12, y: 14, w: 76, h: 72 };
    }
    return { x: 8, y: 24, w: 84, h: 52 };
  };

  const handleCapturePhoto = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;

    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    const dataUrl = canvas.toDataURL('image/jpeg', 0.95);
    setCapturedDataUrl(dataUrl);
    setImgSize({ width: canvas.width, height: canvas.height });
    setCrop(getDefaultCrop(canvas.width, canvas.height));
    stopCamera();
    setStep('crop');
  };

  const handleRotate = () => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.height;
      canvas.height = img.width;
      const ctx = canvas.getContext('2d');
      ctx.translate(canvas.width / 2, canvas.height / 2);
      ctx.rotate((90 * Math.PI) / 180);
      ctx.drawImage(img, -img.width / 2, -img.height / 2);
      const rotated = canvas.toDataURL('image/jpeg', 0.95);
      setCapturedDataUrl(rotated);
      setImgSize({ width: canvas.width, height: canvas.height });
      setCrop(getDefaultCrop(canvas.width, canvas.height));
    };
    img.src = capturedDataUrl;
  };

  const handleRetake = () => {
    setCapturedDataUrl('');
    setStep('camera');
    startCamera(facingMode);
  };

  const handleSwitchCamera = () => {
    const nextMode = facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(nextMode);
    startCamera(nextMode);
  };

  // Pointer drag/resize handlers for crop box
  const getClientCoords = (e) => {
    if (e.touches && e.touches.length > 0) {
      return { clientX: e.touches[0].clientX, clientY: e.touches[0].clientY };
    }
    return { clientX: e.clientX, clientY: e.clientY };
  };

  const startDrag = (e, type) => {
    e.stopPropagation();
    e.preventDefault();
    const { clientX, clientY } = getClientCoords(e);
    dragState.current = {
      type,
      startX: clientX,
      startY: clientY,
      startCrop: { ...crop },
    };
  };

  const onPointerMove = (e) => {
    if (!dragState.current || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    const { clientX, clientY } = getClientCoords(e);
    const dx = ((clientX - dragState.current.startX) / rect.width) * 100;
    const dy = ((clientY - dragState.current.startY) / rect.height) * 100;
    const sc = dragState.current.startCrop;
    const minSize = 15;

    let next = { ...sc };
    switch (dragState.current.type) {
      case 'move':
        next.x = Math.max(0, Math.min(100 - sc.w, sc.x + dx));
        next.y = Math.max(0, Math.min(100 - sc.h, sc.y + dy));
        break;
      case 'nw': {
        const newX = Math.max(0, Math.min(sc.x + sc.w - minSize, sc.x + dx));
        const newY = Math.max(0, Math.min(sc.y + sc.h - minSize, sc.y + dy));
        next.w = sc.w + (sc.x - newX);
        next.h = sc.h + (sc.y - newY);
        next.x = newX;
        next.y = newY;
        break;
      }
      case 'ne': {
        const newY = Math.max(0, Math.min(sc.y + sc.h - minSize, sc.y + dy));
        next.w = Math.max(minSize, Math.min(100 - sc.x, sc.w + dx));
        next.h = sc.h + (sc.y - newY);
        next.y = newY;
        break;
      }
      case 'sw': {
        const newX = Math.max(0, Math.min(sc.x + sc.w - minSize, sc.x + dx));
        next.w = sc.w + (sc.x - newX);
        next.h = Math.max(minSize, Math.min(100 - sc.y, sc.h + dy));
        next.x = newX;
        break;
      }
      case 'se':
        next.w = Math.max(minSize, Math.min(100 - sc.x, sc.w + dx));
        next.h = Math.max(minSize, Math.min(100 - sc.y, sc.h + dy));
        break;
      default:
        break;
    }
    setCrop(next);
  };

  const stopDrag = () => {
    dragState.current = null;
  };

  const compressCanvasToFile = async (sourceCanvas, targetBytes = 145 * 1024) => {
    let width = sourceCanvas.width;
    let height = sourceCanvas.height;

    // Cap initial max dimension to 1400px for crispness & fast upload
    const maxDim = 1400;
    if (width > maxDim || height > maxDim) {
      const ratio = Math.min(maxDim / width, maxDim / height);
      width = Math.round(width * ratio);
      height = Math.round(height * ratio);
    }

    let blob = null;
    for (let scaleAttempt = 0; scaleAttempt < 3; scaleAttempt++) {
      const workCanvas = document.createElement('canvas');
      workCanvas.width = width;
      workCanvas.height = height;
      const ctx = workCanvas.getContext('2d');
      ctx.drawImage(sourceCanvas, 0, 0, width, height);

      for (let q = 0.88; q >= 0.4; q -= 0.12) {
        blob = await new Promise((resolve) => workCanvas.toBlob(resolve, 'image/jpeg', q));
        if (blob && blob.size <= targetBytes) {
          return new File([blob], `captured_${fieldName}_${Date.now()}.jpg`, {
            type: 'image/jpeg',
          });
        }
      }
      width = Math.round(width * 0.75);
      height = Math.round(height * 0.75);
    }

    return new File([blob], `captured_${fieldName}_${Date.now()}.jpg`, {
      type: 'image/jpeg',
    });
  };

  const handleConfirmCrop = async () => {
    if (!capturedDataUrl) return;
    setProcessing(true);
    try {
      const img = await new Promise((resolve, reject) => {
        const i = new Image();
        i.onload = () => resolve(i);
        i.onerror = reject;
        i.src = capturedDataUrl;
      });

      const sx = Math.round((crop.x / 100) * img.width);
      const sy = Math.round((crop.y / 100) * img.height);
      const sw = Math.max(20, Math.round((crop.w / 100) * img.width));
      const sh = Math.max(20, Math.round((crop.h / 100) * img.height));

      const cropCanvas = document.createElement('canvas');
      cropCanvas.width = sw;
      cropCanvas.height = sh;
      const ctx = cropCanvas.getContext('2d');
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);

      const compressedFile = await compressCanvasToFile(cropCanvas);
      onCapture(compressedFile);
      onClose();
    } catch {
      setCameraError('Failed to process captured image. Please try again.');
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      onMouseMove={onPointerMove}
      onMouseUp={stopDrag}
      onTouchMove={onPointerMove}
      onTouchEnd={stopDrag}
    >
      <div className="bg-white rounded-xl shadow-2xl max-w-2xl w-full overflow-hidden border border-[#d79e27]">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 bg-[#fbf8eb] border-b border-[#e8d5a7]">
          <div>
            <h3 className="font-bold text-[#673c1c] text-base">
              {step === 'camera' ? `Capture ${fieldLabel}` : `Adjust & Crop ${fieldLabel}`}
            </h3>
            <p className="text-xs text-[#965a1a]">
              {step === 'camera'
                ? 'Align document inside the frame and capture'
                : 'Drag box or corners to adjust area (auto-compressed on save)'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#7b481c] hover:bg-[#f5eecc] transition"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 bg-neutral-900 flex items-center justify-center min-h-[320px] max-h-[65vh] overflow-hidden">
          {step === 'camera' ? (
            cameraError ? (
              <div className="text-center text-red-300 px-4 py-8 text-sm">{cameraError}</div>
            ) : (
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="max-h-[60vh] w-auto rounded-lg object-contain"
              />
            )
          ) : (
            <div ref={containerRef} className="relative inline-block select-none touch-none">
              <img
                src={capturedDataUrl}
                alt="Captured"
                className="max-h-[60vh] w-auto block rounded"
                draggable={false}
              />
              {/* Smart Crop Overlay */}
              <div
                onMouseDown={(e) => startDrag(e, 'move')}
                onTouchStart={(e) => startDrag(e, 'move')}
                style={{
                  left: `${crop.x}%`,
                  top: `${crop.y}%`,
                  width: `${crop.w}%`,
                  height: `${crop.h}%`,
                }}
                className="absolute border-2 border-[#e1b73e] bg-[#e1b73e]/15 cursor-move shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]"
              >
                {/* 4 Corner Handles */}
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
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 bg-[#fbf8eb] border-t border-[#e8d5a7]">
          {step === 'camera' ? (
            <>
              <button
                type="button"
                onClick={handleSwitchCamera}
                className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#d79e27] text-[#7b481c] text-sm font-medium hover:bg-[#f5eecc] transition"
              >
                <RefreshCw className="w-4 h-4" />
                Switch Camera
              </button>
              <button
                type="button"
                disabled={!!cameraError}
                onClick={handleCapturePhoto}
                className="flex items-center gap-2 px-5 py-2 rounded-lg bg-[#bc7b1f] text-white text-sm font-semibold hover:bg-[#965a1a] disabled:opacity-50 transition"
              >
                <Camera className="w-4 h-4" />
                Capture
              </button>
            </>
          ) : (
            <>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleRetake}
                  className="px-3 py-2 rounded-lg border border-[#d79e27] text-[#7b481c] text-sm font-medium hover:bg-[#f5eecc] transition"
                >
                  Retake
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
                disabled={processing}
                onClick={handleConfirmCrop}
                className="flex items-center gap-1.5 px-5 py-2 rounded-lg bg-green-600 text-white text-sm font-semibold hover:bg-green-700 disabled:opacity-50 transition"
              >
                <Check className="w-4 h-4" />
                {processing ? 'Compressing...' : 'Use Photo'}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default DocumentScannerModal;
