import React, { useState } from 'react';
import {
  Clock,
  AlertTriangle,
  CheckCircle2,
  ShieldCheck,
  Mail,
  LogOut,
  RefreshCw,
  FileEdit,
} from 'lucide-react';
import { useRiderStore } from '../store/riderStore';
import { playKeypadChime, playMissionAcceptChime } from '../utils/audioChimes';

export interface RiderPendingReviewScreenProps {
  onEditDocuments: () => void;
}

export const RiderPendingReviewScreen: React.FC<RiderPendingReviewScreenProps> = ({
  onEditDocuments,
}) => {
  const {
    kycStatus,
    kycRejectionReason,
    isAccountSuspended,
    suspensionReason,
    riderUser,
    plateNumber,
    kycDocuments,
    fetchRiderProfile,
    logoutRider,
    showToast,
    setActiveTab,
    setAuthModalOpen,
  } = useRiderStore();

  const [isRefreshing, setIsRefreshing] = useState(false);
  const isRejected = kycStatus === 'rejected';

  const handleCheckStatus = async () => {
    playKeypadChime();
    setIsRefreshing(true);
    try {
      await fetchRiderProfile();
      const latest = useRiderStore.getState();
      if (latest.isAccountSuspended) {
        showToast('Account is still suspended by Admin. Tap Check Status after reactivation.');
      } else if (latest.kycStatus === 'approved') {
        playMissionAcceptChime();
        showToast('Account reactivated! Welcome back to Bayniks Courier');
        setActiveTab('home');
      } else if (latest.kycStatus === 'rejected') {
        showToast('Your documents need attention. Please check the reason below.');
      } else {
        showToast('Your documents are still under review. We will send you a mail within 24 to 48 hrs.');
      }
    } catch {
      showToast('Could not refresh status. If you were just reactivated, tap Sign In to refresh.');
    } finally {
      setIsRefreshing(false);
    }
  };

  if (isAccountSuspended) {
    return (
      <div
        className="min-h-full bg-white text-zinc-900 flex flex-col justify-between px-5 pt-6 pb-8 select-none animate-fadeIn"
        data-testid="rider-suspended-screen"
      >
        <div className="w-full max-w-md mx-auto space-y-5">
          <div className="flex items-center justify-between pb-3 border-b border-zinc-100">
            <div className="flex items-center gap-1">
              <span className="text-2xl font-black text-[#FF5722] tracking-tight">Bayniks</span>
              <span className="text-2xl font-black text-[#18181B] tracking-tight">Courier</span>
            </div>
            <button
              type="button"
              data-testid="suspended-signout-btn"
              onClick={() => {
                playKeypadChime();
                logoutRider();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-zinc-100 hover:bg-zinc-200 text-xs font-bold text-zinc-700 transition-colors cursor-pointer"
            >
              <LogOut size={13} />
              <span>Sign out</span>
            </button>
          </div>

          <div className="rounded-[28px] border border-red-200 bg-white p-6 text-center space-y-4 shadow-xs">
            <div className="w-16 h-16 mx-auto rounded-2xl flex items-center justify-center border bg-red-50 border-red-200 text-red-600">
              <AlertTriangle size={30} />
            </div>

            <div className="space-y-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider bg-red-100 text-red-700">
                <ShieldCheck size={13} />
                Account Deactivated
              </span>

              <h1 className="text-2xl font-black text-zinc-900 tracking-tight">
                Account Temporarily Deactivated
              </h1>
            </div>

            <div className="rounded-2xl bg-red-50 border border-red-200 px-4 py-3.5 text-sm font-semibold text-red-900 leading-relaxed">
              {suspensionReason ||
                'Your rider account has been temporarily deactivated by Bayniks Admin. Once reactivated, tap Check Account Status below.'}
            </div>

            <p className="text-xs text-zinc-500 leading-relaxed">
              If an administrator has just reactivated your account, tap &ldquo;Check Account Status&rdquo; below to unlock your Rider Cockpit immediately.
            </p>
          </div>
        </div>

        <div className="w-full max-w-md mx-auto pt-5 space-y-3">
          <button
            type="button"
            data-testid="check-reactivation-status-btn"
            disabled={isRefreshing}
            onClick={handleCheckStatus}
            className="w-full h-14 rounded-full bg-[#18181B] hover:bg-black active:scale-[0.98] disabled:opacity-50 text-white font-bold text-sm tracking-wide shadow-lg shadow-black/20 flex items-center justify-center gap-2.5 transition-all cursor-pointer"
          >
            <RefreshCw size={16} className={`text-[#FF5722] ${isRefreshing ? 'animate-spin' : ''}`} />
            <span>{isRefreshing ? 'Checking status...' : 'Check Account Status'}</span>
          </button>

          <button
            type="button"
            data-testid="suspended-signin-refresh-btn"
            onClick={() => {
              playKeypadChime();
              setAuthModalOpen(true);
            }}
            className="w-full h-12 rounded-full bg-[#F4F4F5] hover:bg-zinc-200 active:scale-[0.98] text-zinc-900 font-bold text-xs tracking-wide border border-zinc-200 flex items-center justify-center gap-2 transition-all cursor-pointer"
          >
            <span>Sign In to Refresh Session</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      className="min-h-full bg-white text-zinc-900 flex flex-col justify-between px-5 pt-6 pb-8 select-none animate-fadeIn"
      data-testid="rider-pending-review-screen"
    >
      <div className="w-full max-w-md mx-auto space-y-5">
        {/* Top Bar: Brand + Sign Out */}
        <div className="flex items-center justify-between pb-3 border-b border-zinc-100">
          <div className="flex items-center gap-1">
            <span className="text-2xl font-black text-[#FF5722] tracking-tight">Bayniks</span>
            <span className="text-2xl font-black text-[#18181B] tracking-tight">Courier</span>
          </div>
          <button
            type="button"
            data-testid="pending-signout-btn"
            onClick={() => {
              playKeypadChime();
              logoutRider();
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-zinc-100 hover:bg-zinc-200 text-xs font-bold text-zinc-700 transition-colors cursor-pointer"
          >
            <LogOut size={13} />
            <span>Sign out</span>
          </button>
        </div>

        {/* Status Hero Card */}
        <div className="rounded-[28px] border border-zinc-200/90 bg-white p-6 text-center space-y-4 shadow-xs">
          <div
            className={`w-16 h-16 mx-auto rounded-2xl flex items-center justify-center border ${
              isRejected
                ? 'bg-red-50 border-red-200 text-red-600'
                : 'bg-[#FFF7ED] border-[#FED7AA] text-[#FF5722]'
            }`}
          >
            {isRejected ? <AlertTriangle size={30} /> : <Clock size={30} />}
          </div>

          <div className="space-y-2">
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider ${
                isRejected ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-800'
              }`}
            >
              <ShieldCheck size={13} />
              {isRejected ? 'Verification Action Required' : 'Pending Admin Verification'}
            </span>

            <h1 className="text-2xl font-black text-zinc-900 tracking-tight">
              {isRejected ? 'Verification Action Required' : 'Documents Under Verification'}
            </h1>
          </div>

          <div className="rounded-2xl bg-[#FFF7ED] border border-[#FED7AA] px-4 py-3.5 text-sm font-bold text-zinc-900 leading-relaxed">
            we will verify all the documents and send you a mail within 24 to 48 hrs
          </div>

          <p className="text-xs text-zinc-500 leading-relaxed">
            Our Admin team inspects every submitted NIN, Rider Card, vehicle plate, and photo to make sure all documents are authentic before granting access to the Rider App.
          </p>

          {isRejected && kycRejectionReason && (
            <div className="rounded-2xl bg-red-50 border border-red-200 px-4 py-3 text-left text-xs text-red-700 font-semibold">
              <span className="font-bold block mb-0.5">Admin Review Note:</span>
              {kycRejectionReason}
            </div>
          )}
        </div>

        {/* Submission Summary */}
        <div className="rounded-2xl border border-zinc-200 bg-[#F4F4F5]/70 p-4 space-y-3">
          <div className="flex items-center justify-between text-xs">
            <span className="text-zinc-500 font-medium inline-flex items-center gap-1.5">
              <Mail size={14} className="text-[#FF5722]" />
              Notification email
            </span>
            <span className="font-bold text-zinc-900 truncate max-w-[200px]">
              {riderUser?.email || 'Your registered email'}
            </span>
          </div>
          <div className="flex items-center justify-between text-xs border-t border-zinc-200/70 pt-2.5">
            <span className="text-zinc-500 font-medium">Vehicle plate</span>
            <span className="font-bold text-zinc-900">
              {plateNumber || kycDocuments.plateNumber || 'Submitted'}
            </span>
          </div>

          <div className="border-t border-zinc-200/70 pt-3 space-y-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-zinc-800">
              <CheckCircle2 size={15} className="text-emerald-600 shrink-0" />
              <span>Account & Password Verified</span>
            </div>
            <div className="flex items-center gap-2 text-xs font-semibold text-zinc-800">
              <CheckCircle2 size={15} className="text-emerald-600 shrink-0" />
              <span>Documents Uploaded</span>
            </div>
            <div className="flex items-center gap-2 text-xs font-semibold text-zinc-700">
              <Clock size={15} className="text-[#FF5722] shrink-0" />
              <span>Admin Verification (24–48 hrs)</span>
            </div>
          </div>
        </div>
      </div>

      {/* Actions */}
      <div className="w-full max-w-md mx-auto pt-5 space-y-3">
        <button
          type="button"
          data-testid="check-approval-status-btn"
          disabled={isRefreshing}
          onClick={handleCheckStatus}
          className="w-full h-14 rounded-full bg-[#18181B] hover:bg-black active:scale-[0.98] disabled:opacity-50 text-white font-bold text-sm tracking-wide shadow-lg shadow-black/20 flex items-center justify-center gap-2.5 transition-all cursor-pointer"
        >
          <RefreshCw size={16} className={`text-[#FF5722] ${isRefreshing ? 'animate-spin' : ''}`} />
          <span>{isRefreshing ? 'Checking status...' : 'Check Verification Status'}</span>
        </button>

        <button
          type="button"
          data-testid="review-submitted-docs-btn"
          onClick={() => {
            playKeypadChime();
            onEditDocuments();
          }}
          className="w-full h-12 rounded-full bg-[#F4F4F5] hover:bg-zinc-200 active:scale-[0.98] text-zinc-900 font-bold text-xs tracking-wide border border-zinc-200 flex items-center justify-center gap-2 transition-all cursor-pointer"
        >
          <FileEdit size={15} />
          <span>Edit / Re-upload Documents</span>
        </button>
      </div>
    </div>
  );
};

export default RiderPendingReviewScreen;

