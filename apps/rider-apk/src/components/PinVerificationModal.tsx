import React, { useState, useEffect, useRef } from 'react';
import { Capacitor } from '@capacitor/core';
import { compressPodPhotoUnder300KB, CompressedPhotoResult } from '../services/imageCompressor.service';
import { captureNativeCameraPhoto } from '../services/nativeDevice.service';
import { Camera, AlertTriangle, X, RefreshCw } from 'lucide-react';

export interface PinVerificationModalProps {
  isOpen: boolean;
  mode: 'pickup' | 'dropoff';
  stopSequenceNumber?: number;
  recipientName?: string;
  isSubmitting?: boolean;
  errorMessage?: string | null;
  onClearError?: () => void;
  onClose: () => void;
  onSubmitPickupPin: (pin: string) => Promise<boolean | void>;
  onSubmitDeliveryPinAndPod: (pin: string, photoDataUrl: string, byteSize: number) => Promise<boolean | void>;
}

export const PinVerificationModal: React.FC<PinVerificationModalProps> = ({
  isOpen,
  mode,
  stopSequenceNumber = 1,
  recipientName = 'Recipient',
  isSubmitting = false,
  errorMessage = null,
  onClearError,
  onClose,
  onSubmitPickupPin,
  onSubmitDeliveryPinAndPod,
}) => {
  const [pinDigits, setPinDigits] = useState<string[]>([]);
  const [compressedPhoto, setCompressedPhoto] = useState<CompressedPhotoResult | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [isCompressing, setIsCompressing] = useState(false);
  const podFileInputRef = useRef<HTMLInputElement | null>(null);

  // Reset PIN digits, photo, and error messages whenever modal opens or mode changes
  useEffect(() => {
    if (isOpen) {
      setPinDigits([]);
      setCompressedPhoto(null);
      setPhotoError(null);
    }
  }, [isOpen, mode]);

  const handleClose = () => {
    setPinDigits([]);
    setCompressedPhoto(null);
    setPhotoError(null);
    onClose();
  };

  if (!isOpen) return null;

  const currentPin = pinDigits.join('');

  const handleKeyPress = (digit: string) => {
    if (pinDigits.length < 4 && !isSubmitting) {
      onClearError?.();
      setPhotoError(null);
      setPinDigits([...pinDigits, digit]);
    }
  };

  const handleBackspace = () => {
    if (pinDigits.length > 0 && !isSubmitting) {
      setPinDigits(pinDigits.slice(0, -1));
    }
  };

  const handleClear = () => {
    if (!isSubmitting) {
      onClearError?.();
      setPhotoError(null);
      setPinDigits([]);
    }
  };

  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsCompressing(true);
    setPhotoError(null);

    try {
      const compressed = await compressPodPhotoUnder300KB(file);
      setCompressedPhoto(compressed);
    } catch (err: any) {
      setPhotoError(err?.message || 'Image compression failed');
    } finally {
      setIsCompressing(false);
    }
  };

  const handleNativeCameraButtonClick = async () => {
    if (isCompressing || isSubmitting) return;
    if (!Capacitor.isNativePlatform()) {
      podFileInputRef.current?.click();
      return;
    }
    setIsCompressing(true);
    setPhotoError(null);
    try {
      const nativeResult = await captureNativeCameraPhoto('camera');
      if (nativeResult) {
        setCompressedPhoto(nativeResult);
      }
    } catch (err: any) {
      setPhotoError(err?.message || 'Camera capture cancelled');
    } finally {
      setIsCompressing(false);
    }
  };

  const handleSubmit = async () => {
    if (currentPin.length !== 4) return;

    let ok: boolean | void = true;
    if (mode === 'pickup') {
      ok = await onSubmitPickupPin(currentPin);
    } else {
      if (!compressedPhoto) {
        setPhotoError('Proof of Delivery photo is required before completing delivery');
        return;
      }
      ok = await onSubmitDeliveryPinAndPod(currentPin, compressedPhoto.dataUrl, compressedPhoto.byteSize);
    }

    setPinDigits([]);
    if (ok !== false) {
      setCompressedPhoto(null);
      setPhotoError(null);
    }
  };

  const isSubmitDisabled =
    isSubmitting ||
    currentPin.length !== 4 ||
    (mode === 'dropoff' && !compressedPhoto) ||
    isCompressing;

  return (
    <div
      className="absolute inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-3 animate-fadeIn"
      data-testid="pin-verification-modal"
    >
      <div className="w-full max-w-[390px] bg-white border-t-2 sm:border-2 border-zinc-200 rounded-t-3xl sm:rounded-3xl p-5 shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto hide-scrollbar text-[#18181B]">
        {/* Header Bar */}
        <div className="flex items-center justify-between pb-2 border-b border-zinc-200">
          <div>
            <span className="text-[10px] font-black uppercase tracking-wider text-[#FF5722]">
              {mode === 'pickup' ? 'ANTI-FRAUD PICKUP VERIFICATION' : `STOP #${stopSequenceNumber} PROOF OF DELIVERY`}
            </span>
            <h2 className="text-lg font-black text-[#18181B]">
              {mode === 'pickup' ? 'Enter 4-Digit Sender PIN' : `Verify Receiver PIN & Photo for ${recipientName}`}
            </h2>
            {mode === 'dropoff' && (
              <p className="text-[11px] text-zinc-500 mt-0.5">
                Collect the 4-digit Delivery PIN from the receiver before handing over the package.
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={handleClose}
            disabled={isSubmitting}
            aria-label="Close verification modal"
            data-testid="pin-close-btn"
            className="w-10 h-10 rounded-full bg-zinc-100 text-[#18181B] hover:bg-zinc-200 flex items-center justify-center font-bold text-base transition-colors active:scale-95 shadow-xs"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Error Banner */}
        {(errorMessage || photoError) && (
          <div
            className="bg-zinc-900 border border-[#FF5722] p-3 rounded-xl flex items-start gap-2 text-xs text-white"
            data-testid="pin-error-banner"
          >
            <AlertTriangle className="w-4 h-4 text-[#FF5722] shrink-0 mt-0.5" />
            <span className="font-semibold">{errorMessage || photoError}</span>
          </div>
        )}

        {/* Dropoff Photo POD Upload Section */}
        {mode === 'dropoff' && (
          <div className="bg-zinc-50 border border-zinc-200 rounded-2xl p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-1.5 text-xs">
              <span className="font-bold text-zinc-700 uppercase tracking-wider text-[11px] flex items-center gap-1.5 whitespace-nowrap">
                <Camera className="w-4 h-4 text-[#FF5722] shrink-0" />
                <span>Proof of Delivery Photo (&lt;300KB)</span>
              </span>
              {compressedPhoto && (
                <span
                  className="text-[10px] font-mono font-bold text-[#FF5722] bg-[#18181B] px-2.5 py-0.5 rounded-full whitespace-nowrap shrink-0"
                  data-testid="pod-photo-compressed-badge"
                >
                  Compressed: {Math.max(1, Math.round(compressedPhoto.byteSize / 1024))} KB ✓
                </span>
              )}
            </div>

            {compressedPhoto ? (
              <div className="relative rounded-xl overflow-hidden border border-zinc-300 h-28 bg-zinc-100 flex items-center justify-center">
                <img
                  src={compressedPhoto.dataUrl}
                  alt="POD Preview"
                  className="w-full h-full object-cover"
                />
                <button
                  type="button"
                  onClick={() => setCompressedPhoto(null)}
                  className="absolute top-2 right-2 px-2.5 py-1 bg-[#18181B]/90 hover:bg-black text-white text-[10px] font-bold rounded-lg border border-zinc-700 flex items-center gap-1"
                >
                  <RefreshCw className="w-3 h-3 text-[#FF5722]" />
                  <span>Retake Photo</span>
                </button>
              </div>
            ) : (
              <div>
                <input
                  ref={podFileInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="hidden"
                  onChange={handlePhotoSelect}
                  disabled={isCompressing || isSubmitting}
                  data-testid="pod-photo-input"
                />
                <button
                  type="button"
                  onClick={handleNativeCameraButtonClick}
                  disabled={isCompressing || isSubmitting}
                  data-testid="pod-photo-upload-btn"
                  className="w-full border-2 border-dashed border-zinc-300 hover:border-[#FF5722] rounded-xl p-4 flex flex-col items-center justify-center gap-1.5 cursor-pointer bg-white transition-colors"
                >
                  <Camera className="w-7 h-7 text-[#FF5722]" />
                  <span className="text-xs font-bold text-[#18181B] uppercase">
                    {isCompressing ? 'Compressing Image (<300KB)...' : 'Snap or Upload Package Photo'}
                  </span>
                  <span className="text-[10px] text-zinc-500">
                    Optimized for fast 3G upload (Max 1024px, JPEG)
                  </span>
                </button>
              </div>
            )}
          </div>
        )}

        {/* 4-Digit PIN Boxes */}
        <div className="flex justify-center gap-3 py-2">
          {[0, 1, 2, 3].map((idx) => {
            const digit = pinDigits[idx];
            const isFilled = digit !== undefined;
            return (
              <div
                key={idx}
                className={`w-14 h-16 rounded-2xl border-2 flex items-center justify-center text-2xl font-mono font-black transition-all ${
                  isFilled
                    ? 'border-[#18181B] bg-zinc-50 text-[#FF5722] shadow-md scale-105'
                    : 'border-zinc-200 bg-zinc-100 text-zinc-400'
                }`}
              >
                {digit || '•'}
              </div>
            );
          })}
        </div>

        {/* Large Tactile 0-9 Motorcycle Glove Keypad */}
        <div className="grid grid-cols-3 gap-2 pt-1">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
            <button
              key={digit}
              type="button"
              onClick={() => handleKeyPress(digit)}
              disabled={isSubmitting || pinDigits.length >= 4}
              className="h-14 rounded-2xl bg-zinc-100 border border-zinc-200 text-[#18181B] font-mono font-black text-xl hover:bg-zinc-200 active:bg-[#18181B] active:text-[#FF5722] transition-all active:scale-95 shadow-xs flex items-center justify-center select-none"
            >
              {digit}
            </button>
          ))}

          <button
            type="button"
            onClick={handleClear}
            disabled={isSubmitting || pinDigits.length === 0}
            className="h-14 rounded-2xl bg-zinc-100 border border-zinc-200 text-zinc-600 font-bold text-xs uppercase hover:bg-zinc-200 active:scale-95 transition-all flex items-center justify-center select-none"
          >
            Clear
          </button>

          <button
            type="button"
            onClick={() => handleKeyPress('0')}
            disabled={isSubmitting || pinDigits.length >= 4}
            className="h-14 rounded-2xl bg-zinc-100 border border-zinc-200 text-[#18181B] font-mono font-black text-xl hover:bg-zinc-200 active:bg-[#18181B] active:text-[#FF5722] transition-all active:scale-95 shadow-xs flex items-center justify-center select-none"
          >
            0
          </button>

          <button
            type="button"
            onClick={handleBackspace}
            disabled={isSubmitting || pinDigits.length === 0}
            className="h-14 rounded-2xl bg-zinc-100 border border-zinc-200 text-[#FF5722] font-black text-lg hover:bg-zinc-200 active:scale-95 transition-all flex items-center justify-center select-none"
          >
            ⌫
          </button>
        </div>

        {/* Submit Action Button */}
        <button
          type="button"
          onClick={handleSubmit}
          disabled={isSubmitDisabled}
          data-testid="pin-submit-btn"
          className={`w-full py-4 rounded-2xl font-black text-base uppercase tracking-wider transition-all flex items-center justify-center shadow-lg ${
            isSubmitDisabled
              ? 'bg-zinc-200 text-zinc-400 cursor-not-allowed'
              : mode === 'pickup'
              ? 'bg-[#18181B] hover:bg-black text-white active:scale-[0.98]'
              : 'bg-[#FF5722] hover:bg-[#EA580C] text-white active:scale-[0.98]'
          }`}
        >
          {isSubmitting
            ? 'VERIFYING WITH FLEET SERVER...'
            : mode === 'pickup'
            ? 'VERIFY PIN • START TRIP'
            : 'CONFIRM POD • COMPLETE DELIVERY'}
        </button>
      </div>
    </div>
  );
};
