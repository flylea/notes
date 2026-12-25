import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { paginatedSchema, wrappedSchema } from '../../common/dto/pagination.schema.js';
import type { AuthUser } from '../../common/types/auth-user.js';
import { AccountPolicy } from '../users/account.policy.js';
import { BookingPolicy } from './booking.policy.js';
import { BookingsService } from './bookings.service.js';
import {
  bookingDetailResponseSchema,
  bookingResponseSchema,
} from './dto/booking-response.schema.js';
import { type CreateBookingInput, createBookingSchema } from './dto/create-booking.schema.js';
import { type QueryBookingsInput, queryBookingsSchema } from './dto/query-bookings.schema.js';
import { type RejectBookingInput, rejectBookingSchema } from './dto/reject-booking.schema.js';

const bookingDoc = wrappedSchema(bookingResponseSchema);
const bookingDetailDoc = wrappedSchema(bookingDetailResponseSchema);
const bookingListDoc = paginatedSchema(bookingDetailResponseSchema);

@ApiTags('bookings')
@ApiBearerAuth('access-token')
@Controller('bookings')
export class BookingsController {
  constructor(private readonly bookingsService: BookingsService) {}

  @Post()
  @Can(AccountPolicy, 'authenticated')
  @ApiOperation({ summary: '创建预订（时间冲突校验）' })
  @ApiCreatedResponse({ standardSchema: bookingDoc })
  create(
    @Body({ schema: createBookingSchema }) dto: CreateBookingInput,
    @CurrentUser() user: AuthUser,
  ) {
    return this.bookingsService.create(dto, user);
  }

  @Get()
  @Can(AccountPolicy, 'authenticated')
  @ApiOperation({ summary: '预订列表（普通用户只看自己的）' })
  @ApiOkResponse({ standardSchema: bookingListDoc })
  findAll(
    @Query({ schema: queryBookingsSchema }) query: QueryBookingsInput,
    @CurrentUser() user: AuthUser,
  ) {
    return this.bookingsService.findAll(query, user);
  }

  @Get(':id')
  @Can(AccountPolicy, 'authenticated')
  @ApiOperation({ summary: '预订详情' })
  @ApiOkResponse({ standardSchema: bookingDetailDoc })
  findOne(
    @Param('id', { schema: z.uuid() }) id: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.bookingsService.findOne(id, user);
  }

  @Can(BookingPolicy, 'manage')
  @Patch(':id/approve')
  @ApiOperation({ summary: '审批通过（ADMIN）' })
  @ApiOkResponse({ standardSchema: bookingDoc })
  approve(@Param('id', { schema: z.uuid() }) id: string) {
    return this.bookingsService.approve(id);
  }

  @Can(BookingPolicy, 'manage')
  @Patch(':id/reject')
  @ApiOperation({ summary: '驳回预订（ADMIN）' })
  @ApiOkResponse({ standardSchema: bookingDoc })
  reject(
    @Param('id', { schema: z.uuid() }) id: string,
    @Body({ schema: rejectBookingSchema }) dto: RejectBookingInput,
  ) {
    return this.bookingsService.reject(id, dto);
  }

  @Patch(':id/cancel')
  @Can(AccountPolicy, 'authenticated')
  @ApiOperation({ summary: '取消预订（本人或 ADMIN）' })
  @ApiOkResponse({ standardSchema: bookingDoc })
  cancel(@Param('id', { schema: z.uuid() }) id: string, @CurrentUser() user: AuthUser) {
    return this.bookingsService.cancel(id, user);
  }
}
