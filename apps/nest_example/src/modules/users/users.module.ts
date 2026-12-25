import { Module } from '@nestjs/common';
import { AccountPolicy } from './account.policy.js';
import { UsersController } from './users.controller.js';
import { UsersService } from './users.service.js';

@Module({
  controllers: [UsersController],
  providers: [UsersService, AccountPolicy],
  exports: [UsersService, AccountPolicy],
})
export class UsersModule {}
