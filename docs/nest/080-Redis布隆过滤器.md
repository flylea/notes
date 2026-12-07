# 08.13 Redis 的布隆过滤器

用户注册时，邮箱不能重复。

每次都查数据库可以保证唯一，但大量“这个邮箱是否存在”的请求会把数据库压得很忙。

布隆过滤器可以先挡掉大部分不存在的值。

![](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/c6666f2c01194f00ad7f45d33a7dfd47~tplv-k3u1fbpfcp-watermark.image?)

## 先创建一个过滤器

RedisBloom 提供 `BF.*` 命令。Redis Stack 镜像自带这个模块。

```redis
BF.RESERVE email:registered 0.01 1000000
BF.ADD email:registered demo@example.com
BF.EXISTS email:registered demo@example.com
BF.EXISTS email:registered nobody@example.com
```

【预期输出】

```text
OK
(integer) 1
(integer) 1
(integer) 0
```

`0.01` 是误判率，`1000000` 是预计元素数量。误判率越低，占用的内存越多。

`BF.EXISTS` 返回 0，说明这个值一定没出现过。返回 1，只能说“可能存在”，不能证明一定存在。

## 放在注册流程里

```ts
// 片段：src/users/users.service.ts
async isEmailProbablyRegistered(email: string): Promise<boolean> {
  const exists = await this.redis.call(
    'BF.EXISTS',
    'email:registered',
    email.toLowerCase(),
  );

  return Number(exists) === 1;
}

async register(email: string, password: string) {
  if (await this.isEmailProbablyRegistered(email)) {
    const user = await this.repo.findByEmail(email);
    if (user) {
      throw new ConflictException('邮箱已注册');
    }
  }

  const user = await this.repo.create(email, password);
  await this.redis.call('BF.ADD', 'email:registered', email.toLowerCase());
  return user;
}
```

这段代码先用过滤器挡掉一定不存在的邮箱，再让数据库处理可能存在的情况。

过滤器返回“可能存在”时，仍然要查数据库。过滤器只负责提前挡掉“一定不存在”。

写入数据库成功后再 `BF.ADD`。顺序反了，数据库失败会留下一个假阳性。

## 误判和删除

布隆过滤器有两个边界：

- 误判：没注册的邮箱可能被判为“可能存在”，最终还是要查库。
- 不能删除：标准布隆过滤器不支持删元素。

用户注销后，邮箱仍然会留在过滤器里。这不会造成错误，只是多一次数据库查询。

如果业务必须支持删除，可以用计数布隆过滤器，或者改用其他结构。不要为了删除功能硬改标准 Bloom 的位数组。

## 失败路径

如果 Redis 没装 RedisBloom，执行命令会报：

```text
ERR unknown command 'BF.ADD'
```

先确认镜像里有没有模块，再确认命令是否被禁用。不要在没有模块的普通 Redis 上直接调用 `BF.*`。

前端可以在输入邮箱时做一次格式校验，但不要用前端判断唯一性。唯一性必须由后端和数据库保证。

## 参考链接

- [Redis Bloom filter](https://redis.io/docs/latest/develop/data-types/probabilistic/bloom-filter/)：布隆过滤器命令和边界。
- [Redis Stack](https://redis.io/docs/latest/operate/oss_and_stack/install/install-stack/)：带模块的 Redis 安装方式。
- [Bloom filter](https://en.wikipedia.org/wiki/Bloom_filter)：误判率和结构原理。

<!-- chapter-nav:start -->
---

← [08.12 Redis 的 Stream 数据结构](./079-RedisStream.md) · [返回教程目录](./README.md) · [08.14 基于 Redis 实现关注关系](./081-Redis关注关系.md) →
<!-- chapter-nav:end -->
