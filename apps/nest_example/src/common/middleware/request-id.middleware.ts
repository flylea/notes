import { randomUUID } from 'node:crypto';
import type { NodeRequest, NodeResponse } from '@nestjs/platform-node';
import type { RequestWithId } from '../types/request-with-id.js';

/**
 * 为每个请求生成 requestId：
 * - 优先复用客户端传入的 x-request-id（限制长度，避免日志注入）
 * - 写回响应头，便于前端/网关串联日志
 */
export const requestIdMiddleware = (req: NodeRequest, res: NodeResponse, next: () => void): void => {
  const raw = req.get('x-request-id');
  const incoming = Array.isArray(raw) ? raw[0] : raw;
  const requestId = incoming && incoming.length <= 128 ? incoming : randomUUID();

  (req as RequestWithId).id = requestId;
  res.setHeader('x-request-id', requestId);
  next();
};
