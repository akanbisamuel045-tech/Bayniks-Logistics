import { Router, Request, Response, NextFunction } from 'express';
import mongoose from 'mongoose';
import { requireAuth } from '../middleware/auth.middleware';
import { storageProvider } from '../providers/storage.provider';
import { UploadedAsset } from '../models';

export const uploadRouter = Router();

/**
 * Extracts a single file field from a multipart/form-data request buffer without extra dependencies.
 */
function parseSimpleMultipartFile(
  rawBuffer: Buffer,
  contentType: string
): { buffer: Buffer; filename: string; mimeType: string; folder?: string } | null {
  const boundaryMatch = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(contentType);
  if (!boundaryMatch) return null;
  const boundary = `--${(boundaryMatch[1] || boundaryMatch[2] || '').trim()}`;
  const rawStr = rawBuffer.toString('latin1');
  const parts = rawStr.split(boundary);

  let foundFile: { buffer: Buffer; filename: string; mimeType: string } | null = null;
  let folder: string | undefined;

  for (const part of parts) {
    if (!part || part === '--\r\n' || part === '--') continue;
    const headerEnd = part.indexOf('\r\n\r\n');
    if (headerEnd === -1) continue;
    const headerBlock = part.slice(0, headerEnd);
    let bodySlice = part.slice(headerEnd + 4);
    if (bodySlice.endsWith('\r\n')) {
      bodySlice = bodySlice.slice(0, -2);
    }

    const nameMatch = /name="([^"]+)"/i.exec(headerBlock);
    const filenameMatch = /filename="([^"]+)"/i.exec(headerBlock);
    const mimeMatch = /Content-Type:\s*([^\r\n;]+)/i.exec(headerBlock);

    if (filenameMatch) {
      foundFile = {
        buffer: Buffer.from(bodySlice, 'latin1'),
        filename: filenameMatch[1] || 'upload.jpg',
        mimeType: (mimeMatch?.[1] || 'image/jpeg').trim().toLowerCase(),
      };
    } else if (nameMatch?.[1] === 'folder') {
      folder = Buffer.from(bodySlice, 'latin1').toString('utf8').trim();
    }
  }

  return foundFile ? { ...foundFile, folder } : null;
}

/**
 * POST /api/v1/uploads/image
 * Protected: Uploads a compressed KYC document photo or POD photo (<500KB JPEG/PNG/WebP)
 * from either JSON `{ imageBase64 | dataUrl, filename?, mimeType?, folder? }` or multipart `file`.
 */
uploadRouter.post(
  '/image',
  requireAuth,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const publicOrigin = `${req.protocol}://${req.get('host') || 'localhost:4000'}`;
      const contentType = String(req.headers['content-type'] || '').toLowerCase();

      if (contentType.includes('multipart/form-data')) {
        const chunks: Buffer[] = [];
        let total = 0;
        const maxWireBytes = 750 * 1024;
        await new Promise<void>((resolve, reject) => {
          req.on('data', (chunk: Buffer) => {
            total += chunk.length;
            if (total > maxWireBytes) {
              const err: any = new Error('Multipart upload exceeds 500KB limit');
              err.statusCode = 400;
              err.code = 'FILE_TOO_LARGE';
              reject(err);
              req.destroy();
              return;
            }
            chunks.push(chunk);
          });
          req.on('end', () => resolve());
          req.on('error', reject);
        });

        const parsedFile = parseSimpleMultipartFile(Buffer.concat(chunks), contentType);
        if (!parsedFile) {
          res.status(400).json({ error: 'No multipart image file found', code: 'MISSING_FILE' });
          return;
        }

        const result = await storageProvider.uploadCompressedImage({
          buffer: parsedFile.buffer,
          filename: parsedFile.filename,
          mimeType: parsedFile.mimeType,
          folder: parsedFile.folder || (req.query.folder as string) || 'uploads',
          publicOrigin,
        });

        res.status(201).json({
          ok: true,
          ...result,
        });
        return;
      }

      const imageBase64OrDataUrl =
        typeof req.body?.imageBase64 === 'string'
          ? req.body.imageBase64
          : typeof req.body?.dataUrl === 'string'
          ? req.body.dataUrl
          : '';

      const result = await storageProvider.uploadCompressedImage({
        imageBase64OrDataUrl,
        filename: typeof req.body?.filename === 'string' ? req.body.filename : undefined,
        mimeType: typeof req.body?.mimeType === 'string' ? req.body.mimeType : undefined,
        folder: typeof req.body?.folder === 'string' ? req.body.folder : 'uploads',
        publicOrigin,
      });

      res.status(201).json({
        ok: true,
        ...result,
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * GET /api/v1/uploads/file/:id
 * Serves persisted MongoDB image assets (<500KB KYC / POD photos).
 */
uploadRouter.get(
  '/file/:id',
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const id = String(req.params.id || '');
      if (!mongoose.Types.ObjectId.isValid(id)) {
        res.status(404).json({ error: 'Asset not found' });
        return;
      }
      const asset = await UploadedAsset.findById(id).lean();
      if (!asset || !asset.data) {
        res.status(404).json({ error: 'Asset not found' });
        return;
      }
      const buf = Buffer.isBuffer(asset.data)
        ? asset.data
        : Buffer.from((asset.data as any).buffer || asset.data);
      res.setHeader('Content-Type', asset.mimeType || 'image/jpeg');
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      res.status(200).send(buf);
    } catch (error) {
      next(error);
    }
  }
);

