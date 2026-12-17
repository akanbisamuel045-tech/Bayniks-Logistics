import crypto from 'crypto';
import fs from 'fs/promises';
import path from 'path';
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import { UploadedAsset } from '../models';

dotenv.config();

export const ALLOWED_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
] as const;

export const ALLOWED_IMAGE_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

export type AllowedMimeType = (typeof ALLOWED_MIME_TYPES)[number];
export const MAX_DOCUMENT_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_IMAGE_UPLOAD_SIZE_BYTES = 500 * 1024; // 500 KB strict cap for Stage R5

export interface UploadOptions {
  buffer?: Buffer;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  folder?: string;
  publicOrigin?: string;
}

export interface UploadResult {
  url: string;
  key: string;
  mimeType: string;
  sizeBytes: number;
  provider: 's3' | 'r2' | 'cloudinary' | 'local';
}

function hmacSha256(key: string | Buffer, data: string): Buffer {
  return crypto.createHmac('sha256', key).update(data, 'utf8').digest();
}

function sha256Hex(data: Buffer | string): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

export class StorageProvider {
  /**
   * Validates document MIME type and file size limits.
   */
  validateDocument(mimeType: string, sizeBytes: number, maxSizeBytes = MAX_DOCUMENT_SIZE_BYTES): void {
    if (!ALLOWED_MIME_TYPES.includes(mimeType as AllowedMimeType)) {
      const error: any = new Error(
        `Invalid file type '${mimeType}'. Allowed formats: ${ALLOWED_MIME_TYPES.join(', ')}`
      );
      error.statusCode = 400;
      error.code = 'INVALID_MIME_TYPE';
      throw error;
    }

    if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) {
      const error: any = new Error('Uploaded file is empty');
      error.statusCode = 400;
      error.code = 'EMPTY_FILE';
      throw error;
    }

