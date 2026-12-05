# 第 14 章 keyof、typeof 与索引访问类型

前面处理类型时，类型都是手写出来的。`keyof`、`typeof` 和索引访问类型可以从已有的值或类型里读取信息，避免重复声明，也让类型跟着代码一起变。

## keyof 取对象的键

`keyof T` 得到 `T` 的所有键组成的联合：

```ts
type User = {
  id: number;
  name: string;
  active: boolean;
};

type UserKey = keyof User;
```

`UserKey` 等价于 `"id" | "name" | "active"`。它只能取这三个字符串之一：

```ts
function read(user: User, key: keyof User) {
  return user[key];
}
```

上面示例中，`key` 不能传 `"email"`，因为 `User` 没有这个键。返回值是三种属性类型的联合：`number | string | boolean`。

`keyof` 只读取类型信息，不会产生运行时数组。想在运行时遍历键，仍然要用 `Object.keys`。

## keyof 的几种边界

空对象类型没有键：

```ts
type Empty = {};
type EmptyKey = keyof Empty;
```

`EmptyKey` 是 `never`。没有任何字符串能满足它，所以也不能用任何键去索引。

带字符串索引签名时，键是 `string | number`：

```ts
type Dict = { [key: string]: number };
type DictKey = keyof Dict;
```

`DictKey` 是 `string | number`。JavaScript 对象的数字键会被转成字符串，TypeScript 因此把数字也算进来。

数组的键包含数字和数组方法名：

```ts
type ArrayKey = keyof string[];
```

`ArrayKey` 里有 `number`，也有 `"length"`、`"push"` 等方法名。直接用 `keyof` 遍历数组元素，通常会混进一堆方法，实际更常用 `number` 或索引访问。

## typeof 在类型位置读值

`typeof` 在值位置是运行时运算符，在类型位置是类型查询：

```ts
const user = {
  id: 1,
  name: "Ada",
};

type User = typeof user;
```

`User` 就是 `user` 的类型 `{ id: number; name: string }`。这里没有运行 `typeof user`，只是让检查器去读 `user` 的声明类型。

函数也可以这样取类型：

```ts
function greet(name: string): string {
  return `hello ${name}`;
}

type Greet = typeof greet;
```

`Greet` 是 `(name: string) => string`。参数名可能保留，但类型检查只关心参数个数和类型。

类型位置的 `typeof` 只能跟标识符或属性访问，不能跟任意表达式。`typeof getValue()` 不是类型查询，会按运行时运算符处理。

## keyof 与 typeof 组合

最常见的组合是 `keyof typeof`：先取值的类型，再取这个类型的键：

```ts
const colors = {
  primary: "#0055ff",
  danger: "#cc0000",
};

type ColorName = keyof typeof colors;
```

`ColorName` 是 `"primary" | "danger"`。这样新增颜色时，类型自动跟着变，不需要手改联合。

注意顺序不能反：

```ts
type Wrong = typeof keyof colors;
```

`keyof colors` 已经是类型，不能再对它做类型查询。正确写法只有 `keyof typeof colors`。

如果 `colors` 用 `as const` 声明，值本身也会变成字面量：

```ts
const colors = {
  primary: "#0055ff",
  danger: "#cc0000",
} as const;

type Primary = typeof colors.primary;
```

`Primary` 是 `"#0055ff"`，不是 `string`。

## 索引访问类型

`T[K]` 读取类型 `T` 在键 `K` 上的属性类型：

```ts
type User = {
  id: number;
  name: string;
};

type IdType = User["id"];
type NameType = User["name"];
```

`IdType` 是 `number`，`NameType` 是 `string`。这和值层面的 `user["id"]` 形状相同，只是发生在类型层。

键可以是联合，结果也是联合：

```ts
type ValueType = User["id" | "name"];
```

`ValueType` 是 `number | string`。也可以用 `keyof` 一次取全部：

```ts
type AnyValue = User[keyof User];
```

`AnyValue` 同样是 `number | string`。

数组和元组用数字索引：

```ts
type Names = string[];
type Item = Names[number];

type Pair = [string, number];
type First = Pair[0];
type Second = Pair[1];
```

`Item` 是 `string`，`First` 是 `string`，`Second` 是 `number`。元组的字面量索引能精确定位到某个位置，数组的 `number` 则表示任意元素。

## 三者组合的用法

`keyof`、`typeof` 和索引访问类型合起来，可以写一个类型安全的取值函数：

```ts
const settings = {
  theme: "dark",
  fontSize: 14,
};

function get<K extends keyof typeof settings>(
  key: K,
): (typeof settings)[K] {
  return settings[key];
}
```

`K` 被约束为 `settings` 的键，返回值类型跟着键走：

```ts
const theme = get("theme");
const size = get("fontSize");
```

`theme` 是 `"dark"`，`size` 是 `14`。如果写成 `get("color")`，编译直接报错，不需要等到运行时才发现取到 `undefined`。

这类写法在配置读取、表单字段和状态管理里很常见。关键是把键的类型和值的类型绑定在一起，而不是都退化成 `string` 和 `any`。

## 常见错误

把值的键当成类型名，会报 TS2304 或 TS2749：

```ts
const user = { id: 1 };

function read(key: keyof user) {
  return key;
}
```

`user` 是值，不是类型。改成 `keyof typeof user`。

索引不存在的键，报 TS2339：

```ts
type User = { id: number };
type Email = User["email"];
```

`User` 没有 `email`。先补上字段，或者把键改成 `keyof User` 能覆盖的范围。

用字符串变量索引对象，报 TS7053：

```ts
const user = { id: 1, name: "Ada" };
const key = "id";
const value = user[key];
```

`key` 被推断为 `string`，不保证是 `user` 的键。把 `key` 声明成 `keyof typeof user`，或者在取值前收窄。

`keyof` 用在联合上时，得到的是所有成员键的交集：

```ts
type A = { id: number; name: string };
type B = { id: number; age: number };
type CommonKey = keyof (A | B);
```

`CommonKey` 是 `"id"`，因为联合类型的值只保证拥有公共成员。想取所有键的并集，要先分别取再合并。

## 你现在能做什么

- 用 `keyof` 取得对象类型的键联合。
- 用 `typeof` 从现有变量或函数读取类型。
- 用 `T[K]` 取得属性、数组元素或元组成员的类型。
- 把三者组合成类型安全的取值函数。
- 看懂 TS2304、TS2339、TS7053 这几个报错。

下一步进入第 15 章，学习映射类型。

参考资料：

- [TypeScript Handbook：Keyof Type Operator](https://www.typescriptlang.org/docs/handbook/2/keyof-types.html)：`keyof` 的用法。
- [TypeScript Handbook：Typeof Type Operator](https://www.typescriptlang.org/docs/handbook/2/typeof-types.html)：类型位置的 `typeof`。
- [TypeScript Handbook：Indexed Access Types](https://www.typescriptlang.org/docs/handbook/2/indexed-access-types.html)：`T[K]` 的规则。
