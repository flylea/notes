# 11.01 用 Swagger 自动生成 API 文档

后端开发完接口后，需要给前端一份接口文档，描述有哪些接口，是 GET 还是 POST，有哪些参数，响应是什么。

但是写完代码后再去单独写一份这样的文档还是很麻烦的，并且改动接口之后也要同步去修改接口文档。

能不能自动生成 API 接口文档呢？

是可以的，就是这节要讲的 Swagger。

我们新建个项目：

```bash
pnpm dlx @nestjs/cli@12 new swagger-demo \
  --package-manager pnpm \
  --skip-tests \
  --no-observe \
  --skills none
```

`--no-observe` 关掉 CLI 的观察模式。命令结束后，终端会创建 `swagger-demo` 目录；如果提示目录已存在，换一个项目名再跑。

安装 Swagger 的包：

```bash
pnpm add @nestjs/swagger
```

Swagger 不在 Nest 核心里，单独安装后，`@nestjs/swagger` 才能提供 `DocumentBuilder` 和 `SwaggerModule`。

然后在 `src/main.ts` 里加上文档配置：

```ts
import { NestFactory } from '@nestjs/core';
import { NodeAdapter } from '@nestjs/platform-node';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module.js';

const app = await NestFactory.create(AppModule, new NodeAdapter());

const config = new DocumentBuilder()
  .setTitle('Test example')
  .setDescription('The API description')
  .setVersion('1.0')
  .addTag('test')
  .build();

const document = SwaggerModule.createDocument(app, config);
SwaggerModule.setup('doc', app, document);

await app.listen(process.env.PORT ?? 3000);
```

通过 `DocumentBuilder` 创建 `config`。

然后用 `SwaggerModule.createDocument` 根据 `config` 创建文档。

之后用 `SwaggerModule.setup` 指定在哪个路径可以访问文档。

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/6c645be06c5b4a17b5559a461ab31592~tplv-k3u1fbpfcp-watermark.image?)

跑起来试试：

```bash
pnpm start:dev
```

启动成功后，终端会打印 `Nest application successfully started`。如果访问页面是 404，先检查 `SwaggerModule.setup('doc', ...)` 的路径是不是写成了别的值。

路径写错时页面会直接报 404；把 `doc` 改成别的值后，访问地址也要一起改。

访问 `http://localhost:3000/doc` 就可以看到 Swagger 的 API 文档了：

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/e8b17204d5704ab6ad958322794bb88d~tplv-k3u1fbpfcp-watermark.image?)

和 `DocumentBuilder` 填的配置的对应关系如下：

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/945dc014c5984efb9736936dc06507b8~tplv-k3u1fbpfcp-watermark.image?)

现在只有一个接口，调用会返回 `hello world`：

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/517ff7aef95d45eb808e1de8b20bcf73~tplv-k3u1fbpfcp-watermark.image?)

点击 `Try it out`，再点击 `Execute`，就可以看到返回的响应体和 header：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/4e13e86f9de74368b7453cabcb54fc95~tplv-k3u1fbpfcp-watermark.image?)

我们在 `AppController` 加几个接口试试：

`src/app.controller.ts`

```ts
import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
} from '@nestjs/common';
import { AppService } from './app.service.js';

@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  @Get()
  getHello(): string {
    return this.appService.getHello();
  }

  @Get('aaa')
  aaa(@Query('a1') a1: string, @Query('a2') a2: string): string {
    console.log(a1, a2);
    return 'aaa success';
  }

  @Get('bbb/:id')
  bbb(@Param('id', ParseIntPipe) id: number): string {
    console.log(id);
    return 'bbb success';
  }

  @Post('ccc')
  ccc(@Body('ccc') ccc: unknown): string {
    console.log(ccc);
    return 'ccc success';
  }
}
```

加了一个有 query 参数、一个有 param 参数、一个有 body 参数的接口。

刷新下可以看到，这几个接口都列出来了：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/cfd5095e658f45e68550100fb4ac439d~tplv-k3u1fbpfcp-watermark.image?)

但是都没有 param 的描述和 response 的描述：

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/92a96da2278c45c5a9fb83dad8e8ad9c~tplv-k3u1fbpfcp-watermark.image?)

这时就需要我们手动标注了：

