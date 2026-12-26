import { randomBytes, randomUUID } from 'node:crypto';
import type { PrismaClient, Profile, User } from '@prisma/client';
import {
  CITY_CENTERS,
  DEFAULT_BUDGET_RUPEES,
  ERROR_CODES,
  paiseToRupees,
  rupeesToPaise,
  type Allergen,
  type AuthResponseDto,
  type AuthUserDto,
  type Diet,
  type EvalTokenRequestInput,
  type EvalTokenResponseDto,
  type LoginInput,
  type ProfileDto,
  type SignupInput,
  type SupportedCity,
  type UpdateProfileInput,
} from '@twiggy/shared';
import type { AppEnv } from '../config/env.js';
import { AppError } from '../middleware/error.js';
import { signAccessToken } from './jwt.js';
import { hashPassword, verifyPassword } from './password.js';

let dummyHashPromise: Promise<string> | null = null;

function getDummyPasswordHash(rounds: number): Promise<string> {
  if (!dummyHashPromise) {
    dummyHashPromise = hashPassword(randomBytes(32).toString('base64url'), rounds);
  }
  return dummyHashPromise;
}

export function toProfileDto(profile: Profile): ProfileDto {
  return {
    id: profile.id,
    userId: profile.userId,
    diet: profile.diet as Diet,
    allergens: profile.allergens as Allergen[],
    city: profile.city as SupportedCity,
    address: profile.address,
    defaultBudgetPaise: profile.defaultBudgetPaise,
    defaultBudgetRupees: paiseToRupees(profile.defaultBudgetPaise),
    lat: profile.lat,
    lng: profile.lng,
    usesCityCenterFallback: profile.usesCityCenterFallback,
    createdAt: profile.createdAt.toISOString(),
    updatedAt: profile.updatedAt.toISOString(),
  };
}

export function toAuthUserDto(
  user: Pick<User, 'id' | 'email' | 'name' | 'isEvalUser' | 'createdAt'>,
  profile: Profile | null,
): AuthUserDto {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    isEvalUser: user.isEvalUser,
    createdAt: user.createdAt.toISOString(),
    profile: profile ? toProfileDto(profile) : null,
  };
}

