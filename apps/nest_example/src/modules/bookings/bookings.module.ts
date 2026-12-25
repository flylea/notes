import { Module } from '@nestjs/common';
import { BookingPolicy } from './booking.policy.js';
import { BookingsController } from './bookings.controller.js';
import { BookingsService } from './bookings.service.js';

@Module({
  controllers: [BookingsController],
  providers: [BookingsService, BookingPolicy],
  exports: [BookingsService],
})
export class BookingsModule {}
