import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { IMAGE_PURPOSES, type ImagePurpose } from '../image-processor.js';

/** Las imágenes de producto van por su propia ruta; acá solo las sueltas. */
export const ASSET_PURPOSES = IMAGE_PURPOSES.filter(
  (purpose): purpose is Exclude<ImagePurpose, 'product'> => purpose !== 'product',
);

export class UploadAssetQuery {
  @ApiProperty({ enum: ASSET_PURPOSES })
  @IsIn(ASSET_PURPOSES, { message: `El propósito debe ser uno de: ${ASSET_PURPOSES.join(', ')}` })
  purpose: Exclude<ImagePurpose, 'product'>;
}

export class UpdateImageAltDto {
  @ApiPropertyOptional({ nullable: true, description: 'Texto alternativo (accesibilidad)' })
  @IsOptional()
  @IsString()
  @MaxLength(150)
  alt: string | null;
}
