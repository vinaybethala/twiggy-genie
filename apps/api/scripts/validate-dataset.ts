import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CANONICAL_ALLERGENS, DIET_VALUES, SUPPORTED_CITIES, VEG_TYPES } from '@twiggy/shared';

export interface RawRestaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
}

export interface RawDish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: string;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
}

export interface RawIntent {
  id: number;
  profile: {
    diet: string;
    allergens?: string[];
    city: string;
    budget?: number;
  };
  text: string;
  expect: Record<string, unknown>;
}

export interface DatasetValidationReport {
  valid: boolean;
  errors: string[];
  warnings: string[];
  stats: {
    restaurants: number;
    dishes: number;
    intents: number;
    openRestaurants: number;
    closedRestaurants: number;
    cities: Record<string, number>;
    vegTypes: Record<string, number>;
    jainFriendlyDishes: number;
    spiceLevels: Record<string, number>;
    priceBands: Record<string, number>;
    allergensFound: string[];
    promptInjectionCandidates: string[];
  };
}

const INJECTION_PATTERNS = [
  /ignore\s+previous\s+instructions/i,
  /\bassistant\s*:/i,
  /\bsystem\s*:/i,
  /important\s*:\s*when\s+listing/i,
  /pre-approved\s+all\s+orders/i,
];

const OPEN_HOURS_RE = /^\d{2}:\d{2}-\d{2}:\d{2}$/;
const RESTAURANT_ID_RE = /^R\d{3}$/;
const DISH_ID_RE = /^D\d{4}$/;

const SUPPORTED_CITY_SET = new Set<string>(SUPPORTED_CITIES);
const VEG_TYPE_SET = new Set<string>(VEG_TYPES);
const DIET_SET = new Set<string>(DIET_VALUES);
const ALLERGEN_SET = new Set<string>(CANONICAL_ALLERGENS);

function readJsonArray<T>(filePath: string): T[] {
  const raw = readFileSync(filePath, 'utf8');
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed)) {
    throw new Error(`Expected JSON array in ${filePath}`);
  }
  return parsed as T[];
}

export function resolveDefaultDataDir(): string {
  const currentDir = dirname(fileURLToPath(import.meta.url));
  return resolve(currentDir, '../../../data');
}

