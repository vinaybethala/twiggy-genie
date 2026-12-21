import type { Allergen, Diet, ErrorCode, SupportedCity } from './constants.js';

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
