// 集合是用来存放多个数据的数据结构

// dart 中的集合类型主要有三种：List（列表）、Set（集合）和 Map（映射）。

// 创建 List
// List 是一个有序的集合，可以存放重复的元素。可以使用 List 的构造函数或者字面量语法来创建 List。

void main() {
  // 使用字面量语法创建 List
  // List<String> fruits = ["Apple", "Banana", "Orange"];
  // print(fruits); // 输出: [Apple, Banana, Orange]

  // 类型推断(省略泛型)
  // var vegetables = ["Carrot", "Broccoli", "Spinach"];
  // print(vegetables); // 输出: [Carrot, Broccoli, Spinach]

  // 创建空列表
  // var emptyList = <String>[];
  // print(emptyList); // 输出: []

  // 创建固定长度的列表
  // var fixedList = List.filled(3, "Hello"); // 创建一个长度为 3 的列表，初始值为 "Hello"
  // print(fixedList); // 输出: [Hello, Hello, Hello]
  // 参数一是列表的长度，参数二是初始值

  // 生成列表
  // var generatedList = List.generate(5, (index) => "Item $index");
  // print(generatedList); // 输出: [Item 0, Item 1, Item 2, Item 3, Item 4]
  // 参数一是列表的长度，参数二是一个函数，用于生成每个元素的值

  // ==========================

  // 访问和修改 List 中的元素
  // var fruits = ["Apple", "Banana", "Orange"];

  // 通过索引访问元素，索引从 0 开始，与 JavaScript、Java、C# 等语言类似
  // print(fruits[0]); // 输出: Apple

  // 修改元素
  // fruits[1] = "Grapes";
  // print(fruits); // 输出: [Apple, Grapes, Orange]

  // 获取长度
  // print(fruits.length); // 输出: 3

  // 检查是否为空
  // print(${fruits.isEmpty}); // 输出: false
  // print(${fruits.isNotEmpty}); // 输出: true

  // ============================
  // 常用操作
  // 添加元素
  // fruits.add("Mango");
  // print(fruits); // 输出: [Apple, Banana, Orange, Mango]

  // 添加多个元素
  // fruits.addAll(["Pineapple", "Strawberry"]);
  // print(fruits); // 输出: [Apple, Banana, Orange, Mango, Pineapple, Strawberry]

  // 删除元素
  // fruits.remove("Banana");
  // print(fruits); // 输出: [Apple, Orange, Mango, Pineapple, Strawberry]

  // 删除指定索引的元素
  // fruits.removeAt(2);
  // print(fruits); // 输出: [Apple, Banana, Pineapple, Strawberry]

  // 删除指定元素
  // fruits.remove("Orange");
  // print(fruits); // 输出: [Apple, Banana, Mango, Pineapple, Strawberry]

  // 删除最后一个元素
  // fruits.removeLast();
  // print(fruits); // 输出: [Apple, Banana, Orange, Mango, Pineapple]

  // 清空列表
  // fruits.clear();
  // print(fruits); // 输出: []

  // 查找元素
  // contains 方法用于检查列表中是否包含指定的元素，返回一个布尔值
  // var fruits = ["Apple", "Banana", "Orange"];
  // print(fruits.contains("Banana")); // 输出: true

  // indexOf 方法用于查找指定元素在列表中的索引位置，如果不存在则返回 -1
  // print(fruits.indexOf("Orange")); // 输出: 2

  // 排序
  // sort 方法用于对列表进行排序，默认按升序排列
  // var numbers = [5, 2, 8, 1, 4];
  // numbers.sort();
  // print(numbers); // 输出: [1, 2, 4, 5, 8]

  // 反转列表（降序）
  // reversed 属性返回一个 Iterable 对象，表示列表的反转顺序，为了得到一个新的列表，可以使用 toList() 方法将其转换为 List
  // var numbers = [1, 2, 3, 4, 5];
  // var reversedNumbers = numbers.reversed.toList();
  // print(reversedNumbers); // 输出: [5, 4, 3, 2, 1]

  // 获取子列表
  // sublist 方法用于获取列表的一个子列表，返回一个新的列表，包含从 start 索引到 end 索引（不包括 end 索引）的元素
  // var fruits = ["Apple", "Banana", "Orange", "Mango", "Pineapple"];
  // var subFruits = fruits.sublist(1, 4);
  // print(subFruits); // 输出: [Banana, Orange, Mango]

  // 函数式方法

  // dart 中的 List 提供了一些函数式方法，可以方便地对列表进行操作，例如 map、where、forEach 等。

  // map 方法用于对列表中的每个元素应用一个函数，并返回一个新的列表，简单来说就是把每个元素转换为一个新的值
  // var numbers = [1, 2, 3, 4, 5];
  // var squaredNumbers = numbers.map((number) => number * number).toList();
  // print(squaredNumbers); // 输出: [1, 4, 9, 16, 25]

  // where 方法用于过滤列表中的元素，返回一个新的列表，包含满足条件的元素
  // var numbers = [1, 2, 3, 4, 5];
  // var evenNumbers = numbers.where((number) => number % 2 == 0).toList();
  // print(evenNumbers); // 输出: [2, 4]

  // where 与 map 组合链式调用
  // var numbers = [1, 2, 3, 4, 5];
  // var evenSquaredNumbers = numbers.where((number) => number % 2 == 0).map((number) => number * number).toList();
  // print(evenSquaredNumbers); // 输出: [4, 16]

  // 注：map 和 where 方法返回的是一个 Iterable (惰性求值) 对象，如果需要得到一个新的列表，需要使用 toList() 方法将其转换为 List。
  // 如果只是想遍历列表中的元素，而不需要返回一个新的列表，可以使用 forEach 方法。

  // forEach 方法用于对列表中的每个元素执行一个函数，没有返回值
  // var numbers = [1, 2, 3, 4, 5];
  // numbers.forEach((number) => print(number));

  // set
  // Set 是一个无序的集合，不能存放重复的元素。可以使用 Set 的构造函数或者字面量语法来创建 Set。
  // Set 是无序的，所以不能通过索引访问元素，也没有排序的方法。Set 的主要用途是去重和快速查找。

  // 创建set，元素会自动去重
  // var fruitsSet = {"Apple", "Banana", "Orange", "Apple"};
  // print(fruitsSet); // 输出: {Apple, Banana, Orange}

  // 创建空 set
  // var emptySet = <String>{};
  // print(emptySet); // 输出: {}

  // 添加元素
  // fruitsSet.add("Mango");
  // print(fruitsSet); // 输出: {Apple, Banana, Orange, Mango}

  // 添加多个元素
  // fruitsSet.addAll(["Pineapple", "Strawberry"]);
  // print(fruitsSet); // 输出: {Apple, Banana, Orange, Mango, Pineapple, Strawberry}

  // 删除元素
  // fruitsSet.remove("Banana");
  // print(fruitsSet); // 输出: {Apple, Orange, Mango, Pineapple, Strawberry}

  // 检查是否包含元素
  // print(fruitsSet.contains("Orange")); // 输出: true

  // 集合运算
  // Dart 中的 Set 提供了一些集合运算的方法，例如 union、intersection、difference 等。
  // union 方法用于求两个集合的并集，返回一个新的集合，包含两个集合中的所有元素
  // var setA = {1, 2, 3};
  // var setB = {3, 4, 5};
  // var unionSet = setA.union(setB); 并集
  // print(unionSet); // 输出: {1, 2, 3, 4, 5}

  // intersection 方法用于求两个集合的交集，返回一个新的集合，包含两个集合中都存在的元素
  // var intersectionSet = setA.intersection(setB); 交集
  // print(intersectionSet); // 输出: {3}

  // difference 方法用于求两个集合的差集，返回一个新的集合，包含在第一个集合中但不在第二个集合中的元素
  // var differenceSet = setA.difference(setB); 差集
  // print(differenceSet); // 输出: {1, 2}

  // Map
  // Map 是一个键值对的集合，每个键（key）对应一个值（value）。可以使用 Map 的构造函数或者字面量语法来创建 Map。
  // 键是唯一的，不能重复，而值可以重复。Map 的主要用途是根据键快速查找对应的值。

  // 创建 Map
  // var person = {
  //   "name": "Alice",
  //   "age": 25,
  //   "height": 1.75
  // };
  // print(person); // 输出: {name: Alice, age: 25, height: 1.75}

  // 创建空 Map
  // var emptyMap = <String, dynamic>{};
  // print(emptyMap); // 输出: {}

  // 通过键访问值
  // print(person["name"]); // 输出: Alice

  // 访问不存在的键会返回 null
  // print(person["gender"]); // 输出: null

  // 修改值
  // person["age"] = 26;
  // print(person); // 输出: {name: Alice, age: 26, height: 1.75}

  // 添加键值对
  // person["gender"] = "Female";
  // print(person); // 输出: {name: Alice, age: 26, height: 1.75, gender: Female}

  // 删除键值对
  // person.remove("height");
  // print(person); // 输出: {name: Alice, age: 26, gender: Female}

  // 检查是否包含键
  // print(person.containsKey("name")); // 输出: true
  // print(person.containsKey("height")); // 输出: false

  // 获取所有的键 和 js 的 Object.keys() 类似
  // print(person.keys); // 输出: (name, age, gender)

  // 获取所有的值 和 js 的 Object.values() 类似
  // print(person.values); // 输出: (Alice, 26, Female)

  // 检查键是否存在
  // print(person.containsKey("name")); // 输出: true
  // print(person.containsKey("height")); // 输出: false

  // 获取值或提供默认值
  // putIfAbsent  键不存在时才添加；键存在时，返回现有的值
  // print(person.putIfAbsent("gender", () => "Unknown")); // 输出: Female
  // print(person.putIfAbsent("height", () => 1.75)); // 输出: 1.75
  // print(person); // 输出: {name: Alice, age: 26, gender: Female, height: 1.75}

  // 展开运算符 ...与 ...?  可以将一个 Map 的键值对展开到另一个 Map 中
  // ... 展开运算符可以将一个 Map 的键值对展开到另一个 Map 中，类似于 JavaScript 的对象展开运算符。
  // var map1 = {"a": 1, "b": 2};
  // var map2 = {"c": 3, "d": 4};
  // var combinedMap = {...map1, ...map2};
  // print(combinedMap); // 输出: {a: 1, b: 2, c: 3, d: 4}

  // ...? 空安全展开运算符，如果集合为 null，避免抛出异常。
  // var map3 = null;
  // var combinedMap2 = {...?map3, "e": 5};
  // print(combinedMap2); // 输出: {e: 5}

  // var map4 = {"f": 6};
  // var combinedMap3 = {...?map4, "g": 7};
  // print(combinedMap3); // 输出: {f: 6, g: 7}

  // 集合中的 if 和 for
  // dart 中的集合字面量支持在其中使用 if 和 for 语句，从而可以根据条件动态地生成集合的内容。非常实用的语法糖

  // bool isAdmin = true;

  // var menuItems = [
  //   "Home",
  //   "Profile",
  //   if (isAdmin) "Admin Panel", // 如果 isAdmin 为 true，则添加 "Admin Panel"
  //   "Settings",
  // ];

  // print(menuItems); // 输出: [Home, Profile, Admin Panel, Settings] 如果 isAdmin 为 false，则输出: [Home, Profile, Settings]

  // 集合中的 for ，从另一个集合生成新的集合
  // var numbers = [1, 2, 3, 4, 5];
  // var squaredNumbers = [
  //   for (var number in numbers) number * number, // 对 numbers 中的每个元素进行平方运算，并生成新的集合
  // ];
  // print(squaredNumbers); // 输出: [1, 4, 9, 16, 25]

  // if 和 for 也可以结合使用
  // var isAdmin = true;
  // var menuItems = [
  //   "Home",
  //   "Profile",
  //   if (isAdmin) "Admin Panel",
  //   for (var i = 1; i <= 3; i++) "Item $i", // 生成 Item 1, Item 2, Item 3
  //   "Settings",
  // ];
  // print(menuItems); // 输出: [Home, Profile, Admin Panel, Item 1, Item 2, Item 3, Settings] 如果 isAdmin 为 false，则输出: [Home, Profile, Item 1, Item 2, Item 3, Settings]
  
  // 注意事项
  // set 和 map 都是用 {} 作为字面量
  // 区别在于：
  // map 使用key ： value 的形式
  // set 直接写元素
  
  // var map = { 'name':'june' }
  // var set = { 'tom', 'june' }
}
