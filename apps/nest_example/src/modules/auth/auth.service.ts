import { PasswordHasher, TokenService } from '@nestjs/authentication';
import {
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { AuthResponse, TokenPairResponse } from './dto/auth-response.schema.js';
import type { LoginInput } from './dto/login.schema.js';
import type { RegisterInput } from './dto/register.schema.js';
import { UsersService, type UserRow } from '../users/users.service.js';

@Injectable()
export class AuthService {
  constructor(
    private readonly users: UsersService,
    private readonly tokenService: TokenService,
    private readonly passwordHasher: PasswordHasher,
  ) {}

  async register(input: RegisterInput): Promise<AuthResponse> {
    const existing = await this.users.findByEmail(input.email);
    if (existing) {
      throw new ConflictException('该邮箱已注册');
    }

    const passwordHash = await this.passwordHasher.hash(input.password);
    const user = await this.users.create({
      name: input.name,
      email: input.email,
      passwordHash,
    });

    return this.issueAuthResponse(user);
  }

  async login(input: LoginInput): Promise<AuthResponse> {
    const user = await this.users.findByEmailWithPassword(input.email);
    const passwordOk = await this.passwordHasher.verify(
      input.password,
      user?.passwordHash,
    );

    if (!user || !passwordOk) {
      throw new UnauthorizedException('邮箱或密码错误');
    }

    if (this.passwordHasher.needsRehash(user.passwordHash)) {
      await this.users.updatePasswordHash(
        user.id,
        await this.passwordHasher.hash(input.password),
      );
    }

    return this.issueAuthResponse(user);
  }

  async refresh(refreshToken: string): Promise<TokenPairResponse> {
    const pair = await this.tokenService.refresh(refreshToken);
    return { ...pair, tokenType: 'Bearer' };
  }

  async logout(refreshToken?: string): Promise<{ success: true }> {
    if (refreshToken) {
      await this.tokenService.revoke(refreshToken);
    }
    return { success: true };
  }

  private async issueAuthResponse(user: UserRow): Promise<AuthResponse> {
    const tokens = await this.tokenService.issue(user.id, {
      method: 'password',
    });

    return {
      ...tokens,
      tokenType: 'Bearer',
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        avatarUrl: user.avatarUrl,
      },
    };
  }
}
