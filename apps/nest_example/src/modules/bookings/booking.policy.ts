import { Policy } from '@nestjs/authorization';
import { Role } from '../../common/enums.js';
import type { AuthUser } from '../../common/types/auth-user.js';
import type { BookingRow } from './bookings.service.js';

@Policy()
export class BookingPolicy {
  manage(user: AuthUser | null): boolean {
    return user?.role === Role.ADMIN;
  }

  view(user: AuthUser | null, booking: BookingRow): boolean {
    return user !== null && (user.role === Role.ADMIN || booking.userId === user.id);
  }

  cancel(user: AuthUser | null, booking: BookingRow): boolean {
    return this.view(user, booking);
  }
}
