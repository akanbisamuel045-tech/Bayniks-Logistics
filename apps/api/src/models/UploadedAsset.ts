import mongoose, { Schema, Document, Model } from 'mongoose';

export interface IUploadedAsset extends Document {
  key: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  data: Buffer;
  createdAt: Date;
  updatedAt: Date;
}

const UploadedAssetSchema = new Schema<IUploadedAsset>(
  {
    key: { type: String, required: true, index: true },
    filename: { type: String, required: true },
    mimeType: { type: String, required: true },
    sizeBytes: { type: Number, required: true },
    data: { type: Buffer, required: true },
  },
  { timestamps: true }
);

export const UploadedAsset: Model<IUploadedAsset> =
  (mongoose.models.UploadedAsset as Model<IUploadedAsset>) ||
  mongoose.model<IUploadedAsset>('UploadedAsset', UploadedAssetSchema);

