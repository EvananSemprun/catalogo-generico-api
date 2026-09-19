import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  NotEquals,
} from 'class-validator';

/** Ajuste manual: el admin dice cuánto SUMAR o RESTAR, nunca fija el stock directamente. */
export class AdjustStockDto {
  @ApiProperty() @IsString() @MaxLength(40)
  variantId: string;

  @ApiProperty({ example: 5, description: 'Positivo suma, negativo resta. Nunca 0.' })
  @IsInt()
  @NotEquals(0, { message: 'El ajuste no puede ser 0' })
  @Min(-1_000_000)
  @Max(1_000_000)
  delta: number;

  @ApiPropertyOptional({ example: 'Llegó mercadería' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  note?: string;
}

export class ListMovementsQuery {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(40)
  variantId?: string;

  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(40)
  productId?: string;

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;

  @ApiPropertyOptional({ default: 50, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize: number = 50;
}