```ts
import { HttpStatus } from '@nestjs/common';
import { ApiOperation, ApiResponse } from '@nestjs/swagger';

@ApiOperation({ summary: '示例 aaa', description: 'aaa 描述' })
@ApiResponse({
  status: HttpStatus.OK,
  description: 'aaa 成功',
  type: String,
})
@Get('aaa')
aaa(@Query('a1') a1: string, @Query('a2') a2: string): string {
  console.log(a1, a2);
  return 'aaa success';
}
```

给 `aaa` 接口添加 `@ApiOperation` 和 `@ApiResponse` 装饰器。

这俩分别是指定这个接口的描述、接口的响应的。

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/dc02071eead047c9a037c29fa5d197a0~tplv-k3u1fbpfcp-watermark.image?)

再加上 `@ApiQuery` 来添加 query 参数的说明：

```ts
import { ApiQuery } from '@nestjs/swagger';

@ApiQuery({
  name: 'a1',
  type: String,
  description: 'a1 param',
  required: false,
  example: '1111',
})
@ApiQuery({
  name: 'a2',
  type: Number,
  description: 'a2 param',
  required: true,
  example: 2222,
})
@Get('aaa')
aaa(@Query('a1') a1: string, @Query('a2') a2: string): string {
  console.log(a1, a2);
  return 'aaa success';
}
```

这里声明了两个 query 参数：`a1` 可选、`a2` 必填。页面会按这两个声明生成输入框，参数名必须和方法里的 `@Query('a1')` 对得上。

刷新下，可以看到 Swagger 文档里出现了这两个参数的说明：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/0be733a2a8eb4701b4dcc4f7b4dcbf4e~tplv-k3u1fbpfcp-watermark.image?)

点击 `Try it out` 和 `Execute`，就可以看到发送了请求并返回了响应：

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/05da071c7fcb46b9a3da7a347735529c~tplv-k3u1fbpfcp-watermark.image?)

这样，一个接口就描述完了：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/5427ccb8ee86457ea1059b164eff0b30~tplv-k3u1fbpfcp-watermark.image?)

通过 `@ApiOperation` 描述接口的信息，`@ApiResponse` 描述返回值信息，`@ApiQuery` 描述 query 参数信息。

就能生成对应的 Swagger 文档：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/4360aa09d0a446d2bfa7039ea93a2f82~tplv-k3u1fbpfcp-watermark.image?)

我们接着来生成 `bbb` 接口的 Swagger 文档：

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/ea2eee5a5bc846a18f17590b9e88fbfe~tplv-k3u1fbpfcp-watermark.image?)

这里用到的是 `@ApiParam`，而不是 `@ApiQuery`，其余部分一样：

```ts
import { HttpStatus, UnauthorizedException } from '@nestjs/common';
import {
  ApiOperation,
  ApiParam,
  ApiResponse,
} from '@nestjs/swagger';

@ApiOperation({ summary: '示例 bbb', description: 'bbb 描述' })
@ApiResponse({
  status: HttpStatus.OK,
  description: 'bbb 成功',
  type: String,
})
@ApiParam({
  name: 'id',
  description: 'ID',
  required: true,
  example: 222,
})
@Get('bbb/:id')
bbb(@Param('id', ParseIntPipe) id: number): string {
  console.log(id);

  if (id !== 111) {
    throw new UnauthorizedException();
  }

  return 'bbb success';
}
```

刷新可以看到 `bbb` 接口的文档：

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/928e4e0819c64c60a839dc77b203fba8~tplv-k3u1fbpfcp-watermark.image?)

那如果 `id` 不合法的时候，返回了一个 401 的响应呢？

那就再加一个 `@ApiResponse`：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/dbebbca1221c4ff1bcb7f07bb0087faa~tplv-k3u1fbpfcp-watermark.image?)

```ts
@ApiOperation({ summary: '示例 bbb', description: 'bbb 描述' })
@ApiResponse({
  status: HttpStatus.OK,
  description: 'bbb 成功',
  type: String,
})
@ApiResponse({
  status: HttpStatus.UNAUTHORIZED,
  description: 'id 不合法',
})
@ApiParam({
  name: 'id',
  description: 'ID',
  required: true,
  example: 222,
})
@Get('bbb/:id')
bbb(@Param('id', ParseIntPipe) id: number): string {
  console.log(id);

  if (id !== 111) {
    throw new UnauthorizedException();
  }

  return 'bbb success';
}
```

刷新下，可以看到 Swagger 文档标识出了这两种响应：

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/d1e6369dab694daeb2afbc546cfa201b~tplv-k3u1fbpfcp-watermark.image?)

