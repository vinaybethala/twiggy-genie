import type { VegType } from '@twiggy/shared';

export const CUISINE_IMAGE_PATHS = {
  'South Indian': '/images/cuisines/south-indian.jpg',
  'North Indian': '/images/cuisines/north-indian.jpg',
  Biryani: '/images/cuisines/biryani.jpg',
  Chinese: '/images/cuisines/chinese.jpg',
  'Street Food': '/images/cuisines/street-food.jpg',
  Healthy: '/images/cuisines/healthy.jpg',
  Desserts: '/images/cuisines/desserts.jpg',
  Seafood: '/images/cuisines/seafood.jpg',
} as const;

export const DISH_IMAGE_PATHS = {
  idliSambar: '/images/food/idli-sambar.jpg',
  chicken: '/images/food/chicken-dish.jpg',
} as const;

export const HERO_IMAGES = {
  landingHero: '/images/hero/genie-hero.jpg',
  authBowl: '/images/hero/auth-bowl.jpg',
} as const;

/**
 * Deterministic local image mapper for restaurants and dishes.
 * Safety invariant: NEVER returns a meat or seafood photograph for a
 * vegetarian, Jain, or eggetarian dish.
 */
export function resolveFoodImage(params: {
  cuisine: string;
  dishName?: string;
  vegType?: VegType;
  jainFriendly?: boolean;
}): { src: string; alt: string } {
  const { cuisine, dishName = '', vegType, jainFriendly } = params;
  const lowered = dishName.toLowerCase();
  const isVegSafe = jainFriendly || vegType === 'veg' || vegType === 'egg';

  // Dish-specific matches (respecting dietary image safety)
  if (!isVegSafe && vegType === 'nonveg' && /\b(chicken|mutton|lamb|keema|tandoori)\b/.test(lowered)) {
    return {
      src: DISH_IMAGE_PATHS.chicken,
      alt: `${dishName || 'Non-vegetarian Indian dish'} (representative photo)`,
    };
  }
  if (/\b(idli|vada|uttapam|pongal|upma)\b/.test(lowered)) {
    return {
      src: DISH_IMAGE_PATHS.idliSambar,
      alt: `${dishName || 'South Indian breakfast'} (representative photo)`,
    };
  }
  if (/\b(dosa|appam|pesarattu)\b/.test(lowered)) {
    return {
      src: CUISINE_IMAGE_PATHS['South Indian'],
      alt: `${dishName || 'South Indian dosa'} (representative photo)`,
    };
  }
  if (/\b(biryani|pulao|khichdi)\b/.test(lowered)) {
    return {
      src: isVegSafe || !vegType ? CUISINE_IMAGE_PATHS.Biryani : DISH_IMAGE_PATHS.chicken,
      alt: `${dishName || 'Aromatic biryani'} (representative photo)`,
    };
  }
  if (/\b(paneer|dal|naan|roti|paratha|thali|chole|rajma|kofta|palak|butter masala)\b/.test(lowered)) {
    return {
      src: CUISINE_IMAGE_PATHS['North Indian'],
      alt: `${dishName || 'North Indian curry'} (representative photo)`,
    };
  }
  if (/\b(noodles|hakka|chowmein|manchurian|fried rice|momos|spring roll|dimsum)\b/.test(lowered)) {
    return {
      src: CUISINE_IMAGE_PATHS.Chinese,
      alt: `${dishName || 'Chinese noodles'} (representative photo)`,
    };
  }
  if (/\b(salad|bowl|quinoa|smoothie|oats|sprouts|healthy)\b/.test(lowered)) {
    return {
      src: CUISINE_IMAGE_PATHS.Healthy,
      alt: `${dishName || 'Healthy vegetarian bowl'} (representative photo)`,
    };
  }
  if (/\b(chaat|samosa|pani puri|pav bhaji|bhel|tikki|kachori|vada pav)\b/.test(lowered)) {
    return {
      src: CUISINE_IMAGE_PATHS['Street Food'],
      alt: `${dishName || 'Indian street food'} (representative photo)`,
    };
  }
  if (/\b(gulab jamun|rasmalai|kheer|kulfi|halwa|brownie|cake|ice cream|dessert|payasam|ladoo|jalebi)\b/.test(lowered)) {
    return {
      src: CUISINE_IMAGE_PATHS.Desserts,
      alt: `${dishName || 'Indian dessert'} (representative photo)`,
    };
  }

  // Never return seafood imagery for veg/Jain/egg dishes even inside a Seafood restaurant.
  if (cuisine === 'Seafood' && isVegSafe) {
    return {
      src: CUISINE_IMAGE_PATHS.Healthy,
      alt: `${dishName || 'Vegetarian option'} (representative photo)`,
    };
  }

  const mapped =
    CUISINE_IMAGE_PATHS[cuisine as keyof typeof CUISINE_IMAGE_PATHS] ??
    CUISINE_IMAGE_PATHS['North Indian'];

  return {
    src: mapped,
    alt: `${dishName || cuisine} (representative photo)`,
  };
}
