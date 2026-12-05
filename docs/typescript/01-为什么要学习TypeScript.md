# 第 1 章 为什么要学习 TypeScript

JavaScript 项目变大以后，函数怎么调用、对象有哪些字段，往往靠记忆和口头约定维持。调用点一多，改错一处很难及时发现。TypeScript 把这些约定写成类型，让检查器在代码运行前验证一遍。

这一章先说明 TypeScript 是什么、类型是什么，再对比 JavaScript 的动态类型和 TypeScript 的静态类型，最后讲这套检查带来的收益和代价。

## TypeScript 是什么

TypeScript（简称 TS）是微软开发的一种编程语言。它没有另起一套语法，而是在 JavaScript 之上加了一套类型系统。

因此，TypeScript 被称为 JavaScript 的超集（superset）：所有 JavaScript 代码都可以当作 TypeScript 代码，只是加上类型检查后可能报错。

它主要面向多人合作、需要长期维护的项目。小脚本也能用，但是否值得，讲完代价再判断。

TypeScript 于 2012 年公开发布，设计者是 Anders Hejlsberg。版本演进放在第 39 章。

## 类型是什么

类型（type）是一组具有共同特征的值。

`123` 和 `456` 都能做数值运算，所以都属于 `number` 类型。`"hello"` 和 `"world"` 都能做字符串操作，所以都属于 `string` 类型。

确定一个值的类型，也就确定了它能做哪些运算。`number` 能加减乘除，`string` 能拼接、取长度。把一种类型的值用到另一种类型的位置上，检查器就会报错。

可以这样理解：类型是人为添加的约束和用法提示。它帮编译器和编辑器判断“这里能放什么、能做什么”。

看一个最小的例子：

```ts
function addOne(n: number) {
  return n + 1;
}

addOne("hello");
```

上面示例中，参数 `n` 标了 `number`，表示这个位置只接受数值。第二处调用传了字符串，检查器在运行前报错：

【实测】

```text
add.ts(5,8): error TS2345: Argument of type 'string' is not assignable to parameter of type 'number'.
```

换成 JavaScript，这段代码不会报错。`addOne("hello")` 会返回字符串 `"hello1"`，错误被悄悄带进结果里。

类型标注还有提示作用。编辑器看到 `n: number`，会提示你能对 `n` 做数值运算，而不是字符串运算。

## 动态类型与静态类型

JavaScript 也有类型，但类型在运行时才确定，而且可以随时改变。这类语言叫动态类型语言。

看下面的代码：

```js
let x = 1;
x = "hello";

let y = { foo: 1 };
delete y.foo;
y.bar = 2;
```

例一里，`x` 先存数值，后面换成字符串，JavaScript 不报错。例二里，`y` 的属性可以删除，也可以新增。

这两段代码都合法。问题在于，读代码的人无法提前知道 `x` 最终是什么类型，也无法知道 `y` 最后有哪些属性。

同样的代码放进 TypeScript：

```ts
let x = 1;
x = "hello";

let y = { foo: 1 };
delete y.foo;
y.bar = 2;
```

这段代码有三处会报错：

【实测】

```text
dynamic.ts(2,1): error TS2322: Type 'string' is not assignable to type 'number'.
dynamic.ts(5,8): error TS2790: The operand of a 'delete' operator must be optional.
dynamic.ts(6,3): error TS2339: Property 'bar' does not exist on type '{ foo: number; }'.
```

第一处，`x` 声明时被推断为 `number`，后面不能再赋字符串。第二、三处，`y` 的形状在声明时确定：`foo` 是必填属性，不能删；`bar` 不在形状里，不能加。

类型在检查阶段就确定，之后不能随意改变，这叫静态类型。注意，静态指的是类型不变，不是值不变。`x` 可以改成 `2`，只是不能改成字符串。