然后再来写 `ccc` 接口的文档。

`ccc` 接收的是请求体的参数，我们创建个 `CccDto`。

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/185022403c7a4b05bcb40432470b2e50~tplv-k3u1fbpfcp-watermark.image?)

`src/ccc.dto.ts`

```ts
export class CccDto {
  aaa!: string;
  bbb?: number;
  ccc!: string[];
}
```

`CccDto` 现在只是普通的 TypeScript 类。Swagger 能从属性名推断类型，但还看不到长度、枚举和示例，所以下一步要补 `@ApiProperty`。

接收参数通过 DTO 来接收，而返回值放在 VO 里：

```ts
@Post('ccc')
ccc(@Body('ccc') ccc: CccDto) {
  console.log(ccc);

  return {
    aaa: 111,
    bbb: 222,
  };
}
```

创建个 VO 的 class：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/d057b89a9f934284bdc503a5ab75cb63~tplv-k3u1fbpfcp-watermark.image?)

`src/ccc.vo.ts`

```ts
export class CccVo {
  aaa!: number;
  bbb!: number;
}
```

这个 VO 只负责返回结构，字段类型会映射成响应 schema。它和数据库实体不是一回事，数据库字段变化时不要直接把实体拿来当返回对象。

返回值就可以改成这样了：

```ts
@Post('ccc')
ccc(@Body('ccc') ccc: CccDto): CccVo {
  console.log(ccc);

  const vo = new CccVo();
  vo.aaa = 111;
  vo.bbb = 222;
  return vo;
}
```

这里的 DTO、VO 随便搜一下就能查到解释：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/7b8dc9e339e846f19a8129d2836abd43~tplv-k3u1fbpfcp-watermark.image?)

在 Nest 里要能清楚地区分 DTO、VO、Entity 的区别：

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/edaa8bcb7b60410381818bb437fc9e9e~tplv-k3u1fbpfcp-watermark.image?)

DTO 是 Data Transfer Object，用于参数的接收。

VO 是 View Object，用于返回给视图的数据的封装。

而 Entity 是和数据库表对应的实体类。

然后我们继续来写 `ccc` 接口的 Swagger 文档。

很容易想到，body 的描述是通过 `@ApiBody` 装饰器：

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/39542f0b140443f185e16d6284e94628~tplv-k3u1fbpfcp-watermark.image?)

```ts
import { ApiBody, ApiOperation, ApiResponse } from '@nestjs/swagger';

@ApiOperation({ summary: '示例 ccc' })
@ApiResponse({
  status: HttpStatus.OK,
  description: 'ccc 成功',
  type: CccVo,
})
@ApiBody({
  type: CccDto,
})
@Post('ccc')
ccc(@Body('ccc') ccc: CccDto): CccVo {
  console.log(ccc);

  const vo = new CccVo();
  vo.aaa = 111;
  vo.bbb = 222;
  return vo;
}
```

刷新页面，你会看到除了接口外，还生成了两个 schema。

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/8d78231587744afbacb85f8c3c7fc3e9~tplv-k3u1fbpfcp-watermark.image?)

也就是说对象的响应会对应 Swagger 的 schema。

只不过现在 `CccDto`、`CccVo` 的 schema 没有内容，这是因为我们还没有标注。

在 `CccDto` 加一下：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/abb3e22b2a6447c8a5232f2a7e57c1cb~tplv-k3u1fbpfcp-watermark.image?)

`aaa`、`bbb`、`ccc` 通过 `@ApiProperty` 标识下，并且 `bbb` 是 `@ApiPropertyOptional`，也就是可选，这个和 `@ApiProperty({ required: false })` 等价。

`aaa` 可以传 enum 的值，取值范围是 `a1`、`a2`、`a3`。

同样，`CccVo` 也加一下：

```ts
import { ApiProperty } from '@nestjs/swagger';

export class CccVo {
  @ApiProperty({ name: 'aaa' })
  aaa!: number;

  @ApiProperty({ name: 'bbb' })
  bbb!: number;
}
```

刷新下，现在就可以看到 `CccDto`、`CccVo` 的 schema 有属性了：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/433d58322cd84bbf964323d28a4e7b74~tplv-k3u1fbpfcp-watermark.image?)

其中 `bbb` 是没有 `*` 的，代表可不传。

