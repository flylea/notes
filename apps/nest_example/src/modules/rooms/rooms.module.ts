import { Module } from '@nestjs/common';
import { RoomPolicy } from './room.policy.js';
import { RoomsController } from './rooms.controller.js';
import { RoomsService } from './rooms.service.js';

@Module({
  controllers: [RoomsController],
  providers: [RoomsService, RoomPolicy],
  exports: [RoomsService],
})
export class RoomsModule {}
