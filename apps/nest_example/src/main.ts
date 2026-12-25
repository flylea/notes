import 'reflect-metadata';
import { Logger, StandardSchemaValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { NodeAdapter } from '@nestjs/platform-node';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { AppModule } from './app.module.js';
import { requestIdMiddleware } from './common/middleware/request-id.middleware.js';

const bootstrap = async (): Promise<void> => {
  const app = await NestFactory.create(AppModule, new NodeAdapter());
  const config = app.get(ConfigService);
  const logger = new Logger('Bootstrap');
  const isProduction = config.get<string>('environment') === 'production';

  app.setGlobalPrefix('api');
  // 生产用默认 CSP；开发为了 Swagger UI 放宽，文档只在非生产环境注册。
  app.use(isProduction ? helmet() : helmet({ contentSecurityPolicy: false }));
  app.use(requestIdMiddleware);

  const corsOrigins = config.get<string[]>('corsOrigins') ?? [];
  app.enableCors({
    origin: corsOrigins.length > 0 ? corsOrigins : false,
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'x-request-id'],
    exposedHeaders: ['x-request-id'],
  });

  // zod schema 挂在参数装饰器上（@Body({ schema }) 等），由内置管道统一校验/转换。
  app.useGlobalPipes(new StandardSchemaValidationPipe());
  app.enableShutdownHooks();

  const swaggerConfig = new DocumentBuilder()
    .setTitle('会议室预订系统 API')
    .setDescription(
      'NestJS 12 学习记录 · 会议室预订系统参考实现。\n\n' +
        '成功响应统一为 `{ data, meta? }`，错误统一为 `{ statusCode, message, error, requestId }`。',
    )
    .setVersion('1.0.0')
    .addBearerAuth(
      { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
      'access-token',
    )
    .build();
  if (!isProduction) {
    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('api/docs', app, document);
  }

  const port = config.get<number>('port') ?? 3000;
  await app.listen(port, '0.0.0.0');

  logger.log(`API 已启动：http://localhost:${port}/api`);
  if (!isProduction) {
    logger.log(`Swagger 文档：http://localhost:${port}/api/docs`);
  }
  logger.log(`健康检查：http://localhost:${port}/api/health`);
};

await bootstrap();
