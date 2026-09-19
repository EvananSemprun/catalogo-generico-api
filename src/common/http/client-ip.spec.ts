import type { Request } from 'express';
import { getClientIp } from './client-ip.js';

const fakeRequest = (headers: Record<string, string>, ip?: string) =>
  ({ headers, ip, socket: { remoteAddress: '127.0.0.1' } }) as unknown as Request;

describe('getClientIp', () => {
  it('prioriza cf-connecting-ip sobre la IP de la conexión', () => {
    expect(getClientIp(fakeRequest({ 'cf-connecting-ip': '203.0.113.7' }, '127.0.0.1'))).toBe(
      '203.0.113.7',
    );
  });

  it('cae a req.ip (trust proxy) si no hay header de Cloudflare', () => {
    expect(getClientIp(fakeRequest({}, '198.51.100.4'))).toBe('198.51.100.4');
  });

  it('ignora un cf-connecting-ip vacío', () => {
    expect(getClientIp(fakeRequest({ 'cf-connecting-ip': '  ' }, '198.51.100.4'))).toBe(
      '198.51.100.4',
    );
  });

  it('usa la IP del socket como último recurso', () => {
    expect(getClientIp(fakeRequest({}))).toBe('127.0.0.1');
  });
});
