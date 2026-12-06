import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { NodeRequest } from '@nestjs/platform-node';
import type { AuthUser } from '../types/auth-user.js';

/** 取出 JwtStrategy.validate() 返回的用户对象。 */
export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthUser => {
    const request = context.switchToHttp().getRequest<NodeRequest & { user: AuthUser }>();
    return request.user;
  },
);
