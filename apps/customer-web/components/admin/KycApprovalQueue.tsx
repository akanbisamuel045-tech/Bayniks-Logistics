'use client';

import React, { useRef, useState } from 'react';
import { useDialogAccessibility } from './useDialogAccessibility';
import { RiderKycDocuments } from './adminTypes';
import { getStoredAdminAuth, isUnitTestEnv, resolveApiOrigin } from '../../lib/runtime';
import {
  ShieldCheck,
  CheckCircle2,
  X,
  FileText,
  Check,
  AlertTriangle,
  Eye,
  ExternalLink,
  ZoomIn,
} from 'lucide-react';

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
  kycDocuments?: RiderKycDocuments;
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
  const [inspectTarget, setInspectTarget] = useState<PendingKycApplicant | null>(null);
  const [lightboxDoc, setLightboxDoc] = useState<{ title: string; url: string } | null>(null);
  const [verifiedChecklist, setVerifiedChecklist] = useState({
    identityMatches: false,
    plateMatches: false,
    documentsLegible: false,
  });
  const [rejectionReason, setRejectionReason] = useState<string>(PRESET_REJECTION_REASONS[0]);
  const [modalError, setModalError] = useState<string | null>(null);
  const rejectDialogRef = useRef<HTMLDivElement>(null);
  const inspectDialogRef = useRef<HTMLDivElement>(null);

  useDialogAccessibility(Boolean(rejectTarget), () => setRejectTarget(null), rejectDialogRef);
  useDialogAccessibility(
    Boolean(inspectTarget) && !rejectTarget && !lightboxDoc,
    () => setInspectTarget(null),
    inspectDialogRef
  );

  const buildApplicantDocs = (applicant: PendingKycApplicant) => {
    const docs = applicant.kycDocuments || {};
    return [
      { key: 'riders_card', title: "Lagos Rider's Card", url: applicant.ridersCardDocumentUrl },
      { key: 'nin', title: 'NIN / National ID Slip', url: docs.ninDocumentUrl },
      { key: 'profile', title: 'Rider Selfie / Portrait', url: docs.profilePhotoUrl },
      { key: 'vehicle', title: 'Motorcycle Exterior Photo', url: applicant.vehiclePhotoUrl },
      { key: 'insurance', title: 'Vehicle Insurance (AutoGenius)', url: docs.insuranceDocumentUrl },
      { key: 'lasdri', title: 'LASDRI Certificate', url: docs.lasdriDocumentUrl },
      { key: 'hackney', title: 'Hackney / Carrier Permit', url: docs.hackneyPermitUrl },
    ];
  };

  const openInspectModal = (applicant: PendingKycApplicant) => {
    setInspectTarget(applicant);
    setVerifiedChecklist({
      identityMatches: false,
      plateMatches: false,
      documentsLegible: false,
    });
  };

  const submitDecision = async (
    applicantId: string,
    decision: 'approved' | 'rejected',
    reasonText?: string
  ) => {
    setProcessingId(applicantId);
    setFeedback(null);

    try {
      const { token } = getStoredAdminAuth();
      const kycUrl = isUnitTestEnv()
        ? `/api/v1/admin/kyc/${applicantId}`
        : `${resolveApiOrigin()}/api/v1/admin/kyc/${applicantId}`;
      const response = await fetch(kycUrl, {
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
      setInspectTarget(null);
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
                      {(() => {
                        const docCount = buildApplicantDocs(applicant).filter((d) =>
                          Boolean(d.url)
                        ).length;
                        const isSeedDoc = /cdn\.bayniks\.com/i.test(
                          applicant.ridersCardDocumentUrl || ''
                        );
                        return (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              data-testid={`kyc-review-docs-btn-${applicant.id}`}
                              onClick={() => openInspectModal(applicant)}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-orange-200 bg-orange-50 text-bayniks-orange hover:bg-orange-100 font-semibold cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>Review Docs ({docCount})</span>
                            </button>
                            {isSeedDoc && (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-semibold">
                                Demo Seed Doc
                              </span>
                            )}
                          </div>
                        );
                      })()}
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

      {/* Full Document Verification Modal */}
      {inspectTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="kyc-inspect-modal-title"
          data-testid="kyc-document-review-modal"
          ref={inspectDialogRef}
          tabIndex={-1}
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setInspectTarget(null);
          }}
        >
          <div className="w-full max-w-3xl max-h-[90vh] bg-white rounded-2xl border border-slate-200 shadow-2xl flex flex-col overflow-hidden text-slate-900">
            <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-3">
              <div>
                <span className="text-[10px] font-mono uppercase tracking-wider font-bold text-bayniks-orange flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Rider Document Verification</span>
                </span>
                <h4 id="kyc-inspect-modal-title" className="text-lg font-bold text-slate-900 mt-0.5">
                  {inspectTarget.fullName}
                </h4>
                <p className="text-xs font-mono text-slate-500">
                  {inspectTarget.phone} {inspectTarget.email ? `• ${inspectTarget.email}` : ''} • Plate:{' '}
                  <strong className="text-slate-900">{inspectTarget.plateNumber}</strong>
                </p>
              </div>
              <button
                type="button"
                aria-label="Close document review modal"
                onClick={() => setInspectTarget(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-800 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-5 text-xs">
              {/* Registration Metadata */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-4 rounded-xl bg-slate-50 border border-slate-200">
                <div>
                  <span className="text-[10px] uppercase text-slate-500 font-semibold">
                    Rider&apos;s Card No.
                  </span>
                  <p className="font-mono font-bold text-slate-900 mt-0.5">
                    {inspectTarget.ridersCardNumber || 'N/A'}
                  </p>
                </div>
                <div>
                  <span className="text-[10px] uppercase text-slate-500 font-semibold">NIN</span>
                  <p className="font-mono font-bold text-slate-900 mt-0.5">
                    {inspectTarget.kycDocuments?.nin || 'Not provided'}
                  </p>
                </div>
                <div>
                  <span className="text-[10px] uppercase text-slate-500 font-semibold">
                    LASDRI / Vehicle
                  </span>
                  <p className="font-mono font-bold text-slate-900 mt-0.5">
                    {inspectTarget.kycDocuments?.lasdriNumber ||
                      inspectTarget.kycDocuments?.vehicleModel ||
                      'Standard Bike'}
                  </p>
                </div>
                {inspectTarget.kycDocuments?.residentialAddress && (
                  <div className="sm:col-span-2">
                    <span className="text-[10px] uppercase text-slate-500 font-semibold">
                      Residential Address
                    </span>
                    <p className="font-medium text-slate-800 mt-0.5">
                      {inspectTarget.kycDocuments.residentialAddress}
                    </p>
                  </div>
                )}
                {inspectTarget.kycDocuments?.nextOfKinName && (
                  <div>
                    <span className="text-[10px] uppercase text-slate-500 font-semibold">
                      Next of Kin
                    </span>
                    <p className="font-medium text-slate-800 mt-0.5">
                      {inspectTarget.kycDocuments.nextOfKinName}{' '}
                      {inspectTarget.kycDocuments.nextOfKinPhone
                        ? `(${inspectTarget.kycDocuments.nextOfKinPhone})`
                        : ''}
                    </p>
                  </div>
                )}
              </div>

              {/* All 7 Document Slots */}
              <div>
                <h5 className="font-bold text-slate-900 mb-2.5">
                  Uploaded Verification Documents (Click image to inspect full screen)
                </h5>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {buildApplicantDocs(inspectTarget).map((doc) => {
                    const url = doc.url || '';
                    const isPlaceholder = /cdn\.bayniks\.com/i.test(url);
                    const isPdf = /\.(pdf)(\?|$)/i.test(url);
                    return (
                      <div
                        key={doc.key}
                        className="rounded-xl border border-slate-200 bg-white overflow-hidden flex flex-col"
                      >
                        {!url ? (
                          <div className="h-32 bg-slate-50 flex flex-col items-center justify-center p-3 text-center text-slate-400">
                            <FileText className="w-5 h-5 mb-1" />
                            <span className="text-[10px] font-semibold">Not Uploaded</span>
                          </div>
                        ) : isPlaceholder ? (
                          <div className="h-32 bg-slate-50 flex flex-col items-center justify-center p-3 text-center">
                            <FileText className="w-5 h-5 text-bayniks-orange mb-1" />
                            <span className="text-[10px] font-semibold text-slate-600">
                              Demo Seed Placeholder
                            </span>
                          </div>
                        ) : isPdf ? (
                          <a
                            href={url}
                            target="_blank"
                            rel="noreferrer"
                            className="h-32 bg-slate-50 flex flex-col items-center justify-center p-3 text-center hover:bg-orange-50/50 transition"
                          >
                            <FileText className="w-6 h-6 text-bayniks-orange mb-1" />
                            <span className="text-[11px] font-bold text-bayniks-orange flex items-center gap-1">
                              <span>Open PDF</span>
                              <ExternalLink className="w-3 h-3" />
                            </span>
                          </a>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setLightboxDoc({ title: doc.title, url })}
                            className="relative h-32 w-full bg-slate-100 group overflow-hidden cursor-zoom-in"
                          >
                            <img
                              src={url}
                              alt={doc.title}
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                            />
                            <span className="absolute bottom-1.5 right-1.5 px-2 py-0.5 rounded bg-black/70 text-white text-[10px] font-semibold flex items-center gap-1">
                              <ZoomIn className="w-3 h-3" />
                              <span>Zoom</span>
                            </span>
                          </button>
                        )}
                        <div className="p-2.5 border-t border-slate-200 flex items-center justify-between gap-2 bg-white">
                          <span className="font-semibold text-slate-800 truncate">{doc.title}</span>
                          {url && !isPlaceholder && (
                            <a
                              href={url}
                              target="_blank"
                              rel="noreferrer"
                              aria-label={`Open ${doc.title} in new tab`}
                              className="text-slate-400 hover:text-bayniks-orange shrink-0"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Authenticity Checklist */}
              <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-2">
                <p className="font-bold text-slate-900">Admin Authenticity Verification</p>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={verifiedChecklist.identityMatches}
                    onChange={(e) =>
                      setVerifiedChecklist((p) => ({ ...p, identityMatches: e.target.checked }))
                    }
                    className="rounded border-slate-300"
                  />
                  <span>Applicant name &amp; portrait match NIN / Rider&apos;s Card</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={verifiedChecklist.plateMatches}
                    onChange={(e) =>
                      setVerifiedChecklist((p) => ({ ...p, plateMatches: e.target.checked }))
                    }
                    className="rounded border-slate-300"
                  />
                  <span>Motorcycle plate number matches exterior &amp; permit records</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={verifiedChecklist.documentsLegible}
                    onChange={(e) =>
                      setVerifiedChecklist((p) => ({ ...p, documentsLegible: e.target.checked }))
                    }
                    className="rounded border-slate-300"
                  />
                  <span>All submitted documents are authentic, clear, and un-tampered</span>
                </label>
              </div>
            </div>

            <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setInspectTarget(null)}
                className="px-4 py-2 rounded-xl bg-white border border-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
              >
                Close
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={processingId === inspectTarget.id}
                  onClick={() => openRejectionModal(inspectTarget)}
                  className="px-4 py-2 rounded-xl bg-white border border-rose-200 text-rose-700 hover:bg-rose-50 text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  Reject Application
                </button>
                <button
                  type="button"
                  data-testid="kyc-modal-approve-btn"
                  disabled={processingId === inspectTarget.id}
                  onClick={() => submitDecision(inspectTarget.id, 'approved')}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-sm flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>{processingId === inspectTarget.id ? 'Approving...' : 'Approve Rider'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Fullscreen Document Lightbox */}
      {lightboxDoc && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={lightboxDoc.title}
          data-testid="kyc-doc-lightbox"
          className="fixed inset-0 z-[60] bg-black/85 flex flex-col items-center justify-center p-4"
          onClick={() => setLightboxDoc(null)}
        >
          <div className="w-full max-w-4xl flex items-center justify-between text-white mb-3">
            <span className="text-sm font-bold">{lightboxDoc.title}</span>
            <button
              type="button"
              aria-label="Close document preview"
              onClick={() => setLightboxDoc(null)}
              className="p-2 rounded-lg bg-white/10 hover:bg-white/20 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <img
            src={lightboxDoc.url}
            alt={lightboxDoc.title}
            className="max-w-full max-h-[82vh] rounded-xl object-contain bg-white"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}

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
