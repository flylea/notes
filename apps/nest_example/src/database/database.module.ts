import { Global, Injectable, Module, type OnApplicationShutdown } from '@nestjs/common';
import { PRISMA } from './database.constants.js';
import { closeDb, db } from './prisma.js';

@Injectable()
class DatabaseLifecycle implements OnApplicationShutdown {
  async onApplicationShutdown(): Promise<void> {
    await closeDb();
  }
}

/**
 * 数据库模块：把 Prisma 8 客户端注册为全局 provider。
 * 客户端是惰性的 —— 应用启动时不会连接数据库，第一次查询才建立连接。
 */
@Global()
@Module({
  providers: [{ provide: PRISMA, useValue: db }, DatabaseLifecycle],
  exports: [PRISMA],
})
export class DatabaseModule {}
