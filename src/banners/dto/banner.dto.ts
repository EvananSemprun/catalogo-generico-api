import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import {
  INTERNAL_PATH,
  IsOptionalNotNull,
  IsStorageUrl,
} from '../../common/validation/validators.js';

const LINK_MESSAGE = 'El link debe ser una ruta interna del catálogo, ej: /p/mi-producto';

/**
 * No hay `storageKey`: el servidor lo deriva de `imageUrl`. Si el cliente lo mandara, podría
 * apuntar a un archivo ajeno que después se borraría junto con el banner.
 */
export class CreateBannerDto {
  @ApiProperty({ description: 'URL devuelta por /admin/uploads?purpose=banner' })
  @IsStorageUrl('banner')
  imageUrl: string;

  @ApiPropertyOptional({ nullable: true }) @IsOptional() @IsString() @MaxLength(80)
  title?: string | null;

  @ApiPropertyOptional({ nullable: true, example: '/p/lentes-aviador' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  @Matches(INTERNAL_PATH, { message: LINK_MESSAGE })
  linkUrl?: string | null;

  @ApiPropertyOptional() @IsOptionalNotNull() @IsBoolean()
  active?: boolean;
}

export class UpdateBannerDto {
  @ApiPropertyOptional() @IsOptionalNotNull() @IsStorageUrl('banner')
  imageUrl?: string;

  @ApiPropertyOptional({ nullable: true }) @IsOptional() @IsString() @MaxLength(80)
  title?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  @Matches(INTERNAL_PATH, { message: LINK_MESSAGE })
  linkUrl?: string | null;

  @ApiPropertyOptional() @IsOptionalNotNull() @IsBoolean()
  active?: boolean;
}