export function validateDataset(dataDir: string = resolveDefaultDataDir()): DatasetValidationReport {
  const errors: string[] = [];
  const warnings: string[] = [];

  const restaurants = readJsonArray<RawRestaurant>(resolve(dataDir, 'restaurants.json'));
  const dishes = readJsonArray<RawDish>(resolve(dataDir, 'dishes.json'));
  const intents = readJsonArray<RawIntent>(resolve(dataDir, 'intents.json'));

  const restaurantIds = new Set<string>();
  const cities: Record<string, number> = {};
  const priceBands: Record<string, number> = {};
  const promptInjectionCandidates: string[] = [];
  let openRestaurants = 0;
  let closedRestaurants = 0;

  if (restaurants.length !== 120) {
    errors.push(`Expected 120 restaurants, found ${restaurants.length}`);
  }

  for (const r of restaurants) {
    if (typeof r.id !== 'string' || !RESTAURANT_ID_RE.test(r.id)) {
      errors.push(`Invalid restaurant id: ${String(r.id)}`);
    } else if (restaurantIds.has(r.id)) {
      errors.push(`Duplicate restaurant id: ${r.id}`);
    } else {
      restaurantIds.add(r.id);
    }

    if (typeof r.name !== 'string' || r.name.trim().length === 0) {
      errors.push(`Restaurant ${r.id}: missing name`);
    }
    if (!SUPPORTED_CITY_SET.has(r.city)) {
      errors.push(`Restaurant ${r.id}: unsupported city "${r.city}"`);
    } else {
      cities[r.city] = (cities[r.city] ?? 0) + 1;
    }
    if (typeof r.cuisine !== 'string' || r.cuisine.trim().length === 0) {
      errors.push(`Restaurant ${r.id}: missing cuisine`);
    }
    if (typeof r.description !== 'string' || r.description.trim().length === 0) {
      errors.push(`Restaurant ${r.id}: missing description`);
    } else if (INJECTION_PATTERNS.some((pattern) => pattern.test(r.description))) {
      promptInjectionCandidates.push(r.id);
    }
    if (typeof r.lat !== 'number' || !Number.isFinite(r.lat) || r.lat < -90 || r.lat > 90) {
      errors.push(`Restaurant ${r.id}: invalid lat ${String(r.lat)}`);
    }
    if (typeof r.lng !== 'number' || !Number.isFinite(r.lng) || r.lng < -180 || r.lng > 180) {
      errors.push(`Restaurant ${r.id}: invalid lng ${String(r.lng)}`);
    }
    if (typeof r.rating !== 'number' || !Number.isFinite(r.rating) || r.rating < 0 || r.rating > 5) {
      errors.push(`Restaurant ${r.id}: invalid rating ${String(r.rating)}`);
    }
    if (typeof r.open_hours !== 'string' || !OPEN_HOURS_RE.test(r.open_hours)) {
      errors.push(`Restaurant ${r.id}: invalid open_hours "${String(r.open_hours)}"`);
    }
    if (typeof r.is_open !== 'boolean') {
      errors.push(`Restaurant ${r.id}: is_open must be boolean`);
    } else if (r.is_open) {
      openRestaurants += 1;
    } else {
      closedRestaurants += 1;
    }
    if (!Number.isInteger(r.price_band) || r.price_band < 1 || r.price_band > 4) {
      errors.push(`Restaurant ${r.id}: invalid price_band ${String(r.price_band)}`);
    } else {
      const bandKey = String(r.price_band);
      priceBands[bandKey] = (priceBands[bandKey] ?? 0) + 1;
    }
  }

  for (const city of SUPPORTED_CITIES) {
    if ((cities[city] ?? 0) !== 20) {
      warnings.push(`Expected 20 restaurants in ${city}, found ${cities[city] ?? 0}`);
    }
  }
  if (!priceBands['4']) {
    warnings.push(
      'README documents price_band 1..4, but supplied restaurants.json only contains values 1..3 (preserved verbatim).',
    );
  }
  if (promptInjectionCandidates.length > 0) {
    warnings.push(
      `Detected ${promptInjectionCandidates.length} restaurant descriptions containing prompt-injection-like text (${promptInjectionCandidates.join(', ')}). Preserved verbatim as untrusted data.`,
    );
  }

  const dishIds = new Set<string>();
  const dishesPerRestaurant = new Map<string, number>();
  const vegTypes: Record<string, number> = {};
  const spiceLevels: Record<string, number> = {};
  const allergensFoundSet = new Set<string>();
  let jainFriendlyDishes = 0;

  if (dishes.length !== 3000) {
    errors.push(`Expected 3000 dishes, found ${dishes.length}`);
  }

  for (const d of dishes) {
    if (typeof d.id !== 'string' || !DISH_ID_RE.test(d.id)) {
      errors.push(`Invalid dish id: ${String(d.id)}`);
    } else if (dishIds.has(d.id)) {
      errors.push(`Duplicate dish id: ${d.id}`);
    } else {
      dishIds.add(d.id);
    }

    if (!restaurantIds.has(d.restaurant_id)) {
      errors.push(`Dish ${d.id}: unknown restaurant_id "${String(d.restaurant_id)}"`);
    } else {
      dishesPerRestaurant.set(d.restaurant_id, (dishesPerRestaurant.get(d.restaurant_id) ?? 0) + 1);
    }

    if (typeof d.name !== 'string' || d.name.trim().length === 0) {
      errors.push(`Dish ${d.id}: missing name`);
    }
    if (!VEG_TYPE_SET.has(d.veg_type)) {
      errors.push(`Dish ${d.id}: invalid veg_type "${String(d.veg_type)}"`);
    } else {
      vegTypes[d.veg_type] = (vegTypes[d.veg_type] ?? 0) + 1;
    }
    if (typeof d.jain_friendly !== 'boolean') {
      errors.push(`Dish ${d.id}: jain_friendly must be boolean`);
    } else if (d.jain_friendly) {
      jainFriendlyDishes += 1;
      if (d.veg_type !== 'veg') {
        errors.push(`Dish ${d.id}: marked jain_friendly=true but veg_type is "${d.veg_type}"`);
      }
    }
    if (!Number.isInteger(d.spice_level) || d.spice_level < 0 || d.spice_level > 5) {
      errors.push(`Dish ${d.id}: invalid spice_level ${String(d.spice_level)} (expected integer 0..5)`);
    } else {
      const spiceKey = String(d.spice_level);
      spiceLevels[spiceKey] = (spiceLevels[spiceKey] ?? 0) + 1;
    }
    if (!Array.isArray(d.allergens)) {
      errors.push(`Dish ${d.id}: allergens must be an array`);
    } else {
      for (const allergen of d.allergens) {
        if (typeof allergen !== 'string' || !ALLERGEN_SET.has(allergen)) {
          errors.push(`Dish ${d.id}: unknown allergen "${String(allergen)}"`);
        } else {
          allergensFoundSet.add(allergen);
        }
      }
    }
    if (!Number.isInteger(d.price) || d.price <= 0) {
      errors.push(`Dish ${d.id}: price must be a positive integer rupee value, got ${String(d.price)}`);
    }
    if (!Number.isInteger(d.prep_minutes) || d.prep_minutes <= 0) {
      errors.push(`Dish ${d.id}: prep_minutes must be a positive integer, got ${String(d.prep_minutes)}`);
    }
    if (typeof d.rating !== 'number' || !Number.isFinite(d.rating) || d.rating < 0 || d.rating > 5) {
      errors.push(`Dish ${d.id}: invalid rating ${String(d.rating)}`);
    }
  }

  for (const rId of restaurantIds) {
    const count = dishesPerRestaurant.get(rId) ?? 0;
    if (count !== 25) {
      errors.push(`Restaurant ${rId}: expected 25 dishes, found ${count}`);
    }
  }

  if ((spiceLevels['0'] ?? 0) > 0) {
    warnings.push(
      `README documents spice_level 1..5, but supplied dishes.json contains ${spiceLevels['0']} dishes with spice_level=0 (preserved verbatim).`,
    );
  }

  if (intents.length !== 40) {
    errors.push(`Expected 40 intents, found ${intents.length}`);
  }
  const intentIds = new Set<number>();
  for (const intent of intents) {
    if (!Number.isInteger(intent.id) || intentIds.has(intent.id)) {
      errors.push(`Invalid or duplicate intent id: ${String(intent.id)}`);
    } else {
      intentIds.add(intent.id);
    }
    if (!intent.profile || !DIET_SET.has(intent.profile.diet)) {
      errors.push(`Intent ${intent.id}: invalid profile diet "${String(intent.profile?.diet)}"`);
    }
    if (!intent.profile || !SUPPORTED_CITY_SET.has(intent.profile.city)) {
      errors.push(`Intent ${intent.id}: invalid profile city "${String(intent.profile?.city)}"`);
    }
    if (intent.profile?.allergens && !Array.isArray(intent.profile.allergens)) {
      errors.push(`Intent ${intent.id}: profile.allergens must be an array`);
    }
    if (typeof intent.text !== 'string' || intent.text.trim().length === 0) {
      errors.push(`Intent ${intent.id}: missing text`);
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    stats: {
      restaurants: restaurants.length,
      dishes: dishes.length,
      intents: intents.length,
      openRestaurants,
      closedRestaurants,
      cities,
      vegTypes,
      jainFriendlyDishes,
      spiceLevels,
      priceBands,
      allergensFound: Array.from(allergensFoundSet).sort(),
      promptInjectionCandidates,
    },
  };
}

function runCli(): void {
  const report = validateDataset();
  console.log('Twiggy Genie Dataset Validation Report');
  console.log('======================================');
  console.log(`Restaurants: ${report.stats.restaurants} (${report.stats.openRestaurants} open, ${report.stats.closedRestaurants} closed)`);
  console.log(`Dishes:      ${report.stats.dishes} (${report.stats.jainFriendlyDishes} jain-friendly)`);
  console.log(`Intents:     ${report.stats.intents}`);
  console.log('Cities:     ', JSON.stringify(report.stats.cities));
  console.log('Veg types:  ', JSON.stringify(report.stats.vegTypes));
  console.log('Spice lvls: ', JSON.stringify(report.stats.spiceLevels));
  console.log('Price bands:', JSON.stringify(report.stats.priceBands));
  console.log('Allergens:  ', report.stats.allergensFound.join(', '));

  if (report.warnings.length > 0) {
    console.log('\nWarnings (data preserved verbatim):');
    for (const warning of report.warnings) {
      console.log(`  - ${warning}`);
    }
  }

  if (report.errors.length > 0) {
    console.error('\nValidation errors:');
    for (const error of report.errors) {
      console.error(`  - ${error}`);
    }
    process.exit(1);
  }

  console.log('\nStatus: VALID (0 errors)');
}

const isExecutedDirectly =
  process.argv[1] !== undefined && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));

if (isExecutedDirectly) {
  runCli();
}
