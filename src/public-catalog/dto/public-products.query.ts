import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';
import { SLUG_MESSAGE, SLUG_PATTERN } from '../../common/validation/slug.js';

export const PUBLIC_SORTS = ['featured', 'newest', 'price_asc', 'price_desc'] as const;
export type PublicSort = (typeof PUBLIC_SORTS)[number];

export class PublicProductsQuery {
  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1000)
  page: number = 1;

  @ApiPropertyOptional({ default: 24, maximum: 48 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(48)
  pageSize: number = 24;

  @ApiPropertyOptional({ description: 'Slug de la categoría' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  @Matches(SLUG_PATTERN, { message: SLUG_MESSAGE })
  category?: string;

  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(100)
  q?: string;

  @ApiPropertyOptional({ enum: PUBLIC_SORTS, default: 'featured' })
  @IsOptional()
  @IsIn(PUBLIC_SORTS)
  sort: PublicSort = 'featured';
}
