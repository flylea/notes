# 08.17 Redis + 高德地图，实现附近的充电宝

很多人都打过车。打车软件会根据你的位置，搜出附近的车辆：

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/0cc1b4c36782437a8dfdcd6495161e30~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=696&h=924&s=462559&e=png&b=f7f2ee)

共享充电宝也一样。打开 App，地图上会显示你附近的柜机：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/162332a323994cd0adc59478b4524747~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1080&h=1414&s=485485&e=jpg&b=f7f5f2)

搜索附近的酒店、餐厅、加油站，也是同一类需求。

那这种“附近”的功能怎么实现？

答案可以用 Redis 的 GEO 数据结构。

很多人对 Redis 的认识停在缓存：数据库查出来的数据放 Redis，下次直接读 Redis。

缓存确实是 Redis 最常见的用途。

但 Redis 还能存很多临时数据，比如验证码、token、限流计数。

它是 key-value 数据库，value 有很多类型：

- string：存数字、字符串，比如验证码。
- hash：存一个对象，比如用户会话。
- set：存去重后的集合，比如关注关系。
- zset：带分数的集合，比如排行榜。
- list：存列表和队列。
- geo：存经纬度，支持距离计算和半径搜索。

“附近的充电宝”就用到了 geo。

## 先用命令看清楚

在 RedisInsight 里执行：

```redis
geoadd loc 13.361389 38.115556 guangguang
geoadd loc 15.087269 37.502669 dongdong
```

这段 `geoadd` 的参数顺序是经度、纬度、成员名。

点击刷新，可以看到 `loc` 这个 key：

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/f653c454fac34e618576ea33c9e4a5b2~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1448&h=650&s=88500&e=png&b=181818)

算两个点之间的距离：

```redis
geodist loc guangguang dongdong km
```

【预期输出】约 `166.2742` 公里。

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/2e02e4b19c5e4a2fae164a35701b2912~tplv-k3u1fbpfcp-watermark.image)

按半径搜索：

```redis
georadius loc 15 37 100 km
georadius loc 15 37 200 km
```

【预期输出】100 公里内只搜到一个点，200 公里内搜到两个点。

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/1a259b3ff0314f5386c66eb5abc5b65d~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=440&h=368&s=27172&e=png&b=020202)

知道这两个命令，功能就能拆出来了。

服务端提供两个接口：

- 柜机上报位置，把经纬度写进 Redis。
- 用户搜索附近，按当前位置和半径查 Redis。

前端拿到结果后，用高德地图画出 marker 和搜索半径：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/50accb5e2298400bb92f97bab49cb5ad~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image#?w=1636&h=1226&s=3894495&e=gif&f=44&b=f5eee3)

后端和前端怎么配合，到这里就清楚了。

下面写代码。

## 创建 Nest 项目

```bash
pnpm dlx @nestjs/cli@12 new nearby-search --package-manager pnpm --skip-tests
cd nearby-search
pnpm add ioredis@6 @nestjs/platform-node@^12.6.3
```

上面命令创建项目并装好依赖。入口换成 NodeAdapter：

```ts
// src/main.ts
import { NestFactory } from '@nestjs/core';
import { NestNodeApplication, NodeAdapter } from '@nestjs/platform-node';
import { AppModule } from './app.module.js';

const app = await NestFactory.create<NestNodeApplication>(
  AppModule,
  new NodeAdapter(),
);

app.enableCors();

await app.listen(process.env.PORT ?? 3000);
```

这段入口代码调用 `app.enableCors()`，让本地 React 开发服务器可以访问接口。

创建 Redis 模块：

```bash
pnpm exec nest g module redis
pnpm exec nest g service redis --no-spec
```

上面的命令生成模块和 service 文件。下面写连接代码。

## 封装 Redis

先注册连接：

```ts
// src/redis/redis.module.ts
import { Global, Module } from '@nestjs/common';
import { Redis } from 'ioredis';
import { RedisService } from './redis.service.js';

@Global()
@Module({
  providers: [
    RedisService,
    {
      provide: 'REDIS_CLIENT',
      useFactory: async () => {
        const client = new Redis(
          process.env.REDIS_URL ?? 'redis://127.0.0.1:6379',
        );

        client.on('error', (error) => {
          console.error('Redis Client Error', error);
        });

        await client.connect();
        return client;
      },
    },
  ],
  exports: [RedisService],
})
export class RedisModule {}
```

这段模块代码用 `@Global()` 让别的模块不用反复 import。

然后封装 GEO 方法：