类型只存在于检查和编译阶段。编译成 JavaScript 后，标注会被删掉，运行时不会再检查。具体过程在第 2 章和第 33 章。

## 静态类型的优点

静态类型带来的收益主要有五项。

第一项是静态分析。不用运行代码，检查器就能确定变量和表达式的类型，进而判断有没有错误。项目越大，这一步越省时间。

第二项是发现错误。下面三段代码都会在检查阶段报错。

属性名拼错时：

```ts
let obj = { message: "" };
console.log(obj.messege);
```

检查器会指出 `messege` 不存在，还会提示你可能想写 `message`。这类错误在 JavaScript 里要等到运行时才暴露。

类型不匹配时：

```ts
const a = 0;
const b = true;
const result = a + b;
```

JavaScript 会算出 `1`，因为 `true` 被转成了 `1`。TypeScript 认为数值和布尔值相加没有意义，直接拒绝。

调用不存在的方法时：

```ts
function hello() {
  return "hello world";
}

hello().find("hello");
```

字符串没有 `find()`。JavaScript 要到运行时才抛 `TypeError`，TypeScript 在检查阶段就指出来。

第三项是 IDE 支持。IDE（集成开发环境，例如 VS Code）能根据类型提示函数参数、对象字段和可用方法，也能在你输入一半时补全名字。

第四项是代码文档。类型写清楚以后，调用方看签名就知道该传什么、会返回什么，不必先读实现。

第五项是重构。只要参数和返回值的类型不变，改动函数内部通常不会影响调用方。配合测试，重构大型项目的风险会低很多。

这些收益都发生在检查阶段。接口返回、表单输入这类外部数据，类型系统管不到，仍要在运行时校验。

## 静态类型的缺点

静态类型也有代价。

第一，失去一部分灵活性。动态类型里可以随时换值、加属性，静态类型要求这些变化提前写进类型。

第二，增加工作量。除了业务逻辑，还要写类型声明，处理类型报错。

第三，学习成本更高。类型系统、泛型和各种类型运算，都需要时间掌握。

第四，多一个编译步骤。JavaScript 可以直接运行，TypeScript 要先编译成 JavaScript。

第五，生态兼容性。部分老库没有类型声明，接入时要自己补，或者找社区维护的声明文件。

这些代价使 TypeScript 不一定适合小型、短期的个人项目。项目越大、参与的人越多、维护时间越长，静态检查越容易回本。

## 怎么读这本书

这本书假定你会 JavaScript：知道变量、函数、对象、数组和基本运算符。书里不重复讲这些语法，只讲 TypeScript 新增的类型系统。

如果你还不熟 JavaScript，先补基础再回来。类型系统建立在 JavaScript 的语法之上，跳过前者会很难理解报错。

本书共 49 章，完整路径表见 [README 的学习路径](README.md#学习路径)。三条常用路线：

- 第一次学：按编号读 01–20，再读第 26 章和第 40 章。
- 接入现有项目：从第 2 章开始，之后走 21–29、32–39。
- 理解类型系统：从第 18 章开始，走 41–49。

第 31 章按错误码整理常见报错，遇到具体问题时再查。第一次读不必先看它。

下一章从安装开始，运行第一个 `.ts` 文件。

## 你现在能做什么

- 用一句话说明 TypeScript 和 JavaScript 的关系。
- 解释“类型是一组具有共同特征的值”。
- 区分动态类型和静态类型。
- 说出静态类型的两项收益和两项代价。
- 判断一个小型项目是否值得引入 TypeScript。

参考资料：

- [TypeScript Handbook 开篇](https://www.typescriptlang.org/docs/handbook/intro.html)：官方对 TypeScript 与 JavaScript 关系的说明。
- [TypeScript 7.0 公告](https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/)：7.0 的变更和移除项。
- [TypeScript Handbook：Everyday Types](https://www.typescriptlang.org/docs/handbook/2/everyday-types.html)：日常类型标注的完整说明。
