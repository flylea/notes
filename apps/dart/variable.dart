void main() {
  
  // // 字符串
  // String name = "Dart";
  
  // // 整数
  // int age = 10;
  
  // // 浮点数
  // double height = 1.75;
  
  // // 布尔值
  // bool isStudent = true;
  
  // print("Name: $name");
  // print("Age: $age");
  // print("Height: $height");
  // print("Is Student: $isStudent");  
  
  
  // 如果想把变量的值嵌入到字符串里，Dart 提供了非常简洁的字符串插值语法——用 $变量名 或 ${表达式}。
  // 类似于 JavaScript 的模板字符串，console.log(`Name: ${name}`)。 写法更简洁
  
  // $变量名 
  // 直接嵌入变量值
  
  // ${表达式}
  // 可以嵌入任意表达式的值 （计算、方法调用等）
  // 例如：print("Next year, I will be ${age + 1} years old.");
  // 也可以嵌入方法调用的返回值，例如：print("Hello, ${getName()}!");
  // 也可以嵌入对象的属性，例如：print("My name is ${person.name}.");
  
  //-------------------------------------
  // 变量声明格式
  
  //   类型名  变量名  =  初始值  ;
  //    │       │         │    └─ 语句结束符
  //    │       │         └─ 赋值运算符
  //    │       └─ 你给这个数据起的名字
  //    └─ 告诉 Dart 这个变量存储什么类型的数据
  
  
  //-------------------------------------
  
  // var 自动类型推断
  // var name = "Dart";
  // var age = 10;
  // var height = 1.75;
  // var isStudent = true;
  
  // print("Name: $name");
  // print("Age: $age");
  // print("Height: $height");
  // print("Is Student: $isStudent");
  
  // var推断的类型在编译期就确定了，之后就不能再赋值其他类型的数据
  
  // var name = "Dart";
  // name = "Flutter"; // 正确
  // name = 10; // 错误，不能将整数赋值给字符串
  
  // 什么时候使用var，什么时候写明类型名？
  // 局部变量, 类型一眼就能看出来     var            更简洁
  // 函数参数、返回值类型、类的字段   写明类型名       更清晰
  
}