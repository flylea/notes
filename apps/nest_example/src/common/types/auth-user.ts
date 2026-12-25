import type { Role } from '../enums.js';

/**
 * 认证守卫验证 access token 后交给业务代码的用户信息。
 * 不要在这里放 passwordHash 等敏感字段。
 */
export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: Role;
  avatarUrl: string | null;
}

declare module '@nestjs/authentication' {
  interface AuthenticationTypes {
    user: AuthUser;
  }
}
