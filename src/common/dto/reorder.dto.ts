import { ApiProperty } from '@nestjs/swagger';
import { ArrayMaxSize, ArrayUnique, IsArray, IsString, MaxLength } from 'class-validator';

/** Nuevo orden: la posición en el array es el sortOrder. */
export class ReorderDto {
  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayMaxSize(500)
  @ArrayUnique({ message: 'Hay ids repetidos en el orden' })
  @IsString({ each: true })
  @MaxLength(40, { each: true })
  ids: string[];
}
