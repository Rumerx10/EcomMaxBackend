import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import {
  fakeContext,
  fakeRequest,
} from '../../common/testing/execution-context.js';
import type { PlatformAuthService } from './platform-auth.service.js';
import { PlatformGuard } from './platform.guard.js';

const KEY = 'platform-key-that-is-long-enough-0123456789';
const admin = {
  id: 'admin-1',
  name: 'Platform owner',
  username: 'superadmin',
  lastLoginAt: null,
  createdAt: new Date(),
};

describe('PlatformGuard', () => {
  const authenticate = vi.fn();
  const guardWith = (key?: string) =>
    new PlatformGuard(
      { authenticate } as unknown as PlatformAuthService,
      { get: () => key } as unknown as ConfigService<any, true>,
    );

  const run = async (guard: PlatformGuard, headers: Record<string, string>) => {
    const request: Record<string, any> = fakeRequest(headers);
    const result = await guard.canActivate(fakeContext(request));
    return { result, admin: request.platformAdmin };
  };

  beforeEach(() => {
    authenticate.mockReset();
  });

  it('lets a signed-in superadmin through and remembers who it is', async () => {
    authenticate.mockResolvedValue(admin);
    const { result, admin: seen } = await run(guardWith(KEY), {
      authorization: 'Bearer token-1',
    });
    expect(result).toBe(true);
    expect(seen).toEqual(admin);
    expect(authenticate).toHaveBeenCalledWith('token-1');
  });

  it('passes on a refused token as 401, without trying the key', async () => {
    authenticate.mockRejectedValue(new UnauthorizedException());
    await expect(
      run(guardWith(KEY), {
        authorization: 'Bearer stale',
        'x-platform-key': KEY,
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('accepts the platform key, with no admin attached', async () => {
    const { result, admin: seen } = await run(guardWith(KEY), {
      'x-platform-key': KEY,
    });
    expect(result).toBe(true);
    expect(seen).toBeNull();
  });

  it('refuses a wrong key, or any key when keys are switched off', async () => {
    await expect(
      run(guardWith(KEY), { 'x-platform-key': `${KEY}x` }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      run(guardWith(undefined), { 'x-platform-key': KEY }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('asks for a sign-in when nothing is sent', async () => {
    await expect(run(guardWith(KEY), {})).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });
});
