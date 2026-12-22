import {
  paiseToRupees,
  type Allergen,
  type DishSummaryDto,
  type RestaurantSummaryDto,
  type SupportedCity,
  type VegType,
} from '@twiggy/shared';

export interface RestaurantDbFields {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  lat: number;
  lng: number;
  rating: number;
  openHours: string;
  isOpen: boolean;
  priceBand: number;
  // `description` is intentionally NOT selected or exposed in AI-facing DTOs.
}

export interface DishDbFields {
  id: string;
  restaurantId: string;
  name: string;
  vegType: string;
  jainFriendly: boolean;
  spiceLevel: number;
  allergens: string[];
  pricePaise: number;
  prepMinutes: number;
  rating: number;
}

export const SAFE_RESTAURANT_SELECT = {
  id: true,
  name: true,
  city: true,
  cuisine: true,
  lat: true,
  lng: true,
  rating: true,
  openHours: true,
  isOpen: true,
  priceBand: true,
} as const;

export function toRestaurantSummaryDto(
  restaurant: RestaurantDbFields,
  distanceKm: number,
  estimatedTravelMinutes: number,
): RestaurantSummaryDto {
  return {
    id: restaurant.id,
    name: restaurant.name,
    city: restaurant.city as SupportedCity,
    cuisine: restaurant.cuisine,
    rating: restaurant.rating,
    openHours: restaurant.openHours,
    isOpen: restaurant.isOpen,
    priceBand: restaurant.priceBand,
    distanceKm,
    estimatedTravelMinutes,
    simulatedEta: true,
  };
}

export function toDishSummaryDto(dish: DishDbFields, travelMinutes: number): DishSummaryDto {
  return {
    id: dish.id,
    restaurantId: dish.restaurantId,
    name: dish.name,
    vegType: dish.vegType as VegType,
    jainFriendly: dish.jainFriendly,
    spiceLevel: dish.spiceLevel,
    allergens: dish.allergens as Allergen[],
    pricePaise: dish.pricePaise,
    priceRupees: paiseToRupees(dish.pricePaise),
    prepMinutes: dish.prepMinutes,
    rating: dish.rating,
    etaMinutes: dish.prepMinutes + travelMinutes,
  };
}
