import { Policy } from '@nestjs/authorization';
import { Role } from '../../common/enums.js';
import type { AuthUser } from '../../common/types/auth-user.js';

@Policy()
export class RoomPolicy {
  manage(user: AuthUser | null): boolean {
    return user?.role === Role.ADMIN;
  }
}