上面的接口部分也有了请求和响应的示例：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/cee6fce3f6d34449a210dbf71fe613f0~tplv-k3u1fbpfcp-watermark.image?)

点下 `Try it out`，可以自己编辑请求体：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/f08047115ad04ef9a5f8fabeec948dfa~tplv-k3u1fbpfcp-watermark.image?)

然后点击 `Execute` 就可以看到响应的内容和 header：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/d831fe310e9a41128c3c5f6e01bdbd24~tplv-k3u1fbpfcp-watermark.image?)

服务端也确实接收到了这个请求：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/89aa180b109e45688f5db458e6188dc9~tplv-k3u1fbpfcp-watermark.image?)

可以用 Swagger 来方便地调试接口。

此外，还可以通过 `@ApiTags` 来给接口分组：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/d963555e47bc4ac7979999931a7bfeea~tplv-k3u1fbpfcp-watermark.image?)

比如 controller 是 `xxx` 开头的，那可以用 `@ApiTags` 来分组到 `xxx`。

显示的时候，就会把这个 controller 的接口分到一个组下：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/f4d6cc0150aa4f8d962ea13af2eec87f~tplv-k3u1fbpfcp-watermark.image?)

也可以添加在 handler 上：

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/e1c1e08988874b2d912f7cf5f48fb4b6~tplv-k3u1fbpfcp-watermark.image?)

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/9c16f33a37034a33b31c882438507b38~tplv-k3u1fbpfcp-watermark.image?)

比如把 `aaa`、`bbb` 接口分到 `xxx-get` 的组。

那显示的时候就会把这俩接口分出来：

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/901666caeb6240dc88e1ab6cd0777bc4~tplv-k3u1fbpfcp-watermark.image?)

当接口多了之后，分组还是很有必要的。

回过头来，再讲下 `@ApiProperty`，其实它还有很多属性：

```ts
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CccDto {
  @ApiProperty({
    name: 'aaa',
    enum: ['a1', 'a2', 'a3'],
    maxLength: 30,
    minLength: 2,
    required: true,
  })
  aaa!: string;

  @ApiPropertyOptional({
    name: 'bbb',
    maximum: 60,
    minimum: 40,
    default: 50,
    example: 55,
  })
  bbb?: number;

  @ApiProperty({ name: 'ccc', type: [String] })
  ccc!: string[];
}
```

比如 `required`、`minimum`、`maximum`、`default`、`maxLength` 等。

这些字段会直接写进 OpenAPI schema。前端打开文档时，能看到的枚举、范围和默认值都来自这里，不是运行时校验；真正的请求校验仍然要单独做。

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/94fb118bab6d4056acce8341bedcddb0~tplv-k3u1fbpfcp-watermark.image?)

此外，很多接口是需要登录才能访问的，那如何限制呢？

Swagger 也提供了这方面的支持。

常用的认证方式就是 JWT、Cookie。

分别在 `aaa`、`bbb`、`ccc` 接口添加 `@ApiBearerAuth`、`@ApiCookieAuth`、`@ApiBasicAuth`：

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/0ea1c748586649e19a7a9c20b3c8980e~tplv-k3u1fbpfcp-watermark.image?)

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/c475ca8e76c24cb68986e4197acd116e~tplv-k3u1fbpfcp-watermark.image?)

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/60c028ddc2514f12b15fa9832da658ac~tplv-k3u1fbpfcp-watermark.image?)

然后在 `main.ts` 里添 3 种认证方式的信息：

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/9db844dbb883482fbfb72c689db9e220~tplv-k3u1fbpfcp-watermark.image?)

```ts
const config = new DocumentBuilder()
  .setTitle('Test example')
  .setDescription('The API description')
  .setVersion('1.0')
  .addTag('test')
  .addBasicAuth({
    type: 'http',
    name: 'basic',
    description: '用户名 + 密码',
  })
  .addCookieAuth('sid', {
    type: 'apiKey',
    name: 'cookie',
    description: '基于 cookie 的认证',
  })
  .addBearerAuth(
    {
      type: 'http',
      description: '基于 jwt 的认证',
      name: 'bearer',
    },
    'bearer',
  )
  .build();
```

三种认证配置只是让页面知道 token 该放在哪。服务端仍然要用 Guard 校验 JWT、Cookie 或 Basic 凭证，不能因为文档上加了锁就认为接口安全了。

