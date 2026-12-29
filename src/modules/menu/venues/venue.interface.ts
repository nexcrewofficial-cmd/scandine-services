import { OperatingMode, SubscriptionTier, SubscriptionStatus } from './venue.enum.js';

export * from './venue.enum.js';

export interface IVenueAddress {
  street: string;
  city: string;
  state: string;
  zipCode: string;
  country: string;
}

export interface IVenueCoordinates {
  type: 'Point';
  coordinates: [number, number]; // [Longitude, Latitude]
}

export interface IBusinessHours {
  day: 'MON' | 'TUE' | 'WED' | 'THU' | 'FRI' | 'SAT' | 'SUN';
  openTime: string;
  closeTime: string;
  isClosed: boolean;
}

export interface IFeatureFlags {
  hasScanToOrder: boolean;
  hasWaiterApp: boolean;
  hasKDS: boolean;
  hasPOSIntegration: boolean;
  hasMiniPOS: boolean;
  hasPromos: boolean;
  hasInventory: boolean;
  hasCallWaiter: boolean;
}

export interface IVenueHeroBanner {
  title?: string;
  subtitle?: string;
  imageUrl?: string;
  ctaLabel?: string;
  showCallWaiter?: boolean;
}

export interface IVenueSettings {
  taxRate: number;
  currency: string;
  autoAcceptOrders: boolean;
  allowCashPayments: boolean;
  geofenceRadiusMeters?: number;
}

export interface IVenue {
  _id?: string;
  name: string;
  slug: string;
  description?: string;
  logoUrl?: string;
  bannerUrl?: string;
  heroBanner?: IVenueHeroBanner;
  address?: IVenueAddress;
  coordinates?: IVenueCoordinates;
  contactPhone?: string;
  contactEmail?: string;
  websiteUrl?: string;
  timezone: string;
  businessHours?: IBusinessHours[];
  operatingMode: OperatingMode;
  featureFlags: IFeatureFlags;
  subscriptionTier: SubscriptionTier;
  subscriptionStatus: SubscriptionStatus;
  settings: IVenueSettings;
  isActive: boolean;
  isDelete: boolean;
  createdAt?: Date;
  updatedAt?: Date;
  deletedAt?: Date | null;
}