```ts
// src/redis/redis.service.ts
import { Inject, Injectable } from '@nestjs/common';
import type { Redis } from 'ioredis';

export interface Position {
  name: string;
  longitude: number;
  latitude: number;
}

@Injectable()
export class RedisService {
  constructor(@Inject('REDIS_CLIENT') private readonly redis: Redis) {}

  async geoAdd(
    key: string,
    posName: string,
    longitude: number,
    latitude: number,
  ): Promise<number> {
    return this.redis.geoadd(key, longitude, latitude, posName);
  }

  async geoPos(key: string, posName: string): Promise<Position | null> {
    const result = await this.redis.geopos(key, posName);
    const first = result[0];

    if (!first) {
      return null;
    }

    return {
      name: posName,
      longitude: Number(first[0]),
      latitude: Number(first[1]),
    };
  }

  async geoList(key: string): Promise<Position[]> {
    const names = await this.redis.zrange(key, 0, -1);
    const list: Position[] = [];

    for (const name of names) {
      const position = await this.geoPos(key, name);
      if (position) {
        list.push(position);
      }
    }

    return list;
  }

  async geoSearch(
    key: string,
    longitude: number,
    latitude: number,
    radius: number,
  ): Promise<Position[]> {
    const names = (await this.redis.call(
      'GEOSEARCH',
      key,
      'FROMLONLAT',
      longitude,
      latitude,
      'BYRADIUS',
      radius,
      'km',
      'ASC',
    )) as string[];

    const list: Position[] = [];
    for (const name of names) {
      const position = await this.geoPos(key, name);
      if (position) {
        list.push(position);
      }
    }

    return list;
  }
}
```

这段 service 封装了 GEO 的写入、查询和搜索。`geoadd` 写入一个位置。

`geopos` 取一个成员的经纬度。

`zrange` 能列出 GEO key 里的全部成员，因为 GEO 底层就是 zset。

`GEOSEARCH` 按圆心、半径和单位搜索。`GEORADIUS` 已经标记为废弃，新代码用 `GEOSEARCH`。

`ioredis` 通过 `call` 直接发原生命令，参数顺序和 Redis 文档一致。

## 提供四个接口

```ts
// src/app.controller.ts
import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { AppService } from './app.service.js';
import { RedisService } from './redis/redis.service.js';

interface AddPositionInput {
  name: string;
  longitude: number;
  latitude: number;
}

@Controller()
export class AppController {
  constructor(
    private readonly appService: AppService,
    private readonly redisService: RedisService,
  ) {}

  @Get()
  getHello(): string {
    return this.appService.getHello();
  }

  @Post('positions')
  async addPosition(@Body() body: AddPositionInput) {
    const longitude = Number(body.longitude);
    const latitude = Number(body.latitude);

    if (
      !body.name ||
      !Number.isFinite(longitude) ||
      !Number.isFinite(latitude)
    ) {
      throw new BadRequestException('位置信息不全');
    }

    await this.redisService.geoAdd(
      'positions',
      body.name,
      longitude,
      latitude,
    );

    return {
      message: '添加成功',
      statusCode: 201,
    };
  }

  @Get('positions')
  allPositions() {
    return this.redisService.geoList('positions');
  }

  @Get('positions/:name')
  position(@Param('name') name: string) {
    return this.redisService.geoPos('positions', name);
  }

  @Get('nearby')
  nearbySearch(
    @Query('longitude') longitudeText: string,
    @Query('latitude') latitudeText: string,
    @Query('radius') radiusText: string,
  ) {
    const longitude = Number(longitudeText);
    const latitude = Number(latitudeText);
    const radius = Number(radiusText);

    if (!Number.isFinite(longitude) || !Number.isFinite(latitude)) {
      throw new BadRequestException('缺少位置信息');
    }

    if (!Number.isFinite(radius) || radius <= 0) {
      throw new BadRequestException('缺少搜索半径');
    }

    return this.redisService.geoSearch(
      'positions',
      longitude,
      latitude,
      radius,
    );
  }
}
```

上面的 controller 把四个操作暴露成 HTTP 接口。四个接口分别负责：

- `POST /positions`：柜机上报位置。
- `GET /positions`：查看全部柜机，调试用。
- `GET /positions/:name`：查看一台柜机的位置。
- `GET /nearby`：按经纬度和半径搜索。

启动：

```bash
pnpm start:dev
```

【预期输出】`Nest application successfully started`。

先添加几个北京的位置：

```bash
curl -X POST http://localhost:3000/positions \
  -H 'Content-Type: application/json' \
  -d '{"name":"天安门","longitude":116.397444,"latitude":39.909183}'

curl -X POST http://localhost:3000/positions \
  -H 'Content-Type: application/json' \
  -d '{"name":"文化宫科技馆","longitude":116.3993,"latitude":39.908578}'

curl -X POST http://localhost:3000/positions \
  -H 'Content-Type: application/json' \
  -d '{"name":"售票处","longitude":116.397283,"latitude":39.90943}'

curl -X POST http://localhost:3000/positions \
  -H 'Content-Type: application/json' \
  -d '{"name":"故宫彩扩部","longitude":116.398002,"latitude":39.909175}'
```

