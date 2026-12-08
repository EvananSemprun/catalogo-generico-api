import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { SLUG_MESSAGE, SLUG_PATTERN } from '../../common/validation/slug.js';
import { MAX_PRICE, PRICE_RULES } from '../../common/validation/price.js';
import { IsOptionalNotNull } from '../../common/validation/validators.js';
import { MAX_OPTION_NAMES, MAX_VARIANTS } from '../variants/validate-variants.js';

const MAX_ATTRIBUTES = 20;
export const MAX_ADDONS_PER_PRODUCT = 20;

/** Un par de la ficha técnica: "Material: PLA". */
export class AttributeDto {
  @ApiProperty({ example: 'Material' }) @IsString() @Length(1, 40)
  label: string;

  @ApiProperty({ example: 'PLA' }) @IsString() @Length(1, 120)
  value: string;
}

/**
 * Una variante tal como la manda el editor. Con `id` = variante existente; sin `id` = nueva
 * (o reactivación, si la combinación ya existía desactivada).
 *
 * NO hay campo `stock`: el stock de una variante existente solo cambia por pedidos o por
 * ajustes auditados. `initialStock` solo se usa al CREAR la variante.
 */
export class VariantInputDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(40)
  id?: string;

  @ApiProperty({ type: [String], example: ['Rojo', '1 kg'] })
  @IsArray()
  @ArrayMaxSize(MAX_OPTION_NAMES)
  @IsString({ each: true })
  @MaxLength(40, { each: true })
  optionValues: string[];

  @ApiPropertyOptional({ nullable: true }) @IsOptional() @IsString() @MaxLength(40)
  sku?: string | null;

  @ApiPropertyOptional({ nullable: true, description: 'null = usa el precio base' })
  @IsOptional()
  @IsNumber(PRICE_RULES)
  @Min(0)
  @Max(MAX_PRICE)
  priceOverride?: number | null;

  @ApiPropertyOptional({ nullable: true, description: 'Costo unitario (solo admin). null = sin cargar' })
  @IsOptional()
  @IsNumber(PRICE_RULES)
  @Min(0)
  @Max(MAX_PRICE)
  cost?: number | null;

  @ApiPropertyOptional() @IsOptionalNotNull() @IsInt() @Min(0) @Max(1_000_000)
  initialStock?: number;

  @ApiPropertyOptional() @IsOptionalNotNull() @IsBoolean()
  active?: boolean;
}

export class CreateProductDto {
  @ApiProperty() @IsString() @Length(1, 120)
  name: string;

  @ApiPropertyOptional() @IsOptionalNotNull() @IsString() @MaxLength(5000)
  description?: string;

  @ApiProperty({ example: 25.5 }) @IsNumber(PRICE_RULES) @Min(0) @Max(MAX_PRICE)
  basePrice: number;

  @ApiProperty() @IsString() @MaxLength(40)
  categoryId: string;

  @ApiPropertyOptional() @IsOptionalNotNull() @IsBoolean()
  active?: boolean;

  @ApiPropertyOptional() @IsOptionalNotNull() @IsBoolean()
  featured?: boolean;

  @ApiProperty({ type: [String], example: ['Color'] })
  @IsArray()
  @ArrayMaxSize(MAX_OPTION_NAMES)
  @IsString({ each: true })
  @Length(1, 30, { each: true })
  optionNames: string[];

  @ApiPropertyOptional({ type: [AttributeDto] })
  @IsOptionalNotNull()
  @IsArray()
  @ArrayMaxSize(MAX_ATTRIBUTES)
  @ValidateNested({ each: true })
  @Type(() => AttributeDto)
  attributes?: AttributeDto[];

  @ApiProperty({ type: [VariantInputDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_VARIANTS)
  @ValidateNested({ each: true })
  @Type(() => VariantInputDto)
  variants: VariantInputDto[];

  /** Adicionales asignados (ids de /admin/addons). En un update, omitirlo no toca la asignación. */
  @ApiPropertyOptional({ type: [String] })
  @IsOptionalNotNull()
  @IsArray()
  @ArrayMaxSize(MAX_ADDONS_PER_PRODUCT)
  @ArrayUnique({ message: 'Hay adicionales repetidos' })
  @IsString({ each: true })
  @MaxLength(40, { each: true })
  addonIds?: string[];
}

/** Update parcial. Cambiar `optionNames` exige mandar `variants` en el mismo request. */
export class UpdateProductDto {
  @ApiPropertyOptional() @IsOptionalNotNull() @IsString() @Length(1, 120)
  name?: string;

  @ApiPropertyOptional()
  @IsOptionalNotNull()
  @IsString()
  @Length(1, 80)
  @Matches(SLUG_PATTERN, { message: SLUG_MESSAGE })
  slug?: string;

  @ApiPropertyOptional() @IsOptionalNotNull() @IsString() @MaxLength(5000)
  description?: string;

  @ApiPropertyOptional() @IsOptionalNotNull() @IsNumber(PRICE_RULES) @Min(0) @Max(MAX_PRICE)
  basePrice?: number;

  @ApiPropertyOptional() @IsOptionalNotNull() @IsString() @MaxLength(40)
  categoryId?: string;

  @ApiPropertyOptional() @IsOptionalNotNull() @IsBoolean()
  active?: boolean;

  @ApiPropertyOptional() @IsOptionalNotNull() @IsBoolean()
  featured?: boolean;

  @ApiPropertyOptional({ type: [String] })
  @IsOptionalNotNull()
  @IsArray()
  @ArrayMaxSize(MAX_OPTION_NAMES)
  @IsString({ each: true })
  @Length(1, 30, { each: true })
  optionNames?: string[];

  @ApiPropertyOptional({ type: [AttributeDto] })
  @IsOptionalNotNull()
  @IsArray()
  @ArrayMaxSize(MAX_ATTRIBUTES)
  @ValidateNested({ each: true })
  @Type(() => AttributeDto)
  attributes?: AttributeDto[];

  @ApiPropertyOptional({ type: [VariantInputDto] })
  @IsOptionalNotNull()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_VARIANTS)
  @ValidateNested({ each: true })
  @Type(() => VariantInputDto)
  variants?: VariantInputDto[];

  /** Adicionales asignados (ids de /admin/addons). En un update, omitirlo no toca la asignación. */
  @ApiPropertyOptional({ type: [String] })
  @IsOptionalNotNull()
  @IsArray()
  @ArrayMaxSize(MAX_ADDONS_PER_PRODUCT)
  @ArrayUnique({ message: 'Hay adicionales repetidos' })
  @IsString({ each: true })
  @MaxLength(40, { each: true })
  addonIds?: string[];
}
