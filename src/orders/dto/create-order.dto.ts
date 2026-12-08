import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { IsOptionalNotNull } from '../../common/validation/validators.js';

export const MAX_ADDONS_PER_LINE = 10;

export class CreateOrderItemDto {
  @ApiProperty() @IsString() @MaxLength(40)
  variantId: string;

  // Tope duro de defensa. El tope real del negocio (maxQtyPerItem) se valida en el servicio.
  @ApiProperty({ minimum: 1 }) @IsInt() @Min(1) @Max(1000)
  quantity: number;

  /**
   * Adicionales elegidos para esta línea. Solo ids: el precio lo pone el servidor. Que existan,
   * estén activos y asignados al producto se valida en el servicio.
   */
  @ApiPropertyOptional({ type: [String], maxItems: MAX_ADDONS_PER_LINE })
  @IsOptionalNotNull()
  @IsArray()
  @ArrayMaxSize(MAX_ADDONS_PER_LINE)
  @ArrayUnique({ message: 'Hay adicionales repetidos en un producto' })
  @IsString({ each: true })
  @MaxLength(40, { each: true })
  addonIds?: string[];
}

/**
 * Lo ÚNICO que el visitante puede decir: qué variantes y cuántas, y (según la tienda) su nombre
 * y teléfono. No hay precio, total, estado, código ni texto libre: forbidNonWhitelisted rechaza
 * cualquier campo extra.
 */
export class CreateOrderDto {
  @ApiProperty({ type: [CreateOrderItemDto] })
  @IsArray()
  @ArrayMinSize(1, { message: 'El pedido está vacío' })
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => CreateOrderItemDto)
  items: CreateOrderItemDto[];

  // Solo letras (con tildes/ñ), espacios, punto, apóstrofe y guion. Sin saltos de línea ni
  // símbolos: el nombre va dentro del mensaje de WhatsApp y no puede imitar la voz del sistema.
  @ApiPropertyOptional({ example: 'Ana Pérez' })
  @IsOptional()
  @IsString()
  @Length(2, 60)
  @Matches(/^[\p{L}\p{M}][\p{L}\p{M} .'-]*$/u, {
    message: 'El nombre solo puede tener letras y espacios',
  })
  customerName?: string;

  @ApiPropertyOptional({ example: '+573001234567' })
  @IsOptional()
  @IsString()
  @Matches(/^\+?[0-9]{7,15}$/, { message: 'El teléfono debe tener entre 7 y 15 dígitos' })
  customerPhone?: string;
}
