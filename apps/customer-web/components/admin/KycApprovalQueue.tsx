'use client';

import React, { useRef, useState } from 'react';
import { useDialogAccessibility } from './useDialogAccessibility';
import { ShieldCheck, CheckCircle2, X, FileText, Check, AlertTriangle } from 'lucide-react';

export interface PendingKycApplicant {
  id: string; // profile id
  riderUserId: string;
  fullName: string;
  phone: string;
  email: string;
  plateNumber: string;
  ridersCardNumber: string;
  ridersCardDocumentUrl: string;
  vehiclePhotoUrl?: string;
  kycStatus: string;
  createdAt: string;
}

export interface KycApprovalQueueProps {
  applicants: PendingKycApplicant[];
  onReviewSuccess: () => void;
  isLoading?: boolean;
}

const PRESET_REJECTION_REASONS = [
  'Unreadable or blurry Riders Card photo',
  'Expired or mismatched plate and card particulars',
  'Selfie portrait does not match ID document',
  'Invalid or unverified Lagos State Riders Card number',
] as const;

export function KycApprovalQueue({
  applicants,
  onReviewSuccess,
  isLoading = false,
}: KycApprovalQueueProps) {
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null
  );
  const [rejectTarget, setRejectTarget] = useState<PendingKycApplicant | null>(null);
  const [rejectionReason, setRejectionReason] = useState<string>(PRESET_REJECTION_REASONS[0]);
  const [modalError, setModalError] = useState<string | null>(null);
  const rejectDialogRef = useRef<HTMLDivElement>(null);

  useDialogAccessibility(Boolean(rejectTarget), () => setRejectTarget(null), rejectDialogRef);

  const submitDecision = async (
    applicantId: string,
    decision: 'approved' | 'rejected',
    reasonText?: string
  ) => {
    setProcessingId(applicantId);
    setFeedback(null);

    try {
      const token =
        typeof window !== 'undefined' && typeof window.localStorage !== 'undefined'
          ? window.localStorage.getItem('auth_token')
          : null;
      const response = await fetch(`/api/v1/admin/kyc/${applicantId}`, {
        method: 'PATCH',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(
          decision === 'rejected' ? { decision, rejectionReason: reasonText } : { decision }
        ),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Failed to update KYC status');
      }

      setFeedback({
        type: 'success',
        message: `Rider application ${decision === 'approved' ? 'APPROVED' : 'REJECTED'} successfully!`,
      });
      setRejectTarget(null);
      onReviewSuccess();
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message: err.message || 'Error processing KYC decision',
      });
    } finally {
      setProcessingId(null);
    }
  };

  const openRejectionModal = (applicant: PendingKycApplicant) => {
    setRejectTarget(applicant);
    setRejectionReason(PRESET_REJECTION_REASONS[0]);
    setModalError(null);
  };

  const handleConfirmReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectTarget) return;
    const trimmed = rejectionReason.trim();
    if (!trimmed) {
      setModalError('Please provide a clear rejection reason for the courier.');
      return;
    }
    setModalError(null);
    await submitDecision(rejectTarget.id, 'rejected', trimmed);
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm space-y-4">
      {/* Header */}
      <div className="p-4 border-b border-slate-200 flex items-center justify-between">
        <div>
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-bayniks-orange" />
            <span>Rider Verification &amp; KYC Queue</span>
          </h3>
          <p className="text-[11px] text-slate-500 font-medium">
            Review Lagos State Ministry of Transport Riders Card &amp; Motorcycle particulars
          </p>
        </div>

        <span className="px-2.5 py-1 rounded-full text-xs font-mono font-bold bg-orange-50 border border-orange-200 text-bayniks-orange">
          {applicants.length} Pending
        </span>
      </div>

      {feedback && (
        <div
          className={`mx-4 p-3 rounded-xl text-xs border flex items-center justify-between ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <span>{feedback.message}</span>
          <button
            type="button"
            aria-label="Dismiss KYC feedback"
            onClick={() => setFeedback(null)}
            className="text-slate-500 hover:text-slate-900"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Queue List Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 text-slate-600 font-mono text-[11px] border-b border-slate-200 font-bold">
            <tr>
              <th className="py-2.5 px-4">Applicant Name</th>
              <th className="py-2.5 px-4">Phone / Contact</th>
              <th className="py-2.5 px-4">Plate Number</th>
              <th className="py-2.5 px-4">Riders Card No.</th>
              <th className="py-2.5 px-4">Documents</th>
              <th className="py-2.5 px-4 text-right">Verification Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {applicants.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-12 text-center text-slate-500 font-mono text-xs">
                  <div className="flex items-center justify-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    <span>Verification queue clean. No pending rider KYC applications.</span>
                  </div>
                </td>
              </tr>
            ) : (
              applicants.map((applicant) => {
                const isBusy = processingId === applicant.id;
                return (
                  <tr key={applicant.id} className="hover:bg-slate-50 transition-colors">
                    <td className="py-3 px-4 font-bold text-slate-900">{applicant.fullName}</td>
                    <td className="py-3 px-4 font-mono text-slate-700">
                      <div>{applicant.phone}</div>
                      {applicant.email && (
                        <div className="text-[10px] text-slate-500">{applicant.email}</div>
                      )}
                    </td>
                    <td className="py-3 px-4 font-mono text-bayniks-orange font-bold">
                      {applicant.plateNumber}
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-700">
                      {applicant.ridersCardNumber}
                    </td>
                    <td className="py-3 px-4 font-mono text-[11px]">
                      {applicant.ridersCardDocumentUrl ? (
                        /cdn\.bayniks\.com/i.test(applicant.ridersCardDocumentUrl) ? (
                          <span
                            title={applicant.ridersCardDocumentUrl}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-100 text-slate-600 font-semibold"
                          >
                            <FileText className="w-3.5 h-3.5 text-slate-500" />
                            <span>Demo Seed Doc</span>
                          </span>
                        ) : (
                          <a
                            href={applicant.ridersCardDocumentUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="text-bayniks-orange hover:underline flex items-center gap-1 font-semibold"
                          >
                            <FileText className="w-3.5 h-3.5" />
                            <span>
                              {/\.(pdf)(\?|$)/i.test(applicant.ridersCardDocumentUrl)
                                ? 'View PDF'
                                : 'View Document'}
                            </span>
                          </a>
                        )
                      ) : (
                        <span className="text-slate-400">No file</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          disabled={isBusy || isLoading}
                          onClick={() => submitDecision(applicant.id, 'approved')}
                          className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs shadow-sm transition-all flex items-center gap-1.5 disabled:opacity-50"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Approve</span>
                        </button>

                        <button
                          type="button"
                          disabled={isBusy || isLoading}
                          onClick={() => openRejectionModal(applicant)}
                          className="px-3 py-1.5 rounded-xl bg-white border border-rose-200 text-rose-700 hover:bg-rose-50 font-semibold text-xs shadow-sm transition-all flex items-center gap-1.5 disabled:opacity-50"
                        >
                          <X className="w-3.5 h-3.5" />
                          <span>Reject</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Accessible Structured Rejection Reason Modal */}
      {rejectTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="kyc-reject-modal-title"
          data-testid="kyc-rejection-modal"
          ref={rejectDialogRef}
          tabIndex={-1}
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setRejectTarget(null);
          }}
        >
          <form
            onSubmit={handleConfirmReject}
            className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-2xl p-5 space-y-4 text-slate-900"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="text-[10px] font-mono uppercase tracking-wider font-bold text-rose-600 flex items-center gap-1">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  <span>KYC Verification Rejection</span>
                </span>
                <h4 id="kyc-reject-modal-title" className="text-base font-bold text-slate-900 mt-0.5">
                  Reject {rejectTarget.fullName}
                </h4>
                <p className="text-[11px] font-mono text-slate-500 mt-0.5">
                  Plate: {rejectTarget.plateNumber} • Card: {rejectTarget.ridersCardNumber}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close rejection modal"
                onClick={() => setRejectTarget(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-800 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2">
              <div className="text-[11px] font-semibold text-slate-600">
                Select standard compliance reason:
              </div>
              <div className="grid grid-cols-1 gap-1.5">
                {PRESET_REJECTION_REASONS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => {
                      setRejectionReason(preset);
                      setModalError(null);
                    }}
                    className={`px-3 py-2 rounded-xl border text-left text-xs font-medium transition-colors ${
                      rejectionReason === preset
                        ? 'bg-rose-50 border-rose-400 text-rose-900 font-semibold'
                        : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label
                htmlFor="kyc-rejection-reason-input"
                className="block text-[11px] font-semibold text-slate-600 mb-1"
              >
                Rejection feedback shown to courier:
              </label>
              <textarea
                id="kyc-rejection-reason-input"
                name="kycRejectionReason"
                data-testid="kyc-rejection-reason-input"
                rows={3}
                value={rejectionReason}
                onChange={(e) => {
                  setRejectionReason(e.target.value);
                  setModalError(null);
                }}
                placeholder="Explain exact document correction needed..."
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-bayniks-orange"
              />
              {modalError && <p className="text-xs font-semibold text-rose-600 mt-1">{modalError}</p>}
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                disabled={processingId === rejectTarget.id}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={processingId === rejectTarget.id}
                data-testid="kyc-confirm-reject-btn"
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold shadow-sm disabled:opacity-50"
              >
                {processingId === rejectTarget.id ? 'Rejecting...' : 'Confirm Rejection'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
