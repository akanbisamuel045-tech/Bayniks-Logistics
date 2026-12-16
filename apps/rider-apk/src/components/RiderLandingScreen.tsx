import React from 'react';
import { playKeypadChime } from '../utils/audioChimes';

export interface RiderLandingScreenProps {
  onSignIn: () => void;
  onRegister: () => void;
}

export const RiderLandingScreen: React.FC<RiderLandingScreenProps> = ({
  onSignIn,
  onRegister,
}) => {
  return (
    <div
      className="relative w-full h-full min-h-full flex flex-col justify-between items-center bg-white px-6 pt-12 pb-10 sm:px-8 select-none overflow-hidden animate-fadeIn"
      data-testid="rider-landing-screen"
    >
      {/* Centered Minimalist Brand Wordmark */}
      <div className="flex-1 w-full max-w-sm flex items-center justify-center">
        <div className="flex items-center justify-center gap-2">
          <span className="text-4xl font-black text-[#18181B] tracking-tight">
            Bayniks
          </span>
          <span className="w-2.5 h-2.5 rounded-full bg-[#FF5722] inline-block" aria-hidden="true" />
          <span className="text-4xl font-black text-[#18181B] tracking-tight">
            Courier
          </span>
        </div>
      </div>

      {/* Bottom Action Buttons */}
      <div className="w-full max-w-sm flex flex-col items-center">
        <div className="w-full space-y-4" data-testid="landing-bottom-actions">
          <button
            type="button"
            data-testid="landing-sign-in-btn"
            onClick={(e) => {
              e.stopPropagation();
              playKeypadChime();
              onSignIn();
            }}
            className="w-full h-14 rounded-full bg-[#18181B] hover:bg-black active:opacity-90 text-white font-bold text-base tracking-wide flex items-center justify-center gap-2.5 shadow-lg shadow-black/25 border-2 border-[#18181B] hover:border-black transition-colors cursor-pointer group touch-manipulation"
          >
            <span className="w-2.5 h-2.5 rounded-full bg-[#FF5722] transition-transform" />
            <span>Sign in</span>
          </button>

          <button
            type="button"
            data-testid="landing-register-btn"
            onClick={(e) => {
              e.stopPropagation();
              playKeypadChime();
              onRegister();
            }}
            className="w-full h-14 rounded-full bg-[#F4F4F5] hover:bg-zinc-200 active:opacity-90 text-[#18181B] font-bold text-base tracking-wide flex items-center justify-center border border-zinc-200/80 transition-colors cursor-pointer touch-manipulation"
          >
            <span>Register</span>
          </button>
        </div>
      </div>
    </div>
  );
};

export default RiderLandingScreen;