认证配置写错时，页面会显示鉴权失败，请求也不会带上 token。先核对 `addBearerAuth` 的名字和控制器上的名字是否一致。

刷新页面就可以看到接口出现了锁的标记：

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/23266a80d42f4459b1255df4979a082f~tplv-k3u1fbpfcp-watermark.image?)

点击 `aaa` 的锁：

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/0e0b0c78006746bbb39176d04e4eba17~tplv-k3u1fbpfcp-watermark.image?)

输入 JWT 的 token，然后点击 `Authorize`。

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/f55b2d227d3f4cb49383a04acae8641b~tplv-k3u1fbpfcp-watermark.image?)

锁会变成锁住状态，代表授权成功了。

这时候再发一个请求：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/5caf31dfd8264d99ab167ee86cb7b41d~tplv-k3u1fbpfcp-watermark.image?)

会发现带上了 `Authorization` 的 header，这就是我们见过的 JWT 认证方式。

同理，下面的 cookie 会带上对应的 cookie 来认证：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/c021aa0737dc4b3f92329c9fb21feaaa~tplv-k3u1fbpfcp-watermark.image?)

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/da5b7aec500e4165804e0101c1c0e80e~tplv-k3u1fbpfcp-watermark.image?)

而 basic 的方式，会要求你输入用户名密码：

![](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/09aa9509541f48208dd4a29dfc6c94f3~tplv-k3u1fbpfcp-watermark.image?)

请求时会带上 `Authorization: Basic xxx` 的 header 来访问。

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/5d43a6425294432fa742256fd7fae12b~tplv-k3u1fbpfcp-watermark.image?)

这样，这些需要授权的接口就分别添加上了不同的认证方式的标识。

其实，Swagger 是一种叫做 OpenAPI 标准的实现。

在 `/doc` 后加上个 `-json` 就可以看到对应的 JSON：

![](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/6a05e60ef45b440fbf084e33eff22f05~tplv-k3u1fbpfcp-watermark.image?)

装个格式化 Chrome 插件格式化一下，大概是这样的：

![](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/0da0580723d04a35899855cc57e892d6~tplv-k3u1fbpfcp-watermark.image?)

如果你觉得 Swagger 文档比较丑，可以把这个 JSON 导入别的平台。

一般 API 接口的平台都是支持 OpenAPI 的。

这节我们学习了 Swagger 自动生成文档。

需要先安装 `@nestjs/swagger` 的包。

然后在 `main.ts` 里用 `DocumentBuilder` + `SwaggerModule.createDocument` 创建 Swagger 文档配置，然后 `setup` 跑起来就好了。

还需要手动加一些装饰器来标注：

- `ApiOperation`：声明接口信息
- `ApiResponse`：声明响应信息，一个接口可以多种响应
- `ApiQuery`：声明 query 参数信息
- `ApiParam`：声明 param 参数信息
- `ApiBody`：声明 body 参数信息，可以省略
- `ApiProperty`：声明 DTO、VO 的属性信息
- `ApiPropertyOptional`：声明 DTO、VO 的属性信息，相当于 `required: false` 的 `ApiProperty`
- `ApiTags`：对接口进行分组
- `ApiBearerAuth`：通过 JWT 的方式认证，也就是 `Authorization: Bearer xxx`
- `ApiCookieAuth`：通过 cookie 的方式认证
- `ApiBasicAuth`：通过用户名、密码认证，在 header 添加 `Authorization: Basic xxx`

Swagger 是 OpenAPI 标准的实现，可以在 URL 后加个 `-json` 拿到对应的 JSON，然后导入别的接口文档平台来用。

绝大多数公司的接口文档都是用 Swagger 来自动生成的，不然手动维护太麻烦了。

而且 Swagger 还可以方便地调试接口，自动添加身份认证等。

## 参考链接

- [NestJS OpenAPI Introduction](https://docs.nestjs.com/openapi/introduction)
- [NestJS OpenAPI Types and Parameters](https://docs.nestjs.com/openapi/types-and-parameters)
- [OpenAPI Specification](https://swagger.io/specification/)

<!-- chapter-nav:start -->
---

← [10.08 可直接使用的 Nginx 配置](./111-可直接使用的Nginx配置.md) · [返回教程目录](./README.md) · [11.02 用 Scalar 与 Redoc 展示 API 文档](./113-用Scalar与Redoc展示API文档.md) →
<!-- chapter-nav:end -->
