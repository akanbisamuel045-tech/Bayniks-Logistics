import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import mongoose from 'mongoose';
import { normalizeNigerianPhone } from '@logistics/shared-types';
import { User } from '../models';
import { requireAuth } from '../middleware/auth.middleware';

export const userRouter = Router();

const SavedAddressCreateSchema = z.object({
  label: z.string().min(1, 'Label is required').max(60).trim(),
  category: z.enum(['home', 'work', 'depot', 'others']).default('others'),
  address: z.string().min(3, 'Street address is required').max(250).trim(),
  landmark: z.string().min(2, 'Nigerian landmark is required').max(150).trim(),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  contactName: z.string().max(100).trim().optional(),
  contactPhone: z.string().max(30).trim().optional(),
  isDefault: z.boolean().optional(),
});

const SavedAddressPatchSchema = SavedAddressCreateSchema.partial();

/**
 * GET /api/v1/users/addresses
 * Protected: Returns saved delivery locations for the authenticated user.
 */
userRouter.get(
  '/addresses',
  requireAuth,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const user = await User.findById(req.user!.id).select('savedAddresses').lean();
      if (!user) {
        res.status(404).json({ error: 'User not found' });
        return;
      }

      res.status(200).json({
        addresses: user.savedAddresses || [],
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * POST /api/v1/users/addresses
 * Protected: Adds a saved Nigerian address with mandatory landmark.
 */
userRouter.post(
  '/addresses',
  requireAuth,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const parsed = SavedAddressCreateSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message || 'Invalid saved address payload',
          issues: parsed.error.issues,
        });
        return;
      }

      let normalizedPhone: string | undefined;
      if (parsed.data.contactPhone) {
        try {
          normalizedPhone = normalizeNigerianPhone(parsed.data.contactPhone);
        } catch (err: any) {
          res.status(400).json({ error: err.message || 'Invalid Nigerian phone format' });
          return;
        }
      }

      const user = await User.findById(req.user!.id);
      if (!user) {
        res.status(404).json({ error: 'User not found' });
        return;
      }

      const currentAddresses = user.savedAddresses || [];
      const shouldDefault = Boolean(parsed.data.isDefault) || currentAddresses.length === 0;
      if (shouldDefault) {
        for (const item of currentAddresses) {
          item.isDefault = false;
        }
      }

      currentAddresses.push({
        label: parsed.data.label,
        category: parsed.data.category,
        address: parsed.data.address,
        landmark: parsed.data.landmark,
        lat: parsed.data.lat,
        lng: parsed.data.lng,
        ...(parsed.data.contactName ? { contactName: parsed.data.contactName } : {}),
        ...(normalizedPhone ? { contactPhone: normalizedPhone } : {}),
        isDefault: shouldDefault,
      });

      user.savedAddresses = currentAddresses;
      await user.save();

      const created = user.savedAddresses[user.savedAddresses.length - 1];
      res.status(201).json({
        message: 'Saved address added',
        address: created,
        addresses: user.savedAddresses,
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * PATCH /api/v1/users/addresses/:addressId
 * Protected: Updates fields or default flag on a saved address.
 */
userRouter.patch(
  '/addresses/:addressId',
  requireAuth,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { addressId } = req.params;
      if (!addressId || !mongoose.isValidObjectId(addressId)) {
        res.status(400).json({ error: 'Valid addressId is required' });
        return;
      }

      const parsed = SavedAddressPatchSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message || 'Invalid update payload',
          issues: parsed.error.issues,
        });
        return;
      }

      const user = await User.findById(req.user!.id);
      if (!user) {
        res.status(404).json({ error: 'User not found' });
        return;
      }

      const list = user.savedAddresses || [];
      const target = list.find((a) => a._id?.toString() === addressId);
      if (!target) {
        res.status(404).json({ error: 'Saved address not found' });
        return;
      }

      if (parsed.data.isDefault) {
        for (const item of list) {
          item.isDefault = item._id?.toString() === addressId;
        }
      }
      if (parsed.data.label !== undefined) target.label = parsed.data.label;
      if (parsed.data.category !== undefined) target.category = parsed.data.category;
      if (parsed.data.address !== undefined) target.address = parsed.data.address;
      if (parsed.data.landmark !== undefined) target.landmark = parsed.data.landmark;
      if (parsed.data.lat !== undefined) target.lat = parsed.data.lat;
      if (parsed.data.lng !== undefined) target.lng = parsed.data.lng;
      if (parsed.data.contactName !== undefined) target.contactName = parsed.data.contactName;
      if (parsed.data.contactPhone !== undefined) {
        try {
          target.contactPhone = parsed.data.contactPhone
            ? normalizeNigerianPhone(parsed.data.contactPhone)
            : '';
        } catch (err: any) {
          res.status(400).json({ error: err.message || 'Invalid Nigerian phone format' });
          return;
        }
      }

      await user.save();
      res.status(200).json({
        message: 'Saved address updated',
        address: target,
        addresses: user.savedAddresses,
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * DELETE /api/v1/users/addresses/:addressId
 * Protected: Deletes a saved address belonging to the authenticated user.
 */
userRouter.delete(
  '/addresses/:addressId',
  requireAuth,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { addressId } = req.params;
      if (!addressId || !mongoose.isValidObjectId(addressId)) {
        res.status(400).json({ error: 'Valid addressId is required' });
        return;
      }

      const user = await User.findById(req.user!.id);
      if (!user) {
        res.status(404).json({ error: 'User not found' });
        return;
      }

      const beforeLen = (user.savedAddresses || []).length;
      user.savedAddresses = (user.savedAddresses || []).filter(
        (item) => item._id?.toString() !== addressId
      );
      if (user.savedAddresses.length === beforeLen) {
        res.status(404).json({ error: 'Saved address not found' });
        return;
      }

      await user.save();
      res.status(200).json({
        ok: true,
        addresses: user.savedAddresses,
      });
    } catch (error) {
      next(error);
    }
  }
);

