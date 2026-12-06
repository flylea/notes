import type { NodeRequest } from '@nestjs/platform-node';

/** 请求经过 requestIdMiddleware 后一定带有 id。 */
export interface RequestWithId extends NodeRequest {
  id: string;
}