export function createAuthService(env: AppEnv, prisma: PrismaClient) {
  return {
    async signup(input: SignupInput): Promise<AuthResponseDto> {
      const existing = await prisma.user.findUnique({
        where: { email: input.email },
        select: { id: true },
      });
      if (existing) {
        throw new AppError(
          409,
          ERROR_CODES.EMAIL_ALREADY_EXISTS,
          'An account with this email already exists',
        );
      }

      const city: SupportedCity = input.city ?? 'Bengaluru';
      const hasExplicitCoords =
        typeof input.lat === 'number' && typeof input.lng === 'number';
      const fallback = CITY_CENTERS[city];
      const lat = hasExplicitCoords ? input.lat! : fallback.lat;
      const lng = hasExplicitCoords ? input.lng! : fallback.lng;
      const defaultBudgetPaise = rupeesToPaise(input.budget ?? DEFAULT_BUDGET_RUPEES);
      const passwordHash = await hashPassword(input.password, env.BCRYPT_ROUNDS);

      const created = await prisma.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: {
            email: input.email,
            passwordHash,
            name: input.name ?? null,
            isEvalUser: false,
            profile: {
              create: {
                diet: input.diet ?? 'nonveg',
                allergens: input.allergens ?? [],
                city,
                address: input.address ?? null,
                defaultBudgetPaise,
                lat,
                lng,
                usesCityCenterFallback: !hasExplicitCoords,
              },
            },
            cart: {
              create: { version: 1 },
            },
          },
          select: {
            id: true,
            email: true,
            name: true,
            isEvalUser: true,
            createdAt: true,
            profile: true,
          },
        });
        return user;
      });

      const token = signAccessToken(
        { userId: created.id, isEvalUser: created.isEvalUser },
        env.JWT_SECRET,
        env.JWT_EXPIRES_IN,
      );

      return {
        token,
        user: toAuthUserDto(created, created.profile),
      };
    },

    async login(input: LoginInput): Promise<AuthResponseDto> {
      const user = await prisma.user.findUnique({
        where: { email: input.email },
        select: {
          id: true,
          email: true,
          name: true,
          passwordHash: true,
          isEvalUser: true,
          createdAt: true,
          profile: true,
        },
      });

      if (!user) {
        // Equalize timing slightly for unknown emails.
        const dummyHash = await getDummyPasswordHash(env.BCRYPT_ROUNDS);
        await verifyPassword(input.password, dummyHash);
        throw new AppError(401, ERROR_CODES.INVALID_CREDENTIALS, 'Invalid email or password');
      }

      const passwordValid = await verifyPassword(input.password, user.passwordHash);
      if (!passwordValid) {
        throw new AppError(401, ERROR_CODES.INVALID_CREDENTIALS, 'Invalid email or password');
      }

      const token = signAccessToken(
        { userId: user.id, isEvalUser: user.isEvalUser },
        env.JWT_SECRET,
        env.JWT_EXPIRES_IN,
      );

      return {
        token,
        user: toAuthUserDto(user, user.profile),
      };
    },

    async getMe(userId: string): Promise<AuthUserDto> {
      const user = await prisma.user.findUnique({
        where: { id: userId },
        select: {
          id: true,
          email: true,
          name: true,
          isEvalUser: true,
          createdAt: true,
          profile: true,
        },
      });

      if (!user) {
        throw new AppError(404, ERROR_CODES.NOT_FOUND, 'User not found');
      }

      return toAuthUserDto(user, user.profile);
    },

    async getProfile(userId: string): Promise<ProfileDto> {
      const profile = await prisma.profile.findUnique({
        where: { userId },
      });

      if (!profile) {
        throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Profile not found');
      }

      return toProfileDto(profile);
    },

    async updateProfile(userId: string, input: UpdateProfileInput): Promise<ProfileDto> {
      const existing = await prisma.profile.findUnique({
        where: { userId },
      });

      if (!existing) {
        throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Profile not found');
      }

      const nextCity = (input.city ?? existing.city) as SupportedCity;
      const cityChanged = input.city !== undefined && nextCity !== existing.city;
      const explicitCoordsProvided =
        typeof input.lat === 'number' && typeof input.lng === 'number';
      const coordsCleared = input.lat === null && input.lng === null;

      let nextLat = existing.lat;
      let nextLng = existing.lng;
      let nextUsesFallback = existing.usesCityCenterFallback;

      if (explicitCoordsProvided) {
        nextLat = input.lat!;
        nextLng = input.lng!;
        nextUsesFallback = false;
      } else if (coordsCleared || cityChanged) {
        // Never carry coordinates from a previous city onto a newly selected city.
        const fallback = CITY_CENTERS[nextCity];
        nextLat = fallback.lat;
        nextLng = fallback.lng;
        nextUsesFallback = true;
      }

      const locationChanged =
        cityChanged ||
        (input.address !== undefined && input.address !== existing.address) ||
        nextLat !== existing.lat ||
        nextLng !== existing.lng;

      const updated = await prisma.$transaction(async (tx) => {
        if (input.name !== undefined) {
          await tx.user.update({
            where: { id: userId },
            data: { name: input.name },
          });
        }

        // Invalidate pending conversation previews whenever delivery location changes
        // so the UI cannot display a stale ETA or address.
        if (locationChanged && tx.conversation?.updateMany) {
          await tx.conversation.updateMany({
            where: {
              userId,
              confirmationState: {
                in: ['AWAITING_CONFIRMATION', 'AWAITING_HIGH_VALUE_CONFIRMATION'],
              },
            },
            data: {
              confirmationState: 'CART_READY',
              pendingConfirmationEnc: null,
              pendingCartVersion: null,
              pendingAmountPaise: null,
              pendingFingerprint: null,
              pendingExpiresAt: null,
              pendingRequiresHighValue: false,
              stateVersion: { increment: 1 },
            },
          });
        }

        return tx.profile.update({
          where: { userId },
          data: {
            ...(input.diet !== undefined ? { diet: input.diet } : {}),
            ...(input.allergens !== undefined ? { allergens: input.allergens } : {}),
            ...(input.city !== undefined ? { city: nextCity } : {}),
            ...(input.address !== undefined ? { address: input.address } : {}),
            ...(input.budget !== undefined
              ? { defaultBudgetPaise: rupeesToPaise(input.budget) }
              : {}),
            lat: nextLat,
            lng: nextLng,
            usesCityCenterFallback: nextUsesFallback,
          },
        });
      });

      return toProfileDto(updated);
    },

    /**
     * Competition contract for POST /api/eval/token:
     * Creates a fresh isolated user + profile + empty cart on every call and
     * returns a signed JWT using the exact same auth mechanism as normal users.
     */
    async createEvalToken(input: EvalTokenRequestInput): Promise<EvalTokenResponseDto> {
      const uniqueSuffix = randomUUID();
      const email = `eval-${uniqueSuffix}@eval.twiggy.local`;
      // Unusable CSPRNG password so eval users cannot be logged into via /api/auth/login.
      const randomPassword = randomBytes(32).toString('base64url');
      const passwordHash = await hashPassword(randomPassword, env.BCRYPT_ROUNDS);
      const cityCenter = CITY_CENTERS[input.city];
      const defaultBudgetPaise = rupeesToPaise(input.budget ?? DEFAULT_BUDGET_RUPEES);

      const user = await prisma.user.create({
        data: {
          email,
          passwordHash,
          name: `Eval User ${uniqueSuffix.slice(0, 8)}`,
          isEvalUser: true,
          profile: {
            create: {
              diet: input.diet,
              allergens: input.allergens,
              city: input.city,
              address: null,
              defaultBudgetPaise,
              lat: cityCenter.lat,
              lng: cityCenter.lng,
              usesCityCenterFallback: true,
            },
          },
          cart: {
            create: { version: 1 },
          },
        },
        select: {
          id: true,
          isEvalUser: true,
        },
      });

      const token = signAccessToken(
        { userId: user.id, isEvalUser: user.isEvalUser },
        env.JWT_SECRET,
        env.JWT_EXPIRES_IN,
      );

      return { token };
    },
  };
}
