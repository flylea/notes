import { Public } from '@nestjs/authentication';
import { Controller, Get, Inject, ServiceUnavailableException } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { PRISMA } from './database/database.constants.js';
import type { Database } from './database/prisma.js';
import { RedisService } from './redis/redis.service.js';

@ApiTags('health')
@Controller()
export class AppController {
  constructor(
    @Inject(PRISMA) private readonly db: Database,
    private readonly redis: RedisService,
  ) {}

  @Public()
  @Get()
  @ApiOperation({ summary: '服务信息' })
  info() {
    return {
      name: 'meeting-booking-api',
      version: '1.0.0',
      docs: '/api/docs',
    };
  }

  @Public()
  @Get('health')
  @ApiOperation({ summary: '健康检查' })
  health() {
    return {
      status: 'ok',
      timestamp: new Date().toISOString(),
      uptime: Math.round(process.uptime()),
    };
  }

  @Public()
  @Get('health/live')
  @ApiOperation({ summary: '存活探针：进程仍在运行即可' })
  live() {
    return { status: 'ok' };
  }

  @Public()
  @Get('health/ready')
  @ApiOperation({ summary: '就绪探针：检查必要依赖 PostgreSQL 与可选 Redis' })
  async ready() {
    try {
      const plan = this.db.raw.sql`SELECT 1 AS ok`
        .returnsRow({ ok: { codecId: 'pg/int4@1', nullable: false } })
        .build();
      await this.db.query(plan);
    } catch {
      throw new ServiceUnavailableException('数据库暂不可用');
    }

    return {
      status: 'ok',
      checks: {
        database: 'up',
        redis: this.redis.isAvailable ? 'up' : 'disabled',
      },
    };
  }
}
