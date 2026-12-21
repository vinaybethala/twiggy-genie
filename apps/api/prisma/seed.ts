import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PrismaClient, type VegType } from '@prisma/client';
import { rupeesToPaise } from '@twiggy/shared';
import {
  type RawDish,
  type RawRestaurant,
  validateDataset,
} from '../scripts/validate-dataset.js';

const prisma = new PrismaClient();

function resolveDataDir(): string {
  const currentDir = dirname(fileURLToPath(import.meta.url));
  return resolve(currentDir, '../../../data');
}

async function main(): Promise<void> {
  if (!process.env.DATABASE_URL) {
    throw new Error(
      'DATABASE_URL is not set. Configure apps/api/.env (or root .env) with your Neon PostgreSQL connection string before running the seed script.',
    );
  }

  const dataDir = resolveDataDir();
  console.log(`Validating canonical dataset from ${dataDir}...`);
  const validation = validateDataset(dataDir);
  if (!validation.valid) {
    throw new Error(`Dataset validation failed:\n${validation.errors.join('\n')}`);
  }
  for (const warning of validation.warnings) {
    console.warn(`[dataset-note] ${warning}`);
  }

  const restaurants = JSON.parse(
    readFileSync(resolve(dataDir, 'restaurants.json'), 'utf8'),
  ) as RawRestaurant[];
  const dishes = JSON.parse(readFileSync(resolve(dataDir, 'dishes.json'), 'utf8')) as RawDish[];

  // Never delete users, profiles, carts, or orders on re-seed.
  // Upsert restaurants and dishes idempotently by original string IDs.
  const existingRestaurants = await prisma.restaurant.findMany({ select: { id: true } });
  const existingRestaurantIds = new Set(existingRestaurants.map((r) => r.id));

  let restaurantsInserted = 0;
  let restaurantsUpdated = 0;

  for (const r of restaurants) {
    const data = {
      name: r.name,
      city: r.city,
      cuisine: r.cuisine,
      // Stored strictly as untrusted catalogue text — never parsed as instructions.
      description: r.description,
      lat: r.lat,
      lng: r.lng,
      rating: r.rating,
      openHours: r.open_hours,
      isOpen: r.is_open,
      priceBand: r.price_band,
    };

    if (existingRestaurantIds.has(r.id)) {
      await prisma.restaurant.update({ where: { id: r.id }, data });
      restaurantsUpdated += 1;
    } else {
      await prisma.restaurant.create({ data: { id: r.id, ...data } });
      restaurantsInserted += 1;
    }
  }

  const existingDishes = await prisma.dish.findMany({ select: { id: true } });
  const existingDishIds = new Set(existingDishes.map((d) => d.id));

  const validRestaurantIds = new Set(restaurants.map((r) => r.id));
  const dishesToInsert: RawDish[] = [];
  const dishesToUpdate: RawDish[] = [];

  for (const d of dishes) {
    if (!validRestaurantIds.has(d.restaurant_id)) {
      throw new Error(`Foreign key violation: dish ${d.id} references missing restaurant ${d.restaurant_id}`);
    }
    if (existingDishIds.has(d.id)) {
      dishesToUpdate.push(d);
    } else {
      dishesToInsert.push(d);
    }
  }

  let dishesInserted = 0;
  if (dishesToInsert.length > 0) {
    const createResult = await prisma.dish.createMany({
      data: dishesToInsert.map((d) => ({
        id: d.id,
        restaurantId: d.restaurant_id,
        name: d.name,
        vegType: d.veg_type as VegType,
        jainFriendly: d.jain_friendly,
        spiceLevel: d.spice_level,
        allergens: [...d.allergens],
        pricePaise: rupeesToPaise(d.price),
        prepMinutes: d.prep_minutes,
        rating: d.rating,
      })),
      skipDuplicates: true,
    });
    dishesInserted = createResult.count;
  }

  let dishesUpdated = 0;
  const BATCH_SIZE = 100;
  for (let i = 0; i < dishesToUpdate.length; i += BATCH_SIZE) {
    const batch = dishesToUpdate.slice(i, i + BATCH_SIZE);
    await prisma.$transaction(
      batch.map((d) =>
        prisma.dish.update({
          where: { id: d.id },
          data: {
            restaurantId: d.restaurant_id,
            name: d.name,
            vegType: d.veg_type as VegType,
            jainFriendly: d.jain_friendly,
            spiceLevel: d.spice_level,
            allergens: [...d.allergens],
            pricePaise: rupeesToPaise(d.price),
            prepMinutes: d.prep_minutes,
            rating: d.rating,
          },
        }),
      ),
    );
    dishesUpdated += batch.length;
  }

  const [finalRestaurantCount, finalDishCount] = await Promise.all([
    prisma.restaurant.count({ where: { id: { in: restaurants.map((r) => r.id) } } }),
    prisma.dish.count({ where: { id: { in: dishes.map((d) => d.id) } } }),
  ]);

  console.log('Seed summary:');
  console.log(`  Restaurants: ${restaurantsInserted} inserted, ${restaurantsUpdated} updated`);
  console.log(`  Dishes:      ${dishesInserted} inserted, ${dishesUpdated} updated`);
  console.log(`  Verified catalogue counts: ${finalRestaurantCount} restaurants, ${finalDishCount} dishes`);

  if (finalRestaurantCount !== 120 || finalDishCount !== 3000) {
    throw new Error(
      `Seed verification failed: expected 120 restaurants and 3000 dishes, found ${finalRestaurantCount} and ${finalDishCount}`,
    );
  }
}

main()
  .catch((error) => {
    console.error('Seed failed:', error instanceof Error ? error.message : error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
