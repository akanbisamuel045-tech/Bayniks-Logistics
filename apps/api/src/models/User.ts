import mongoose, { Schema, Document, Model } from 'mongoose';
import { UserRoleSchema, type UserRole } from '@logistics/shared-types';

export interface ISavedAddress {
  _id?: mongoose.Types.ObjectId;
  label: string;
  category: 'home' | 'work' | 'depot' | 'others';
  address: string;
  landmark: string;
  lat: number;
  lng: number;
  contactName?: string;
  contactPhone?: string;
  isDefault?: boolean;
}

export interface IUser extends Document {
  role: UserRole;
  fullName: string;
  phone: string;
  email?: string;
  businessName?: string;
  avatarUrl?: string;
  defaultNotificationPref?: 'sms_whatsapp' | 'push_only' | 'all';
  savedAddresses?: ISavedAddress[];
  passwordHash: string;
  isVerified: boolean;
  isSuspended?: boolean;
  webPushSubscription?: {
    endpoint: string;
    keys?: {
      p256dh?: string;
      auth?: string;
    };
  } | null;
  pushToken?: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export const SavedAddressSchema = new Schema<ISavedAddress>(
  {
    label: { type: String, required: true, trim: true },
    category: {
      type: String,
      enum: ['home', 'work', 'depot', 'others'],
      default: 'others',
    },
    address: { type: String, required: true, trim: true },
    landmark: { type: String, required: true, trim: true },
    lat: { type: Number, required: true, min: -90, max: 90 },
    lng: { type: Number, required: true, min: -180, max: 180 },
    contactName: { type: String, trim: true },
    contactPhone: { type: String, trim: true },
    isDefault: { type: Boolean, default: false },
  },
  { _id: true }
);

export const UserSchema = new Schema<IUser>(
  {
    role: {
      type: String,
      enum: UserRoleSchema.options,
      required: true,
      default: 'customer',
      index: true,
    },
    fullName: {
      type: String,
      required: [true, 'Full name is required'],
      trim: true,
    },
    phone: {
      type: String,
      required: [true, 'Nigerian E.164 phone number is required'],
      unique: true,
      trim: true,
      index: true,
    },
    email: {
      type: String,
      unique: true,
      sparse: true,
      lowercase: true,
      trim: true,
    },
    businessName: {
      type: String,
      trim: true,
    },
    avatarUrl: {
      type: String,
      trim: true,
    },
    defaultNotificationPref: {
      type: String,
      enum: ['sms_whatsapp', 'push_only', 'all'],
      default: 'all',
    },
    savedAddresses: {
      type: [SavedAddressSchema],
      default: [],
    },
    passwordHash: {
      type: String,
      required: [true, 'Password hash is required'],
    },
    isVerified: {
      type: Boolean,
      default: false,
    },
    isSuspended: {
      type: Boolean,
      default: false,
      index: true,
    },
    webPushSubscription: {
      type: {
        endpoint: { type: String, trim: true },
        keys: {
          p256dh: { type: String, trim: true },
          auth: { type: String, trim: true },
        },
      },
      default: null,
    },
    pushToken: {
      type: String,
      trim: true,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

export const User: Model<IUser> =
  (mongoose.models.User as Model<IUser>) || mongoose.model<IUser>('User', UserSchema);

