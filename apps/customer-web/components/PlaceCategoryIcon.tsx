'use client';

import React from 'react';
import {
  BedDouble,
  Building2,
  Fuel,
  GraduationCap,
  Landmark,
  MapPin,
  Pill,
  Plane,
  PlusSquare,
  ShoppingBag,
  Store,
  Utensils,
} from 'lucide-react';
import type { PlaceCategory } from '@logistics/shared-types';
import { inferCustomerPlaceCategory } from '../lib/locationSearch';

export interface PlaceCategoryIconProps {
  category?: PlaceCategory;
  text?: string;
  className?: string;
}

export function getCategoryBadgeLabel(category?: PlaceCategory): string | null {
  switch (category) {
    case 'office':
      return 'Office';
    case 'store':
      return 'Store';
    case 'hospital':
      return 'Hospital';
    case 'hotel':
      return 'Hotel';
    case 'restaurant':
      return 'Restaurant';
    case 'bank':
      return 'Bank';
    case 'pharmacy':
      return 'Pharmacy';
    case 'mall':
      return 'Mall';
    case 'fuel':
      return 'Fuel';
    case 'school':
      return 'School';
    case 'airport':
      return 'Airport';
    default:
      return null;
  }
}

export function PlaceCategoryIcon({
  category,
  text = '',
  className = 'w-[18px] h-[18px] text-[#FF5722]',
}: PlaceCategoryIconProps) {
  const resolved = category || inferCustomerPlaceCategory(text);
  switch (resolved) {
    case 'office':
      return <Building2 className={className} />;
    case 'store':
      return <Store className={className} />;
    case 'hospital':
      return <PlusSquare className={className} />;
    case 'hotel':
      return <BedDouble className={className} />;
    case 'restaurant':
      return <Utensils className={className} />;
    case 'bank':
      return <Landmark className={className} />;
    case 'pharmacy':
      return <Pill className={className} />;
    case 'mall':
      return <ShoppingBag className={className} />;
    case 'fuel':
      return <Fuel className={className} />;
    case 'school':
      return <GraduationCap className={className} />;
    case 'airport':
      return <Plane className={className} />;
    default:
      return <MapPin className={className} />;
  }
}

