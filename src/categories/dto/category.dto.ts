import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsOptional, IsString, Length, Matches, MaxLength } from 'class-validator';
import { SLUG_MESSAGE, SLUG_PATTERN } from '../../common/validation/slug.js';
import { IsOptionalNotNull, IsStorageUrl } from '../../common/validation/validators.js';

export class CreateCategoryDto {
  @ApiProperty({ example: 'Lentes de sol' })
  @IsString()
  @Length(1, 60)
  name: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  description?: string | null;

  @ApiPropertyOptional({ nullable: true, description: 'URL de /admin/uploads?purpose=category' })
  @IsOptional()
  @IsStorageUrl('category')
  imageUrl?: string | null;

  @ApiPropertyOptional()
  @IsOptionalNotNull()
  @IsBoolean()
  active?: boolean;
}

/**
 * Cambiar el nombre NO cambia el slug (los links compartidos no se rompen).
 * El slug solo cambia si se manda explícitamente.
 */
export class UpdateCategoryDto {
  @ApiPropertyOptional() @IsOptionalNotNull() @IsString() @Length(1, 60)
  name?: string;

  @ApiPropertyOptional()
  @IsOptionalNotNull()
  @IsString()
  @Length(1, 80)
  @Matches(SLUG_PATTERN, { message: SLUG_MESSAGE })
  slug?: string;

  @ApiPropertyOptional({ nullable: true }) @IsOptional() @IsString() @MaxLength(300)
  description?: string | null;

  @ApiPropertyOptional({ nullable: true }) @IsOptional() @IsStorageUrl('category')
  imageUrl?: string | null;

  @ApiPropertyOptional() @IsOptionalNotNull() @IsBoolean()
  active?: boolean;
}
