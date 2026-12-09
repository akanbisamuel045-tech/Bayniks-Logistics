import dotenv from 'dotenv';

dotenv.config();

export interface SentEmailOtpRecord {
  to: string;
  otp: string;
  timestamp: number;
}

// In-memory test store for sent email OTPs in test/dev environment
export const mockSentEmailOtps: SentEmailOtpRecord[] = [];

export function clearMockEmailOtps(): void {
  mockSentEmailOtps.length = 0;
}

export interface SentKycEmailRecord {
  to: string;
  decision: 'approved' | 'rejected';
  rejectionReason?: string;
  timestamp: number;
}

export const mockSentKycEmails: SentKycEmailRecord[] = [];

export function clearMockKycEmails(): void {
  mockSentKycEmails.length = 0;
}

export class EmailProvider {
  private apiKey: string;
  private fromAddress: string;
  private baseUrl: string;

  constructor() {
    this.apiKey = process.env.RESEND_API_KEY || '';
    this.fromAddress = process.env.EMAIL_FROM || 'Bayniks Logistics <onboarding@resend.dev>';
    this.baseUrl = process.env.RESEND_BASE_URL || 'https://api.resend.com';
  }

  /**
   * Sends a 6-digit OTP verification email via Resend.
   * In test mode or when RESEND_API_KEY is unconfigured, operates deterministically in dev/mock mode.
   */
  async sendOtpEmail(toEmail: string, otp: string): Promise<boolean> {
    const cleanEmail = toEmail.trim().toLowerCase();
    const isTestOrUnconfigured = process.env.NODE_ENV === 'test' || !this.apiKey;

    const text = `Your Bayniks Logistics verification code is: ${otp}. Valid for 5 minutes. Do not share.`;
    const html = `
      <div style="font-family:system-ui,-apple-system,sans-serif;max-width:480px;margin:0 auto;padding:24px;border:1px solid #e4e4e7;border-radius:16px;">
        <h2 style="margin:0 0 8px;color:#18181b;">Bayniks Logistics Verification</h2>
        <p style="margin:0 0 16px;color:#52525b;font-size:14px;">Enter this 6-digit code to verify your account:</p>
        <div style="font-size:32px;font-weight:800;letter-spacing:6px;color:#ff5722;background:#fff7ed;border:1px solid #fed7aa;padding:16px;text-align:center;border-radius:12px;">
          ${otp}
        </div>
        <p style="margin:16px 0 0;color:#71717a;font-size:12px;">This code expires in 5 minutes. Never share it with anyone.</p>
      </div>
    `.trim();

    if (isTestOrUnconfigured) {
      mockSentEmailOtps.push({ to: cleanEmail, otp, timestamp: Date.now() });
      console.log(`[Resend Test/Dev Email] To: ${cleanEmail} | OTP: ${otp}`);
      return true;
    }

    try {
      const response = await fetch(`${this.baseUrl}/emails`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: this.fromAddress,
          to: [cleanEmail],
          subject: 'Your Bayniks Logistics Verification Code',
          html,
          text,
        }),
      });

      if (!response.ok) {
        const errorText = await response.text();
        console.error(`[Resend Provider Error] Status: ${response.status} - ${errorText}`);
        return false;
      }

      return true;
    } catch (error) {
      console.error('[Resend Provider Network Error]', error);
      return false;
    }
  }

  /**
   * Sends a Rider KYC approval or rejection notification email via Resend.
   */
  async sendKycStatusEmail(
    toEmail: string,
    fullName: string,
    decision: 'approved' | 'rejected',
    rejectionReason?: string
  ): Promise<boolean> {
    const cleanEmail = toEmail.trim().toLowerCase();
    const isTestOrUnconfigured = process.env.NODE_ENV === 'test' || !this.apiKey;

    if (isTestOrUnconfigured) {
      mockSentKycEmails.push({
        to: cleanEmail,
        decision,
        ...(rejectionReason ? { rejectionReason } : {}),
        timestamp: Date.now(),
      });
      console.log(`[Resend Test/Dev KYC Email] To: ${cleanEmail} | Decision: ${decision}`);
      return true;
    }

    const isApproved = decision === 'approved';
    const subject = isApproved
      ? 'Your Bayniks Courier Account Has Been Approved'
      : 'Action Required: Bayniks Courier Document Verification';

    const reasonText = rejectionReason ? ` Reason: ${rejectionReason}` : '';
    const text = isApproved
      ? `Hello ${fullName}, your Bayniks Courier documents have been verified and approved. You can now log in and start accepting deliveries.`
      : `Hello ${fullName}, your Bayniks Courier document verification requires updates.${reasonText} Please open the Bayniks Courier app to re-upload your documents.`;

    const html = isApproved
      ? `
      <div style="font-family:system-ui,-apple-system,sans-serif;max-width:520px;margin:0 auto;padding:24px;border:1px solid #e4e4e7;border-radius:16px;">
        <h2 style="margin:0 0 8px;color:#18181b;">Bayniks Courier Approved</h2>
        <p style="margin:0 0 16px;color:#52525b;font-size:14px;">Hello ${fullName},</p>
        <p style="margin:0 0 16px;color:#18181b;font-size:14px;">We have verified all your documents and your Bayniks Courier account is now <strong>approved</strong>.</p>
        <p style="margin:0;color:#71717a;font-size:13px;">Open the Bayniks Courier app to go online and start accepting deliveries.</p>
      </div>`.trim()
      : `
      <div style="font-family:system-ui,-apple-system,sans-serif;max-width:520px;margin:0 auto;padding:24px;border:1px solid #e4e4e7;border-radius:16px;">
        <h2 style="margin:0 0 8px;color:#dc2626;">Document Verification Update</h2>
        <p style="margin:0 0 16px;color:#52525b;font-size:14px;">Hello ${fullName},</p>
        <p style="margin:0 0 12px;color:#18181b;font-size:14px;">We reviewed your Bayniks Courier documents and need a correction before we can approve your account.</p>
        ${rejectionReason ? `<div style="padding:12px 16px;border-radius:12px;background:#fef2f2;border:1px solid #fecaca;color:#991b1b;font-size:13px;margin-bottom:16px;"><strong>Reason:</strong> ${rejectionReason}</div>` : ''}
        <p style="margin:0;color:#71717a;font-size:13px;">Open the Bayniks Courier app to re-upload your documents for verification.</p>
      </div>`.trim();

    try {
      const response = await fetch(`${this.baseUrl}/emails`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: this.fromAddress,
          to: [cleanEmail],
          subject,
          html,
          text,
        }),
      });

      if (!response.ok) {
        const errorText = await response.text();
        console.error(`[Resend KYC Email Error] Status: ${response.status} - ${errorText}`);
        return false;
      }

      return true;
    } catch (error) {
      console.error('[Resend KYC Email Network Error]', error);
      return false;
    }
  }
}

export const emailProvider = new EmailProvider();

