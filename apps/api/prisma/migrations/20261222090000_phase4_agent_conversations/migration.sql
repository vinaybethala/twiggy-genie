-- CreateEnum
CREATE TYPE "ConfirmationState" AS ENUM ('IDLE', 'CART_READY', 'AWAITING_CONFIRMATION', 'AWAITING_HIGH_VALUE_CONFIRMATION', 'PLACING_ORDER', 'ORDER_PLACED', 'CANCELLED');

-- AlterTable
ALTER TABLE "conversations" ADD COLUMN     "active_allergens" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "active_budget_paise" INTEGER,
ADD COLUMN     "active_diet" "Diet",
ADD COLUMN     "confirmation_state" "ConfirmationState" NOT NULL DEFAULT 'IDLE',
ADD COLUMN     "last_order_id" TEXT,
ADD COLUMN     "pending_amount_paise" INTEGER,
ADD COLUMN     "pending_cart_version" INTEGER,
ADD COLUMN     "pending_confirmation_enc" TEXT,
ADD COLUMN     "pending_expires_at" TIMESTAMP(3),
ADD COLUMN     "pending_fingerprint" TEXT,
ADD COLUMN     "pending_preview_json" JSONB,
ADD COLUMN     "pending_requires_high_value" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "state_version" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "summary" TEXT;
