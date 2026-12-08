import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsNumber, IsString, Length, Max, Min } from 'class-validator';
import { MAX_PRICE, PRICE_RULES } from '../../common/validation/price.js';
import { IsOptionalNotNull } from '../../common/validation/validators.js';

export class CreateAddonDto {
  @ApiProperty({ example: 'Antirreflejo' }) @IsString() @Length(1, 60)
  name: string;

  /** Se suma al precio de la variante. Mismas reglas que los precios de productos. */
  @ApiProperty({ example: 12.5 }) @IsNumber(PRICE_RULES) @Min(0) @Max(MAX_PRICE)
  price: number;

  @ApiPropertyOptional() @IsOptionalNotNull() @IsBoolean()
  active?: boolean;
}

export class UpdateAddonDto {
  @ApiPropertyOptional() @IsOptionalNotNull() @IsString() @Length(1, 60)
  name?: string;

  @ApiPropertyOptional() @IsOptionalNotNull() @IsNumber(PRICE_RULES) @Min(0) @Max(MAX_PRICE)
  price?: number;

  @ApiPropertyOptional() @IsOptionalNotNull() @IsBoolean()
  active?: boolean;
}
