import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { getRepositoryToken } from '@nestjs/typeorm';
import { UnauthorizedException } from '@nestjs/common';
import { JwtStrategy } from './jwt.strategy';
import { User, UserRole } from '../entities/user.entity';
import { JwtPayload } from '../jwt-payload.interface';

describe('JwtStrategy', () => {
  let strategy: JwtStrategy;
  let userRepo: jest.Mocked<any>;

  const payload: JwtPayload = {
    sub: 'user-1',
    email: 'viewer@example.com',
    role: UserRole.VIEWER,
  };

  beforeEach(async () => {
    userRepo = { findOne: jest.fn() };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        JwtStrategy,
        {
          provide: ConfigService,
          useValue: { get: () => 'test-secret-at-least-16-characters' },
        },
        { provide: getRepositoryToken(User), useValue: userRepo },
      ],
    }).compile();

    strategy = module.get(JwtStrategy);
  });

  it('looks the user up by the token subject', async () => {
    userRepo.findOne.mockResolvedValue({
      id: 'user-1',
      email: 'viewer@example.com',
      role: UserRole.VIEWER,
    });

    await strategy.validate(payload);

    expect(userRepo.findOne).toHaveBeenCalledWith({
      where: { id: payload.sub },
    });
  });

  it('returns the shape that becomes request.user', async () => {
    userRepo.findOne.mockResolvedValue({
      id: 'user-1',
      email: 'viewer@example.com',
      role: UserRole.VIEWER,
      passwordHash: 'should-not-be-returned',
    });

    const result = await strategy.validate(payload);

    expect(result).toEqual({
      id: 'user-1',
      email: 'viewer@example.com',
      role: UserRole.VIEWER,
    });
    expect(result).not.toHaveProperty('passwordHash');
  });

  it('trusts the database role over the token claim', async () => {
    // The token was issued while this user was a viewer; they are now an admin.
    userRepo.findOne.mockResolvedValue({
      id: 'user-1',
      email: 'viewer@example.com',
      role: UserRole.ADMIN,
    });

    const result = await strategy.validate(payload);

    expect(payload.role).toBe(UserRole.VIEWER);
    expect(result.role).toBe(UserRole.ADMIN);
  });

  it('rejects a token whose user no longer exists', async () => {
    userRepo.findOne.mockResolvedValue(null);

    await expect(strategy.validate(payload)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });
});