    if (sizeBytes > maxSizeBytes) {
      const limitLabel =
        maxSizeBytes === MAX_IMAGE_UPLOAD_SIZE_BYTES
          ? '500KB'
          : `${(maxSizeBytes / (1024 * 1024)).toFixed(1)}MB`;
      const error: any = new Error(
        `File size (${Math.round(sizeBytes / 1024)}KB) exceeds ${limitLabel} limit`
      );
      error.statusCode = 400;
      error.code = 'FILE_TOO_LARGE';
      throw error;
    }
  }

  /**
   * Validates compressed image uploads (<500KB JPEG/PNG/WebP) and stores via cloud or local disk.
   */
  async uploadCompressedImage(params: {
    buffer?: Buffer;
    imageBase64OrDataUrl?: string;
    filename?: string;
    mimeType?: string;
    folder?: string;
    publicOrigin?: string;
  }): Promise<UploadResult> {
    let buffer = params.buffer;
    let resolvedMime = params.mimeType || 'image/jpeg';

    if (!buffer && params.imageBase64OrDataUrl) {
      const dataUrlMatch = /^data:([^;]+);base64,(.+)$/s.exec(params.imageBase64OrDataUrl.trim());
      if (dataUrlMatch) {
        resolvedMime = dataUrlMatch[1]!.toLowerCase();
        buffer = Buffer.from(dataUrlMatch[2]!, 'base64');
      } else {
        buffer = Buffer.from(params.imageBase64OrDataUrl.trim(), 'base64');
      }
    }

    if (!buffer || buffer.length === 0) {
      const err: any = new Error('No image buffer or base64 payload provided');
      err.statusCode = 400;
      err.code = 'MISSING_IMAGE_DATA';
      throw err;
    }

    if (!ALLOWED_IMAGE_MIME_TYPES.includes(resolvedMime as any)) {
      const err: any = new Error(
        `Invalid image MIME type '${resolvedMime}'. Allowed: ${ALLOWED_IMAGE_MIME_TYPES.join(', ')}`
      );
      err.statusCode = 400;
      err.code = 'INVALID_IMAGE_MIME_TYPE';
      throw err;
    }

    const ext =
      resolvedMime === 'image/png' ? 'png' : resolvedMime === 'image/webp' ? 'webp' : 'jpg';
    const filename = params.filename || `upload-${Date.now()}.${ext}`;

    return this.upload(
      {
        buffer,
        filename,
        mimeType: resolvedMime,
        sizeBytes: buffer.length,
        folder: params.folder || 'images',
        publicOrigin: params.publicOrigin,
      },
      MAX_IMAGE_UPLOAD_SIZE_BYTES
    );
  }

  /**
   * Uploads buffer to S3 / Cloudflare R2 / Cloudinary when configured, or local dev `/uploads` disk fallback.
   */
  async upload(
    options: UploadOptions,
    maxSizeBytes: number = MAX_DOCUMENT_SIZE_BYTES
  ): Promise<UploadResult> {
    const actualSize = options.buffer ? options.buffer.length : options.sizeBytes;
    this.validateDocument(options.mimeType, actualSize, maxSizeBytes);

    const safeFolder = (options.folder || 'documents').replace(/[^a-zA-Z0-9/_-]/g, '');
    const fileId = crypto.randomUUID();
    const sanitizedName = options.filename.replace(/[^a-zA-Z0-9.-]/g, '_');
    const key = `${safeFolder}/${fileId}-${sanitizedName}`;

    // 1. S3 / Cloudflare R2 via native SigV4 HTTP PUT (zero extra SDK bundle bloat)
    const s3Bucket = process.env.AWS_S3_BUCKET || process.env.R2_BUCKET;
    const s3AccessKey = process.env.AWS_ACCESS_KEY_ID || process.env.R2_ACCESS_KEY_ID;
    const s3SecretKey = process.env.AWS_SECRET_ACCESS_KEY || process.env.R2_SECRET_ACCESS_KEY;
    const isR2 = Boolean(process.env.R2_ENDPOINT || process.env.R2_BUCKET);
    const region = process.env.AWS_REGION || (isR2 ? 'auto' : 'us-east-1');

    if (s3Bucket && s3AccessKey && s3SecretKey && options.buffer && process.env.NODE_ENV !== 'test') {
      const endpointHost = process.env.R2_ENDPOINT
        ? new URL(process.env.R2_ENDPOINT).host
        : `${s3Bucket}.s3.${region}.amazonaws.com`;
      const pathPrefix = process.env.R2_ENDPOINT ? `/${s3Bucket}/${key}` : `/${key}`;
      const uploadUrl = `https://${endpointHost}${pathPrefix}`;
      const now = new Date();
      const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
      const dateStamp = amzDate.slice(0, 8);
      const payloadHash = sha256Hex(options.buffer);

      const canonicalHeaders = `host:${endpointHost}\nx-amz-content-sha256:${payloadHash}\nx-amz-date:${amzDate}\n`;
      const signedHeaders = 'host;x-amz-content-sha256;x-amz-date';
      const canonicalRequest = [
        'PUT',
        pathPrefix,
        '',
        canonicalHeaders,
        signedHeaders,
        payloadHash,
      ].join('\n');

      const scope = `${dateStamp}/${region}/s3/aws4_request`;
      const stringToSign = ['AWS4-HMAC-SHA256', amzDate, scope, sha256Hex(canonicalRequest)].join('\n');
      const kDate = hmacSha256(`AWS4${s3SecretKey}`, dateStamp);
      const kRegion = hmacSha256(kDate, region);
      const kService = hmacSha256(kRegion, 's3');
      const kSigning = hmacSha256(kService, 'aws4_request');
      const signature = crypto.createHmac('sha256', kSigning).update(stringToSign).digest('hex');

      const authHeader = `AWS4-HMAC-SHA256 Credential=${s3AccessKey}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;
      const putRes = await fetch(uploadUrl, {
        method: 'PUT',
        headers: {
          'Content-Type': options.mimeType,
          'x-amz-content-sha256': payloadHash,
          'x-amz-date': amzDate,
          Authorization: authHeader,
        },
        body: options.buffer as any,
      });

      if (!putRes.ok) {
        throw new Error(`Object storage PUT failed with status ${putRes.status}`);
      }

      const publicBase = process.env.R2_PUBLIC_URL || process.env.STORAGE_BASE_URL;
      const resolvedUrl = publicBase ? `${publicBase.replace(/\/$/, '')}/${key}` : uploadUrl;
      return {
        url: resolvedUrl,
        key,
        mimeType: options.mimeType,
        sizeBytes: actualSize,
        provider: isR2 ? 'r2' : 's3',
      };
    }

    // 2. Cloudinary Signed REST Upload
    const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
    const cloudKey = process.env.CLOUDINARY_API_KEY;
    const cloudSecret = process.env.CLOUDINARY_API_SECRET;
    if (cloudName && cloudKey && cloudSecret && options.buffer && process.env.NODE_ENV !== 'test') {
      const timestamp = Math.floor(Date.now() / 1000);
      const toSign = `folder=${safeFolder}&timestamp=${timestamp}${cloudSecret}`;
      const signature = crypto.createHash('sha1').update(toSign).digest('hex');
      const form = new FormData();
      form.append(
        'file',
        `data:${options.mimeType};base64,${options.buffer.toString('base64')}`
      );
      form.append('api_key', cloudKey);
      form.append('timestamp', String(timestamp));
      form.append('folder', safeFolder);
      form.append('signature', signature);

      const cldRes = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/image/upload`, {
        method: 'POST',
        body: form,
      });
      if (!cldRes.ok) {
        throw new Error(`Cloudinary upload failed with status ${cldRes.status}`);
      }
      const cldBody = (await cldRes.json()) as { secure_url?: string };
      if (!cldBody.secure_url) {
        throw new Error('Cloudinary did not return a secure_url');
      }
      return {
        url: cldBody.secure_url,
        key,
        mimeType: options.mimeType,
        sizeBytes: actualSize,
        provider: 'cloudinary',
      };
    }

    // 3. Local Development / Offline Disk Fallback (persisted to `<cwd>/uploads/<key>` & served at `/uploads/<key>`)
    if (process.env.NODE_ENV === 'production' && !process.env.ALLOW_LOCAL_STORAGE_FALLBACK) {
      const err: any = new Error(
        'Cloud object storage (S3/R2/Cloudinary) must be configured in production'
      );
      err.statusCode = 500;
      err.code = 'STORAGE_NOT_CONFIGURED';
      throw err;
    }

    if (options.buffer) {
      const uploadDir = path.resolve(process.cwd(), 'uploads');
      const fullPath = path.resolve(uploadDir, key);
      if (fullPath.startsWith(uploadDir)) {
        await fs.mkdir(path.dirname(fullPath), { recursive: true });
        await fs.writeFile(fullPath, options.buffer);
      }
    }

    const baseUrl = (
      process.env.STORAGE_BASE_URL ||
      options.publicOrigin ||
      'http://localhost:4000'
    ).replace(/\/$/, '');

    if (options.buffer && mongoose.connection.readyState === 1) {
      try {
        await UploadedAsset.create({
          key,
          filename: sanitizedName,
          mimeType: options.mimeType,
          sizeBytes: actualSize,
          data: options.buffer,
        });
      } catch {
        // Non-fatal fallback to disk
      }
    }

    return {
      url: `${baseUrl}/uploads/${key}`,
      key,
      mimeType: options.mimeType,
      sizeBytes: actualSize,
      provider: 'local',
    };
  }
}

export const storageProvider = new StorageProvider();
