-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "secondaryCurrencyName" TEXT,
ADD COLUMN     "secondaryRate" DECIMAL(18,6),
ADD COLUMN     "secondaryTotal" DECIMAL(24,2);

-- AlterTable
ALTER TABLE "StoreSettings" ADD COLUMN     "secondaryCurrencyDecimals" INTEGER NOT NULL DEFAULT 2,
ADD COLUMN     "secondaryCurrencyName" TEXT,
ADD COLUMN     "secondaryCurrencyRate" DECIMAL(18,6),
ADD COLUMN     "secondaryRateUpdatedAt" TIMESTAMP(3);

-- Red de seguridad en la BD (además del DTO): la tasa, si existe, es positiva, y los decimales
-- de la segunda moneda son 0 o 2, igual que los de la moneda base.
ALTER TABLE "StoreSettings" ADD CONSTRAINT "StoreSettings_secondaryRate_positiva" CHECK ("secondaryCurrencyRate" IS NULL OR "secondaryCurrencyRate" > 0);
ALTER TABLE "StoreSettings" ADD CONSTRAINT "StoreSettings_secondaryDecimals_valido" CHECK ("secondaryCurrencyDecimals" IN (0, 2));
ALTER TABLE "Order" ADD CONSTRAINT "Order_secondaryTotal_no_negativo" CHECK ("secondaryTotal" IS NULL OR "secondaryTotal" >= 0);
