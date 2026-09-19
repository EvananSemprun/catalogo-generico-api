import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsEmail, IsOptional, IsString, Length, MaxLength } from 'class-validator';
import { IsOptionalNotNull } from '../../common/validation/validators.js';

const MIN_PASSWORD = 10;
const PASSWORD_MESSAGE = `La contraseña debe tener entre ${MIN_PASSWORD} y 200 caracteres`;
const normalizeEmail = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;

/** Alta de admin. Sin `active` ni hash: nace activo y el hash lo calcula el servidor. */
export class CreateUserDto {
  @ApiProperty()
  @Transform(normalizeEmail)
  @IsEmail({}, { message: 'El email no es válido' })
  @MaxLength(254)
  email: string;

  @ApiProperty() @IsString() @Length(1, 80)
  name: string;

  @ApiProperty({ minLength: MIN_PASSWORD })
  @IsString()
  @Length(MIN_PASSWORD, 200, { message: PASSWORD_MESSAGE })
  password: string;
}

export class UpdateUserDto {
  @ApiPropertyOptional() @IsOptionalNotNull() @IsString() @Length(1, 80)
  name?: string;

  @ApiPropertyOptional() @IsOptionalNotNull() @IsBoolean()
  active?: boolean;
}

export class ChangePasswordDto {
  @ApiProperty({ minLength: MIN_PASSWORD })
  @IsString()
  @Length(MIN_PASSWORD, 200, { message: PASSWORD_MESSAGE })
  password: string;

  @ApiPropertyOptional({ description: 'Obligatoria al cambiar la contraseña PROPIA' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  currentPassword?: string;
}
