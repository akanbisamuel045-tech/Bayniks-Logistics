import mongoose, { Schema, Document, Model, Types } from 'mongoose';

export type AdminAuditTargetType =
  | 'order'
  | 'rider'
  | 'customer'
  | 'wallet'
  | 'payout'
  | 'config'
  | 'dispute'
  | 'staff';

export interface IAdminAuditLog extends Document {
  actorId: Types.ObjectId | null;
  actorName: string;
  actorRole: string;
  action: string;
  targetType: AdminAuditTargetType;
  targetId: string;
  summary: string;
  metadata?: Record<string, unknown>;
  createdAt: Date;
}

const AdminAuditLogSchema = new Schema<IAdminAuditLog>(
  {
    actorId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    actorName: {
      type: String,
      required: true,
      trim: true,
    },
    actorRole: {
      type: String,
      required: true,
      trim: true,
    },
    action: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    targetType: {
      type: String,
      enum: ['order', 'rider', 'customer', 'wallet', 'payout', 'config', 'dispute', 'staff'],
      required: true,
      index: true,
    },
    targetId: {
      type: String,
      required: true,
      trim: true,
    },
    summary: {
      type: String,
      required: true,
      trim: true,
      maxlength: 500,
    },
    metadata: {
      type: Schema.Types.Mixed,
      default: undefined,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
  }
);

AdminAuditLogSchema.index({ createdAt: -1 });

export const AdminAuditLog: Model<IAdminAuditLog> =
  (mongoose.models.AdminAuditLog as Model<IAdminAuditLog>) ||
  mongoose.model<IAdminAuditLog>('AdminAuditLog', AdminAuditLogSchema);

