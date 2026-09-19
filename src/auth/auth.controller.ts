import { Body, Controller, Get, HttpCode, HttpStatus, Post, Res } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { Throttle, minutes } from '@nestjs/throttler';
import type { Response } from 'express';
import { AuthService } from './auth.service.js';
import { SessionAdmin } from './auth.view.js';
import { CurrentAdmin } from './current-admin.decorator.js';
import { LoginDto } from './dto/login.dto.js';
import { Public } from './public.decorator.js';
import { SESSION_COOKIE, sessionCookieOptions } from './session-cookie.js';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  /** 5 intentos cada 15 minutos por IP real: frena la fuerza bruta sin molestar al dueño. */
  @Public()
  @Throttle({ default: { limit: 5, ttl: minutes(15) } })
  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(
    @Body() dto: LoginDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<SessionAdmin> {
    const { admin, token } = await this.auth.login(dto.email, dto.password);
    res.cookie(SESSION_COOKIE, token, sessionCookieOptions());
    return admin;
  }

  @ApiCookieAuth('session')
  @Get('me')
  me(@CurrentAdmin() admin: SessionAdmin): SessionAdmin {
    return admin;
  }

  @Public()
  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  logout(@Res({ passthrough: true }) res: Response): void {
    const { maxAge: _ignored, ...options } = sessionCookieOptions();
    res.clearCookie(SESSION_COOKIE, options);
  }
}
