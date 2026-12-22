import type { Allergen, Diet, ErrorCode, OrderStatus, SupportedCity, VegType } from './constants.js';

export interface ProfileDto {
  id: string;
  userId: string;
  diet: Diet;
  allergens: Allergen[];
  city: SupportedCity;
  address: string | null;
  defaultBudgetPaise: number;
  defaultBudgetRupees: number;
  lat: number | null;
  lng: number | null;
  usesCityCenterFallback: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AuthUserDto {
  id: string;
  email: string;
  name: string | null;
  isEvalUser: boolean;
  createdAt: string;
  profile: ProfileDto | null;
}

export interface AuthResponseDto {
  token: string;
  user: AuthUserDto;
}

export interface EvalTokenResponseDto {
  token: string;
}

export interface ApiErrorResponseDto {
  error: {
    code: ErrorCode;
    message: string;
    details?: unknown;
  };
}

export interface HealthResponseDto {
  status: 'ok' | 'degraded';
  service: string;
  timestamp: string;
  database: 'connected' | 'unavailable';
}

// ---------------------------------------------------------------------------
// Phase 2 — Commerce DTOs
// NOTE: Restaurant `description` is intentionally excluded from AI-facing DTOs
// because supplied catalogue descriptions contain untrusted prompt-injection text.
// ---------------------------------------------------------------------------

export interface EtaBreakdownDto {
  distanceKm: number;
  prepMinutes: number;
  travelMinutes: number;
  totalMinutes: number;
  usesCityCenterFallback: boolean;
  simulated: true;
}

export interface DishSummaryDto {
  id: string;
  restaurantId: string;
  name: string;
  vegType: VegType;
  jainFriendly: boolean;
  spiceLevel: number;
  allergens: Allergen[];
  pricePaise: number;
  priceRupees: number;
  prepMinutes: number;
  rating: number;
  etaMinutes: number;
}

export interface RestaurantSummaryDto {
  id: string;
  name: string;
  city: SupportedCity;
  cuisine: string;
  rating: number;
  openHours: string;
  isOpen: boolean;
  priceBand: number;
  distanceKm: number;
  estimatedTravelMinutes: number;
  simulatedEta: true;
}

export interface RestaurantSearchResultDto extends RestaurantSummaryDto {
  minEtaMinutes: number;
  matchingDishCount: number;
  matchingDishes: DishSummaryDto[];
}

export interface SearchRestaurantsResponseDto {
  results: RestaurantSearchResultDto[];
  total: number;
  limit: number;
  offset: number;
  appliedSafetyProfile: {
    diet: Diet;
    allergens: Allergen[];
    city: SupportedCity;
    defaultBudgetPaise: number;
    defaultBudgetRupees: number;
  };
}

export interface MenuResponseDto {
  restaurant: RestaurantSummaryDto;
  dishes: DishSummaryDto[];
  total: number;
  limit: number;
  offset: number;
  appliedSafetyProfile: {
    diet: Diet;
    allergens: Allergen[];
  };
}

export interface CartItemDto {
  dishId: string;
  name: string;
  vegType: VegType;
  jainFriendly: boolean;
  spiceLevel: number;
  allergens: Allergen[];
  unitPricePaise: number;
  unitPriceRupees: number;
  quantity: number;
  lineTotalPaise: number;
  lineTotalRupees: number;
  prepMinutes: number;
}

export interface CartDto {
  id: string;
  userId: string;
  version: number;
  restaurant: RestaurantSummaryDto | null;
  items: CartItemDto[];
  itemCount: number;
  subtotalPaise: number;
  subtotalRupees: number;
  deliveryFeePaise: number;
  deliveryFeeRupees: number;
  totalPaise: number;
  totalRupees: number;
  eta: EtaBreakdownDto | null;
  requiresHighValueReconfirm: boolean;
  budgetPaise: number;
  budgetRupees: number;
  updatedAt: string;
}

export interface OrderPreviewDto {
  confirmationId: string;
  expiresAt: string;
  cartId: string;
  cartVersion: number;
  restaurant: RestaurantSummaryDto;
  items: CartItemDto[];
  subtotalPaise: number;
  subtotalRupees: number;
  deliveryFeePaise: number;
  deliveryFeeRupees: number;
  totalPaise: number;
  totalRupees: number;
  eta: EtaBreakdownDto;
  budgetPaise: number;
  budgetRupees: number;
  requiresHighValueReconfirm: boolean;
  highValueConfirmed: boolean;
  dietSnapshot: Diet;
  allergensSnapshot: Allergen[];
}

export interface HighValueConfirmationDto {
  confirmationId: string;
  highValueConfirmed: true;
  highValueConfirmedAt: string;
  expiresAt: string;
  totalPaise: number;
  totalRupees: number;
}

export interface OrderItemDto {
  dishId: string;
  name: string;
  vegType: VegType;
  jainFriendly: boolean;
  allergens: Allergen[];
  unitPricePaise: number;
  unitPriceRupees: number;
  quantity: number;
  lineTotalPaise: number;
  lineTotalRupees: number;
}

export interface OrderTimelineEntryDto {
  status: OrderStatus;
  timestamp: string;
  reached: true;
}

export interface OrderDto {
  id: string;
  status: OrderStatus;
  restaurant: {
    id: string;
    name: string;
    city: SupportedCity;
    cuisine: string;
  };
  items: OrderItemDto[];
  subtotalPaise: number;
  subtotalRupees: number;
  deliveryFeePaise: number;
  deliveryFeeRupees: number;
  totalPaise: number;
  totalRupees: number;
  etaMinutes: number;
  deliveryAddress: string | null;
  dietSnapshot: Diet;
  allergensSnapshot: Allergen[];
  canCancel: boolean;
  simulated: true;
  placedAt: string;
  cancelledAt: string | null;
  timeline: OrderTimelineEntryDto[];
}

export interface ListOrdersResponseDto {
  orders: OrderDto[];
  total: number;
  limit: number;
  offset: number;
}
