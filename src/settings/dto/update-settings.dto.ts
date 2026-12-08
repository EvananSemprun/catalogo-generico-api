import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import {
  IsLocale,
  IsOptionalNotNull,
  IsStorageUrl,
  IsTimeZone,
} from '../../common/validation/validators.js';
import {
  COUNTRY_CALLING_CODE,
  E164_PHONE,
  FONT_FAMILIES,
  ADDONS_LABEL,
  HEX_COLOR,
  INSTAGRAM_URL,
  RADII,
  SECONDARY_CURRENCY_NAME,
  SECONDARY_RATE,
} from '../settings.constants.js';

const COLOR_MESSAGE = 'El color debe tener formato hexadecimal, ej: #1F2937';

/**
 * PUT parcial: todo es opcional. Los campos NOT NULL usan @IsOptionalNotNull (no aceptan null);
 * los que se pueden vaciar (logo, dirección...) usan @IsOptional (null los borra).
 */
export class UpdateSettingsDto {
  // --- Identidad ---
  @ApiPropertyOptional() @IsOptionalNotNull() @IsString() @Length(1, 80)
  storeName?: string;

  @ApiPropertyOptional() @IsOptionalNotNull() @IsString() @MaxLength(300)
  description?: string;

  @ApiPropertyOptional({ nullable: true }) @IsOptional() @IsStorageUrl('logo')
  logoUrl?: string | null;

  @ApiPropertyOptional({ nullable: true }) @IsOptional() @IsStorageUrl('favicon')
  faviconUrl?: string | null;

  @ApiPropertyOptional({ nullable: true }) @IsOptional() @IsStorageUrl('og')
  ogImageUrl?: string | null;

  // --- Tema ---
  @ApiPropertyOptional() @IsOptionalNotNull() @Matches(HEX_COLOR, { message: COLOR_MESSAGE })
  colorPrimary?: string;

  @ApiPropertyOptional() @IsOptionalNotNull() @Matches(HEX_COLOR, { message: COLOR_MESSAGE })
  colorAccent?: string;

  @ApiPropertyOptional() @IsOptionalNotNull() @Matches(HEX_COLOR, { message: COLOR_MESSAGE })
  colorBackground?: string;

  @ApiPropertyOptional({ enum: FONT_FAMILIES }) @IsOptionalNotNull() @IsIn(FONT_FAMILIES)
  fontFamily?: string;

  @ApiPropertyOptional({ enum: RADII }) @IsOptionalNotNull() @IsIn(RADII)
  radius?: string;

  // --- Contacto ---
  @ApiPropertyOptional({ example: '+573001234567' })
  @IsOptionalNotNull()
  @Matches(E164_PHONE, { message: 'El WhatsApp debe ir en formato internacional, ej: +573001234567' })
  whatsappNumber?: string;

  @ApiPropertyOptional({ nullable: true, example: '57' })
  @IsOptional()
  @IsString()
  @Matches(COUNTRY_CALLING_CODE, { message: 'El código de país son de 1 a 3 dígitos sin +, ej: 57' })
  phoneCountryCode?: string | null;

  @ApiPropertyOptional() @IsOptionalNotNull() @IsString() @Length(1, 1000)
  whatsappMessageTemplate?: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Matches(INSTAGRAM_URL, { message: 'Debe ser un enlace de perfil de Instagram' })
  instagramUrl?: string | null;

  @ApiPropertyOptional({ nullable: true }) @IsOptional() @IsString() @MaxLength(200)
  address?: string | null;

  // --- Moneda y región ---
  @ApiPropertyOptional({ example: 'COP' })
  @IsOptionalNotNull()
  @Matches(/^[A-Z]{3}$/, { message: 'El código de moneda son 3 letras mayúsculas, ej: COP' })
  currencyCode?: string;

  @ApiPropertyOptional() @IsOptionalNotNull() @IsString() @Length(1, 4)
  currencySymbol?: string;

  @ApiPropertyOptional({ enum: [0, 2] }) @IsOptionalNotNull() @IsIn([0, 2])
  currencyDecimals?: number;

  // --- Segunda moneda (solo de presentación; null en nombre o tasa la apaga) ---
  @ApiPropertyOptional({ nullable: true, example: 'Bs' })
  @IsOptional()
  @IsString()
  @Matches(SECONDARY_CURRENCY_NAME, {
    message: 'El nombre de la segunda moneda va de 1 a 12 caracteres, sin saltos de línea',
  })
  secondaryCurrencyName?: string | null;

  /** String y no number: una tasa como 36.123456 no debe pasar por float. */
  @ApiPropertyOptional({ nullable: true, example: '36.5' })
  @IsOptional()
  @IsString()
  @Matches(SECONDARY_RATE, {
    message: 'La tasa debe ser un número mayor que 0, con punto decimal y hasta 6 decimales, ej: 36.5',
  })
  secondaryCurrencyRate?: string | null;

  @ApiPropertyOptional({ enum: [0, 2] }) @IsOptionalNotNull() @IsIn([0, 2])
  secondaryCurrencyDecimals?: number;

  @ApiPropertyOptional({ example: 'Filtros', description: 'Rótulo del selector de adicionales' })
  @IsOptionalNotNull()
  @IsString()
  @Matches(ADDONS_LABEL, { message: 'El rótulo de los adicionales va de 1 a 20 caracteres, sin saltos de línea' })
  addonsLabel?: string;

  // secondaryRateUpdatedAt NO está acá a propósito: lo fija el servidor (forbidNonWhitelisted
  // rechaza el campo si un cliente lo manda).

  @ApiPropertyOptional({ example: 'es-CO' }) @IsOptionalNotNull() @IsLocale()
  locale?: string;

  @ApiPropertyOptional({ example: 'America/Bogota' }) @IsOptionalNotNull() @IsTimeZone()
  timezone?: string;

  // --- Pedidos ---
  @ApiPropertyOptional() @IsOptionalNotNull() @IsBoolean()
  requireCustomerData?: boolean;

  @ApiPropertyOptional() @IsOptionalNotNull() @IsInt() @Min(1) @Max(100)
  maxItemsPerOrder?: number;

  @ApiPropertyOptional() @IsOptionalNotNull() @IsInt() @Min(1) @Max(1000)
  maxQtyPerItem?: number;

  @ApiPropertyOptional() @IsOptionalNotNull() @IsInt() @Min(0) @Max(1000)
  lowStockThreshold?: number;
}