【预期输出】每个请求都返回：

```json
{
  "message": "添加成功",
  "statusCode": 201
}
```

上面的响应表示位置已经写入 Redis。查看全部：

```bash
curl http://localhost:3000/positions
```

【预期输出】一个包含四个位置的数组，每项都有 `name`、`longitude` 和 `latitude`。

在 RedisInsight 里能看到 `positions` 这个 key：

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/2e114cfd7b084284b9f4baee1009746a~tplv-k3u1fbpfcp-watermark.image)

搜天安门附近 0.05 公里：

```bash
curl 'http://localhost:3000/nearby?longitude=116.397444&latitude=39.909183&radius=0.05'
```

【预期输出】能搜到故宫彩扩部等附近的点。

把半径改成 `0.04`，部分更远的点就不在结果里。

## 前端什么时候调用

页面打开时，先拿用户位置。

定位成功后，调用 `/nearby`：

```tsx
// web/src/NearbyPage.tsx
import { useEffect, useRef, useState } from 'react';
import axios from 'axios';

interface Position {
  name: string;
  longitude: number;
  latitude: number;
}

interface AMapMap {
  add(overlay: unknown): void;
  setFitView(): void;
}

interface AMapNamespace {
  Map: new (
    element: HTMLElement,
    options: { zoom: number; center: [number, number] },
  ) => AMapMap;
  Marker: new (options: {
    position: [number, number];
  }) => unknown;
  Circle: new (options: {
    center: [number, number];
    radius: number;
    strokeColor: string;
    fillColor: string;
    fillOpacity: number;
  }) => unknown;
}

declare global {
  interface Window {
    AMap: AMapNamespace;
  }
}

export function NearbyPage() {
  const mapRef = useRef<HTMLDivElement>(null);
  const [positions, setPositions] = useState<Position[]>([]);

  useEffect(() => {
    async function load() {
      const { data } = await axios.get<Position[]>(
        'http://localhost:3000/nearby',
        {
          params: {
            longitude: 116.397444,
            latitude: 39.909183,
            radius: 0.2,
          },
        },
      );

      setPositions(data);
    }

    void load();
  }, []);

  useEffect(() => {
    if (!mapRef.current || positions.length === 0) {
      return;
    }

    const map = new window.AMap.Map(mapRef.current, {
      zoom: 16,
      center: [116.397444, 39.909183],
    });

    positions.forEach((position) => {
      const marker = new window.AMap.Marker({
        position: [position.longitude, position.latitude],
      });
      map.add(marker);
    });

    const circle = new window.AMap.Circle({
      center: [116.397444, 39.909183],
      radius: 200,
      strokeColor: '#f33',
      fillColor: '#ee2200',
      fillOpacity: 0.2,
    });

    map.add(circle);
    map.setFitView();
  }, [positions]);

  return <div ref={mapRef} style={{ width: '100%', height: 600 }} />;
}
```

这段前端代码里，第一次 `useEffect` 调接口。第二次 `useEffect` 等数据回来后画地图。

`positions` 是后端返回的柜机列表。每个点在高德地图上画一个 marker。

搜索半径用 `AMap.Circle` 画出来。

地图效果：

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/7857bdf3275f4f549619dae6cfb5d1f3~tplv-k3u1fbpfcp-watermark.image)

半径改小，圈和结果都会变少：

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/498e4b77aee8419fb8d10b3d06a4861a~tplv-k3u1fbpfcp-watermark.image)

## 坐标必须统一

高德地图用的是 GCJ-02 坐标。

手机 GPS 或浏览器 `navigator.geolocation` 给的是 WGS-84。

两套坐标在同一个城市可能相差几百米。

所以入库前要先统一成 GCJ-02，或者让前端直接用高德定位，拿到的就是 GCJ-02。

Redis 里只存一种坐标。数据库也存同一种。

不要在查询时临时转换。坐标一旦混了，问题很难查。

另外，`geoadd` 的经度在前、纬度在后。

写反了不会报错，点会出现在几千公里外。

## 参考链接

- [Redis GEO 命令](https://redis.io/docs/latest/commands/geoadd/)：写入经纬度坐标。
- [Redis GEOSEARCH](https://redis.io/docs/latest/commands/geosearch/)：按半径和矩形范围查询。
- [高德地图 JS API](https://lbs.amap.com/api/javascript-api-v2/getting-started)：获取 GCJ-02 坐标。

<!-- chapter-nav:start -->
---

← [08.16 面试题：说说 Redis 的应用场景](./083-Redis面试题.md) · [返回教程目录](./README.md) · [08.18 基于 Redis 实现王者荣耀段位排行榜](./085-基于Redis实现王者荣耀段位排行榜.md) →
<!-- chapter-nav:end -->
