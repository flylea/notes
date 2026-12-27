# 第 4 章：SQL 函数

## 学习目标

学完本章后，你将能够：

+ 使用聚合函数对数据进行统计和计算
+ 掌握常用的字符串处理函数
+ 使用时间日期函数处理日期型数据
+ 灵活组合多种函数解决实际问题

SQL 函数是数据库内置的工具，可以帮助我们处理和转换数据。掌握 SQL 函数，就可以更灵活地处理各种数据分析和业务处理需求。

## SQL 函数的分类

SQL 拥有很多可用于计数和计算的内建函数。

### SQL Aggregate 函数

SQL Aggregate 函数计算从列中取得的值，返回一个单一的值。

有用的 Aggregate 函数：

- AVG() - 返回平均值
- COUNT() - 返回行数
- FIRST() - 返回第一个记录的值
- LAST() - 返回最后一个记录的值
- MAX() - 返回最大值
- MIN() - 返回最小值
- SUM() - 返回总和

### SQL Scalar 函数

SQL Scalar 函数基于输入值，返回一个单一的值。

有用的 Scalar 函数：

- UCASE() - 将某个字段转换为大写
- LCASE() - 将某个字段转换为小写
- MID() - 从某个文本字段提取字符，MySql 中使用
- SubString(字段，1，end) - 从某个文本字段提取字符
- LEN() - 返回某个文本字段的长度
- ROUND() - 对某个数值字段进行指定小数位数的四舍五入
- NOW() - 返回当前的系统日期和时间
- FORMAT() - 格式化某个字段的显示方式

**提示：**下面分别讲解 Aggregate 函数和 Scalar 函数。

## 4.1 聚合函数 (COUNT, SUM, AVG, MAX, MIN)

聚合函数能将多行数据聚合为单个结果，是数据分析和生成报表的重要工具。

![image.png](../assets/images/bhbj8SWlG6pmNnnN.webp)

常用的聚合函数包括：

| 函数名 | 描述 |
| --- | --- |
| COUNT() | 计算行数 |
| SUM() | 计算总和 |
| AVG() | 计算平均值 |
| MAX() | 找出最大值 |
| MIN() | 找出最小值 |

假设我们有一个 `sales` 表，记录了编程导航网站课程的销售情况：

| id | course_id | course_name | price | sold_count | sale_date |
| --- | --- | --- | --- | --- | --- |
| 1 | 101 | AI 零代码应用生成平台教程 | 199 | 325 | 2025-07-28 |
| 2 | 102 | OJ 在线判题项目教程 | 159 | 412 | 2025-05-16 |
| 3 | 103 | 2025 年最新编程学习路线 (汇总) | 259 | 198 | 2025-05-18 |
| 4 | 101 | AI 零代码应用生成平台教程 | 199 | 156 | 2025-07-29 |
| 5 | 104 | 用户中心项目教程 | 199 | 237 | 2025-05-22 |
| 6 | 102 | OJ 在线判题项目教程 | 159 | 189 | 2025-05-25 |

### COUNT() 函数
COUNT() 函数用于计算行数或非 NULL 值的数量。

**1. 计算表中的总记录数：**

```sql
SELECT COUNT(*) AS total_sales
FROM sales;
```

结果：

| total_sales |
| --- |
| 6 |

**2. 计算不同课程的数量：**

```sql
SELECT COUNT(DISTINCT course_id) AS unique_courses
FROM sales;
```

结果：

| unique_courses |
| --- |
| 4 |

### SUM() 函数
SUM() 函数用于计算数值列的总和。

**1. 计算所有课程的总销售额：**

```sql
SELECT SUM(price * sold_count) AS total_revenue
FROM sales;
```

结果：

| total_revenue |
| --- |
| 287203 |

**2. 计算每个课程的总销售量：**

```sql
SELECT course_id, course_name, SUM(sold_count) AS total_sold
FROM sales
GROUP BY course_id, course_name;
```

结果：

| course_id | course_name | total_sold |
| --- | --- | --- |
| 101 | AI 零代码应用生成平台教程 | 481 |
| 102 | OJ 在线判题项目教程 | 601 |
| 103 | 2025 年最新编程学习路线 (汇总) | 198 |
| 104 | 用户中心项目教程 | 237 |

### AVG() 函数
AVG() 函数用于计算数值列的平均值。

**1. 计算平均销售量：**

```sql
SELECT AVG(sold_count) AS avg_sales
FROM sales;
```

结果：

| avg_sales |
| --- |
| 252.83 |

**2. 计算每个课程的平均销售量：**

```sql
SELECT course_name, AVG(sold_count) AS avg_sales
FROM sales
GROUP BY course_name;
```

结果：

| course_name | avg_sales |
| --- | --- |
| AI 零代码应用生成平台教程 | 240.5 |
| OJ 在线判题项目教程 | 300.5 |
| 2025 年最新编程学习路线 (汇总) | 198.0 |
| 用户中心项目教程 | 237.0 |

### MAX() 和 MIN() 函数
MAX() 和 MIN() 函数分别用于找出数值列的最大值和最小值。

**1. 查找最高和最低销售量：**

```sql
SELECT 
    MAX(sold_count) AS max_sales,
    MIN(sold_count) AS min_sales
FROM sales;
```

结果：

| max_sales | min_sales |
| --- | --- |
| 412 | 156 |

**2. 查找每个课程的最高销售记录：**

```sql
SELECT course_name, MAX(sold_count) AS best_sale_day
FROM sales
GROUP BY course_name;
```

结果：

| course_name | best_sale_day |
| --- | --- |
| AI 零代码应用生成平台教程 | 325 |
| OJ 在线判题项目教程 | 412 |
| 2025 年最新编程学习路线 (汇总) | 198 |
| 用户中心项目教程 | 237 |

聚合函数常与 GROUP BY 子句结合使用，对数据进行分组统计。需要注意的是，聚合函数会忽略 NULL 值，除非明确指定（如 COUNT(*)）。

### 聚合函数示例

下面的示例使用 access_log 表和 Websites 表。access_log 表数据如下：

```text
mysql> SELECT * FROM access_log;
+-----+---------+-------+------------+
| aid | site_id | count | date       |
+-----+---------+-------+------------+
|   1 |       1 |    45 | 2016-05-10 |
|   2 |       3 |   100 | 2016-05-13 |
|   3 |       1 |   230 | 2016-05-14 |
|   4 |       2 |    10 | 2016-05-14 |
|   5 |       5 |   205 | 2016-05-14 |
|   6 |       4 |    13 | 2016-05-15 |
|   7 |       3 |   220 | 2016-05-15 |
|   8 |       5 |   545 | 2016-05-16 |
|   9 |       3 |   201 | 2016-05-17 |
+-----+---------+-------+------------+
9 rows in set (0.00 sec)
```

FIRST、LAST、MAX、MIN 示例使用的 Websites 表数据如下：

```text
+----+--------------+---------------------------+-------+---------+
| id | name         | url                       | alexa | country |
+----+--------------+---------------------------+-------+---------+
| 1  | Google       | https://www.google.cm/    | 1     | USA     |
| 2  | 淘宝          | https://www.taobao.com/   | 13    | CN      |
| 3  | 菜鸟教程      | http://www.runoob.com/    | 4689  | CN      |
| 4  | 微博          | http://weibo.com/         | 20    | CN      |
| 5  | Facebook     | https://www.facebook.com/ | 3     | USA     |
|  6 | 百度         | https://www.baidu.com/    |     4 | CN      |
|  7 | stackoverflow | http://stackoverflow.com/ |     0 | IND     |
+----+---------------+---------------------------+-------+---------+
```

#### AVG() 函数

AVG() 函数返回数值列的平均值。

##### SQL AVG() 语法

```sql
SELECT AVG(column_name) FROM table_name
```

#### SQL AVG() 实例

下面的 SQL 语句从 "access_log" 表的 "count" 列获取平均值：

**实例**

```sql
SELECT AVG(count) AS CountAverage FROM access_log;
```

执行以上 SQL 输出结果如下：

![](../assets/images/avg1.jpg)

下面的 SQL 语句选择访问量高于平均访问量的 "site_id" 和 "count"：

**实例**

```sql
SELECT site_id, count FROM access_log
WHERE count > (SELECT AVG(count) FROM
	access_log);
```

执行以上 SQL 输出结果如下：

![](../assets/images/avg2.jpg)

#### COUNT() 函数

COUNT() 函数返回匹配指定条件的行数。

##### SQL COUNT(column_name) 语法

COUNT(column_name) 函数返回指定列的值的数目（NULL 不计入）：

```sql
SELECT COUNT(column_name) FROM table_name;
```

##### SQL COUNT(*) 语法

COUNT(*) 函数返回表中的记录数：

```sql
SELECT COUNT(*) FROM table_name;
```

##### SQL COUNT(DISTINCT column_name) 语法

COUNT(DISTINCT column_name) 函数返回指定列的不同值的数目：

```sql
SELECT COUNT(DISTINCT column_name) FROM table_name;
```

**注释：**COUNT(DISTINCT) 适用于 ORACLE 和 Microsoft SQL Server，但是无法用于 Microsoft Access。

#### SQL COUNT(column_name) 实例

下面的 SQL 语句计算 "access_log" 表中 "site_id"=3 的总访问量：

**实例**

```sql
SELECT COUNT(count) AS nums FROM access_log
WHERE
	site_id=3;
```

#### SQL COUNT(*) 实例

下面的 SQL 语句计算 "access_log" 表中总记录数：

**实例**

```sql
SELECT COUNT(*) AS nums FROM access_log;
```

执行以上 SQL 输出结果如下：

![](../assets/images/count1.jpg)

#### SQL COUNT(DISTINCT column_name) 实例

下面的 SQL 语句计算 "access_log" 表中不同 site_id 的记录数：

**实例**

```sql
SELECT COUNT(DISTINCT site_id) AS nums FROM access_log;
```

执行以上 SQL 输出结果如下：

![](../assets/images/count2.jpg)

#### FIRST() 函数

FIRST() 函数返回指定的列中第一个记录的值。

##### SQL FIRST() 语法

```sql
SELECT FIRST(column_name) FROM table_name;
```

**注释：**只有 MS Access 支持 FIRST() 函数。

#### SQL Server、MySQL 和 Oracle 中的 SQL FIRST() 工作区

##### SQL Server 语法

```sql
SELECT TOP 1 column_name
FROM table_name
ORDER BY column_name ASC;
```

##### 实例

```sql
SELECT TOP 1 name FROM Websites
ORDER BY id ASC;
```

##### MySQL 语法

```sql
SELECT column_name FROM table_name
	ORDER BY column_name ASC
LIMIT 1;
```

##### 实例

```sql
SELECT name FROM Websites
ORDER BY id ASC
LIMIT 1;
```

##### Oracle 语法

```sql
SELECT column_name FROM table_name
ORDER BY
	column_name ASC
WHERE ROWNUM <=1;
```

##### 实例

```sql
SELECT name FROM Websites
ORDER BY id ASC
WHERE
	ROWNUM <=1;
```

#### SQL FIRST() 实例

下面的 SQL 语句选取 "Websites" 表的 "name" 列中第一个记录的值：

**实例**

```sql
SELECT name AS FirstSite FROM Websites LIMIT 1;
```

执行以上 SQL 结果如下所示：

![](../assets/images/limit1.jpg)

#### LAST() 函数

LAST() 函数返回指定的列中最后一个记录的值。

##### SQL LAST() 语法

```sql
SELECT LAST(column_name) FROM table_name;
```

**注释：**只有 MS Access 支持 LAST() 函数。

#### SQL Server、MySQL 和 Oracle 中的 SQL LAST() 工作区

##### SQL Server 语法

```sql
SELECT TOP 1 column_name
FROM table_name
ORDER BY column_name DESC;
```

##### 实例

```sql
SELECT TOP 1 name FROM Websites
ORDER BY id
	DESC;
```

##### MySQL 语法

```sql
SELECT column_name FROM table_name
	ORDER BY column_name DESC
LIMIT 1;
```

##### 实例

```sql
SELECT name FROM Websites
ORDER BY id DESC
LIMIT 1;
```

##### Oracle 语法

```sql
SELECT column_name FROM table_name
ORDER BY
	column_name DESC
WHERE ROWNUM <=1;
```

##### 实例

```sql
SELECT name FROM Websites
ORDER BY id DESC
WHERE
	ROWNUM <=1;
```

#### SQL LAST() 实例

下面的 SQL 语句选取 "Websites" 表的 "name" 列中最后一个记录的值：

**实例**

```sql
SELECT name FROM Websites
ORDER BY id DESC
LIMIT 1;
```

执行以上 SQL 结果如下所示：

![](../assets/images/last1.jpg)

#### MAX() 函数

MAX() 函数返回指定列的最大值。

##### SQL MAX() 语法

```sql
SELECT MAX(column_name) FROM table_name;
```

#### SQL MAX() 实例

下面的 SQL 语句从 "Websites" 表的 "alexa" 列获取最大值：

**实例**

```sql
SELECT MAX(alexa) AS max_alexa FROM Websites;
```

执行以上 SQL 结果如下所示：

![](../assets/images/max1.jpg)

#### MIN() 函数

MIN() 函数返回指定列的最小值。

##### SQL MIN() 语法

```sql
SELECT MIN(column_name) FROM table_name;
```

#### SQL MIN() 实例

下面的 SQL 语句从 "Websites" 表的 "alexa" 列获取最小值：

**实例**

```sql
SELECT MIN(alexa) AS min_alexa FROM Websites;
```

执行以上 SQL 结果如下所示：

![](../assets/images/min1.jpg)

#### SUM() 函数

SUM() 函数返回数值列的总数。

##### SQL SUM() 语法

```sql
SELECT SUM(column_name) FROM table_name;
```

#### SQL SUM() 实例

下面的 SQL 语句查找 "access_log" 表的 "count" 字段的总数：

**实例**

```sql
SELECT SUM(count) AS nums FROM access_log;
```

执行以上 SQL 输出结果如下：

![](../assets/images/sum1.jpg)

## 4.2 字符串处理函数 (UPPER, LOWER, LENGTH 等)

字符串处理函数可以操作和转换文本数据，在数据清洗、格式化和搜索场景中非常重要。

![image.png](../assets/images/V4QlEQX9QSDk6r9V.webp)

假设我们有一个 `forum_posts` 表，记录了帖子信息：

| id | title | author | content | post_date |
| --- | --- | --- | --- | --- |
| 1 | SQL 问题求助 | 鱼皮 | 如何优化复杂查询... | 2025-05-10 |
| 2 | JAVA 学习经验分享 | 代码鸭 | 从初学者到专家的经验... | 2025-05-12 |
| 3 | 前端技术探讨 | 算法达人 | React vs Vue 的比较... | 2025-05-15 |
| 4 | mysql 性能优化 | 面试鸭 | 数据库索引详解... | 2025-05-18 |

### UPPER() 和 LOWER() 函数
这两个函数分别用于将文本转为大写或小写。

```sql
SELECT 
    title,
    UPPER(title) AS upper_title,
    LOWER(title) AS lower_title
FROM forum_posts;
```

结果：

| title | upper_title | lower_title |
| --- | --- | --- |
| SQL 问题求助 | SQL 问题求助 | sql 问题求助 |
| JAVA 学习经验分享 | JAVA 学习经验分享 | java 学习经验分享 |
| 前端技术探讨 | 前端技术探讨 | 前端技术探讨 |
| mysql 性能优化 | MYSQL 性能优化 | mysql 性能优化 |

### LENGTH() 函数
LENGTH() 函数返回字符串的长度（字节数或字符数，取决于数据库系统）。

```sql
SELECT title, LENGTH(title) AS title_length
FROM forum_posts;
```

结果：

| title | title_length |
| --- | --- |
| SQL 问题求助 | 15 |
| JAVA 学习经验分享 | 22 |
| 前端技术探讨 | 18 |
| mysql 性能优化 | 17 |

### CONCAT() 函数
CONCAT() 函数用于连接多个字符串。

```sql
SELECT 
    CONCAT(author, ': ', title) AS post_info
FROM forum_posts;
```

结果：

| post_info |
| --- |
| 鱼皮：SQL 问题求助 |
| 代码鸭：JAVA 学习经验分享 |
| 算法达人：前端技术探讨 |
| 面试鸭：mysql 性能优化 |

### SUBSTRING() 函数
SUBSTRING() 函数可以提取字符串的一部分。

```sql
SELECT 
    title,
    SUBSTRING(title, 1, 5) AS title_preview
FROM forum_posts;
```

结果：

| title | title_preview |
| --- | --- |
| SQL 问题求助 | SQL 问 |
| JAVA 学习经验分享 | JAVA 学 |
| 前端技术探讨 | 前端技 |
| mysql 性能优化 | mysql |

### REPLACE() 函数
REPLACE() 函数用于替换字符串中的子串。

```sql
SELECT 
    title,
    REPLACE(title, 'SQL', 'Structured Query Language') AS expanded_title
FROM forum_posts;
```

结果：

| title | expanded_title |
| --- | --- |
| SQL 问题求助 | Structured Query Language 问题求助 |
| JAVA 学习经验分享 | JAVA 学习经验分享 |
| 前端技术探讨 | 前端技术探讨 |
| mysql 性能优化 | mysql 性能优化 |

### TRIM() 函数
TRIM() 函数用于移除字符串开头和结尾的空格或其他字符。

```sql
SELECT TRIM('   编程导航   ') AS trimmed_string;
```

结果：

| trimmed_string |
| --- |
| 编程导航 |

### 字符串函数示例

下面的示例使用 RUNOOB 样本数据库中的 Websites 表：

```text
+----+--------------+---------------------------+-------+---------+
| id | name         | url                       | alexa | country |
+----+--------------+---------------------------+-------+---------+
| 1  | Google       | https://www.google.cm/    | 1     | USA     |
| 2  | 淘宝          | https://www.taobao.com/   | 13    | CN      |
| 3  | 菜鸟教程      | http://www.runoob.com/    | 4689  | CN      |
| 4  | 微博          | http://weibo.com/         | 20    | CN      |
| 5  | Facebook     | https://www.facebook.com/ | 3     | USA     |
| 7  | stackoverflow | http://stackoverflow.com/ |   0 | IND     |
+----+---------------+---------------------------+-------+---------+
```

#### UCASE() 函数

UCASE() 函数把字段的值转换为大写。

##### SQL UCASE() 语法

```sql
SELECT UCASE(column_name) FROM table_name;
```

##### 用于 SQL Server 的语法

```sql
SELECT UPPER(column_name) FROM table_name;
```

#### SQL UCASE() 实例

下面的 SQL 语句从 "Websites" 表中选取 "name" 和 "url" 列，并把 "name" 列的值转换为大写：

**实例**

```sql
SELECT UCASE(name) AS site_title, url
FROM Websites;
```

执行以上 SQL 输出结果如下：

![](../assets/images/ucase1.jpg)

#### LCASE() 函数

LCASE() 函数把字段的值转换为小写。

##### SQL LCASE() 语法

```sql
SELECT LCASE(column_name) FROM table_name;
```

##### 用于 SQL Server 的语法

```sql
SELECT LOWER(column_name) FROM table_name;
```

#### SQL LCASE() 实例

下面的 SQL 语句从 "Websites" 表中选取 "name" 和 "url" 列，并把 "name" 列的值转换为小写：

**实例**

```sql
SELECT LCASE(name) AS site_title, url
FROM Websites;
```

执行以上 SQL 输出结果如下：

![](../assets/images/lcase1.jpg)

#### MID() 函数

MID() 函数用于从文本字段中提取字符。

##### SQL MID() 语法

```sql
SELECT MID(column_name[,start,length]) FROM table_name;
```

| 参数 | 描述 |
| --- | --- |
| column_name | 必需。要提取字符的字段。 |
| start | 必需。规定开始位置（起始值是 1）。 |
| length | 可选。要返回的字符数。如果省略，则 MID() 函数返回剩余文本。 |

#### SQL MID() 实例

下面的 SQL 语句从 "Websites" 表的 "name" 列中提取前 4 个字符：

**实例**

```sql
SELECT MID(name,1,4) AS ShortTitle
FROM Websites;
```

执行以上 SQL 输出结果如下：

![](../assets/images/mid1.jpg)

#### LEN() 函数

LEN() 函数返回文本字段中值的长度。

##### SQL LEN() 语法

```sql
SELECT LEN(column_name) FROM table_name;
```

MySQL 中函数为 LENGTH():

```sql
SELECT LENGTH(column_name) FROM table_name;
```

#### SQL LEN() 实例

下面的 SQL 语句从 "Websites" 表中选取 "name" 和 "url" 列中值的长度：

**实例**

```sql
SELECT name, LENGTH(url) as LengthOfURL
FROM Websites;
```

执行以上 SQL 输出结果如下：

![](../assets/images/len1.jpg)

## 4.3 时间日期函数 (DATE, DATETIME, TIME 等)

时间日期函数用于处理和操作日期和时间数据。

常见的时间日期函数包括获取当前时间、提取日期部分、计算日期差异等。不同数据库系统的时间日期函数可能有所不同，这里以 MySQL 为例。

![image.png](../assets/images/7Bdg7BUa9u6xMID1.webp)

### 获取当前日期和时间
```sql
SELECT
    NOW() AS `current_datetime`,
    CURDATE() AS `current_date`,
    CURTIME() AS `current_time`;
```

结果：

| current_datetime | current_date | current_time |
| --- | --- | --- |
| 2025-07-30 14:30:00 | 2025-07-30 | 14:30:00 |

### 提取日期部分
从日期时间中提取年、月、日、小时等部分：

```sql
SELECT 
    post_date,
    YEAR(post_date) AS year,
    MONTH(post_date) AS month,
    DAY(post_date) AS day
FROM forum_posts;
```

结果：

| post_date | year | month | day |
| --- | --- | --- | --- |
| 2025-05-10 | 2025 | 5 | 10 |
| 2025-05-12 | 2025 | 5 | 12 |
| 2025-05-15 | 2025 | 5 | 15 |
| 2025-05-18 | 2025 | 5 | 18 |

### 日期格式化
FORMAT() 函数可以将日期格式化为指定的字符串格式：

```sql
SELECT 
    post_date,
    DATE_FORMAT(post_date, '%Y年%m月%d日') AS formatted_date
FROM forum_posts;
```

结果：

| post_date | formatted_date |
| --- | --- |
| 2025-05-10 | 2025 年 05 月 10 日 |
| 2025-05-12 | 2025 年 05 月 12 日 |
| 2025-05-15 | 2025 年 05 月 15 日 |
| 2025-05-18 | 2025 年 05 月 18 日 |

### 日期计算
可以对日期进行加减操作，计算未来或过去的日期：

```sql
SELECT 
    post_date,
    DATE_ADD(post_date, INTERVAL 7 DAY) AS next_week,
    DATE_SUB(post_date, INTERVAL 1 MONTH) AS last_month
FROM forum_posts;
```

结果：

| post_date | next_week | last_month |
| --- | --- | --- |
| 2025-05-10 | 2025-05-17 | 2025-04-10 |
| 2025-05-12 | 2025-05-19 | 2025-04-12 |
| 2025-05-15 | 2025-05-22 | 2025-04-15 |
| 2025-05-18 | 2025-05-25 | 2025-04-18 |

### 日期差异计算
DATEDIFF() 函数可以计算两个日期之间的天数差异：

```sql
SELECT 
    post_date,
    CURDATE() AS today,
    DATEDIFF(CURDATE(), post_date) AS days_since_posted
FROM forum_posts;
```

当前日期 2025-07-30：

| post_date | today | days_since_posted |
| --- | --- | --- |
| 2025-05-10 | 2025-07-30 | 81 |
| 2025-05-12 | 2025-07-30 | 79 |
| 2025-05-15 | 2025-07-30 | 76 |
| 2025-05-18 | 2025-07-30 | 73 |

### 时间戳转换
可以在 UNIX 时间戳和日期时间之间进行转换：

```sql
SELECT 
    UNIX_TIMESTAMP('2025-07-30 14:30:00') AS timestamp_value,
    FROM_UNIXTIME(1753081800) AS datetime_value;
```

结果：

| timestamp_value | datetime_value |
| --- | --- |
| 1753081800 | 2025-07-30 14:30:00 |

### 实际应用
时间日期函数在实际应用中十分常见，例如：

1. 按月份或季度生成销售报表：

```sql
SELECT 
    DATE_FORMAT(sale_date, '%Y-%m') AS month,
    SUM(price * sold_count) AS monthly_revenue
FROM sales
GROUP BY month
ORDER BY month;
```

2. 查找最近 30 天内的活跃帖子：

```sql
SELECT title, author, post_date
FROM forum_posts
WHERE DATEDIFF(CURDATE(), post_date) <= 30
ORDER BY post_date DESC;
```

3. 计算每个帖子的发布时长：

```sql
SELECT 
    title, 
    post_date,
    CONCAT(
        FLOOR(DATEDIFF(CURDATE(), post_date) / 365), '年 ',
        FLOOR((DATEDIFF(CURDATE(), post_date) % 365) / 30), '月 ',
        DATEDIFF(CURDATE(), post_date) % 30, '天'
    ) AS age
FROM forum_posts;
```

时间日期函数能够帮助我们处理与时间相关的复杂查询和计算，对于数据分析、报表生成和业务逻辑实现都非常重要。

### 日期与格式化示例

下面的示例继续使用 4.2 节中的 Websites 表数据。

#### NOW() 函数

NOW() 函数返回当前系统的日期和时间。

##### SQL NOW() 语法

```sql
SELECT NOW() FROM table_name;
```

#### SQL NOW() 实例

下面的 SQL 语句从 "Websites" 表中选取 name，url，及当天日期：

**实例**

```sql
SELECT name, url, Now() AS date
FROM Websites;
```

执行以上 SQL 输出结果如下：

![](../assets/images/now1.jpg)

#### FORMAT() 函数

FORMAT() 函数用于对字段的显示进行格式化。

##### SQL FORMAT() 语法

```sql
SELECT FORMAT(column_name,format) FROM table_name;
```

| 参数 | 描述 |
| --- | --- |
| column_name | 必需。要格式化的字段。 |
| format | 必需。规定格式。 |

#### SQL FORMAT() 实例

下面的 SQL 语句从 "Websites" 表中选取 name, url 以及格式化为 YYYY-MM-DD 的日期：

**实例**

```sql
SELECT name, url, DATE_FORMAT(Now(),'%Y-%m-%d') AS date
FROM
	Websites;
```

执行以上 SQL 输出结果如下：

![](../assets/images/formate1.jpg)

#### SQL 日期（Dates）

![Note](../assets/images/lamp.gif)当我们处理日期时，最难的任务恐怕是确保所插入的日期的格式，与数据库中日期列的格式相匹配。

只要你的数据包含的只是日期部分，运行查询就不会出问题。但是，如果涉及时间部分，情况就有点复杂了。

在讨论日期查询的复杂性之前，我们先来看看最重要的内建日期处理函数。

#### MySQL Date 函数

下面的表格列出了 MySQL 中最重要的内建日期函数：

| 函数 | 描述 |
| --- | --- |
| [NOW()](https://www.runoob.com/sql/func-now.html) | 返回当前的日期和时间 |
| [CURDATE()](https://www.runoob.com/sql/func-curdate.html) | 返回当前的日期 |
| [CURTIME()](https://www.runoob.com/sql/func-curtime.html) | 返回当前的时间 |
| [DATE()](https://www.runoob.com/sql/func-date.html) | 提取日期或日期/时间表达式的日期部分 |
| [EXTRACT()](https://www.runoob.com/sql/func-extract.html) | 返回日期/时间的单独部分 |
| [DATE_ADD()](https://www.runoob.com/sql/func-date-add.html) | 向日期添加指定的时间间隔 |
| [DATE_SUB()](https://www.runoob.com/sql/func-date-sub.html) | 从日期减去指定的时间间隔 |
| [DATEDIFF()](https://www.runoob.com/sql/func-datediff-mysql.html) | 返回两个日期之间的天数 |
| [DATE_FORMAT()](https://www.runoob.com/sql/func-date-format.html) | 用不同的格式显示日期/时间 |

#### SQL Server Date 函数

下面的表格列出了 SQL Server 中最重要的内建日期函数：

| 函数 | 描述 |
| --- | --- |
| [GETDATE()](https://www.runoob.com/sql/func-getdate.html) | 返回当前的日期和时间 |
| [DATEPART()](https://www.runoob.com/sql/func-datepart.html) | 返回日期/时间的单独部分 |
| [DATEADD()](https://www.runoob.com/sql/func-dateadd.html) | 在日期中添加或减去指定的时间间隔 |
| [DATEDIFF()](https://www.runoob.com/sql/func-datediff.html) | 返回两个日期之间的时间 |
| [CONVERT()](https://www.runoob.com/sql/func-convert.html) | 用不同的格式显示日期/时间 |

#### SQL Date 数据类型

**MySQL** 使用下列数据类型在数据库中存储日期或日期/时间值：

- DATE - 格式：YYYY-MM-DD
- DATETIME - 格式：YYYY-MM-DD HH:MM:SS
- TIMESTAMP - 格式：YYYY-MM-DD HH:MM:SS
- YEAR - 格式：YYYY 或 YY

**SQL Server** 使用下列数据类型在数据库中存储日期或日期/时间值：

- DATE - 格式：YYYY-MM-DD
- DATETIME - 格式：YYYY-MM-DD HH:MM:SS
- SMALLDATETIME - 格式：YYYY-MM-DD HH:MM:SS
- TIMESTAMP - 格式：唯一的数字

**注释：**当你在数据库中创建一个新表时，需要为列选择数据类型！

如需了解所有可用的数据类型，可参考第 11 章的数据类型小节。

#### SQL 日期处理

![Note](../assets/images/lamp.gif)如果不涉及时间部分，那么我们可以轻松地比较两个日期！

假设我们有如下的 "Orders" 表：

| OrderId | ProductName | OrderDate |
| --- | --- | --- |
| 1 | Geitost | 2008-11-11 |
| 2 | Camembert Pierrot | 2008-11-09 |
| 3 | Mozzarella di Giovanni | 2008-11-11 |
| 4 | Mascarpone Fabioli | 2008-10-29 |

现在，我们希望从上表中选取 OrderDate 为 "2008-11-11" 的记录。

我们使用下面的 SELECT 语句：

```sql
SELECT * FROM Orders WHERE OrderDate='2008-11-11'
```

结果集如下所示：

| OrderId | ProductName | OrderDate |
| --- | --- | --- |
| 1 | Geitost | 2008-11-11 |
| 3 | Mozzarella di Giovanni | 2008-11-11 |

现在，假设 "Orders" 表如下所示（请注意 "OrderDate" 列中的时间部分）：

| OrderId | ProductName | OrderDate |
| --- | --- | --- |
| 1 | Geitost | 2008-11-11 13:23:44 |
| 2 | Camembert Pierrot | 2008-11-09 15:45:21 |
| 3 | Mozzarella di Giovanni | 2008-11-11 11:12:01 |
| 4 | Mascarpone Fabioli | 2008-10-29 14:56:59 |

如果我们使用和上面一样的 SELECT 语句：

```sql
SELECT * FROM Orders WHERE OrderDate='2008-11-11'

或

SELECT * FROM Orders WHERE OrderDate='2008-11-11 00:00:00'
```

那么我们将得不到结果！因为表中没有"2008-11-11 00:00:00"日期。如果没有时间部分，默认时间为 00:00:00。 **提示：**如果你希望使查询简单且更易维护，那么请不要在日期中使用时间部分！

## 4.4 数值函数

### ROUND() 函数

ROUND() 函数用于把数值字段舍入为指定的小数位数。

#### SQL ROUND() 语法

```sql
SELECT ROUND(column_name,decimals) FROM TABLE_NAME;
```

| 参数 | 描述 |
| --- | --- |
| column_name | 必需。要舍入的字段。 |
| decimals | 可选。规定要返回的小数位数。 |

### SQL ROUND() 实例

**ROUND(X)：** 返回参数 X 的四舍五入的一个整数。

**实例**

```sql
mysql> SELECT ROUND(-1.23);
        -> -1
mysql> SELECT ROUND(-1.58);
        -> -2
mysql> SELECT ROUND(1.58);
        -> 2
```

**ROUND(X,D)：** 返回参数 X 的四舍五入的有 D 位小数的一个数字。如果 D 为 0，结果将没有小数点或小数部分。

**实例**

```sql
mysql> SELECT ROUND(1.298, 1);
        -> 1.3
mysql> SELECT ROUND(1.298, 0);
        -> 1
```

注意：ROUND 返回值被变换为一个 BIGINT!

## 练习题

### 练习 1：聚合函数应用
假设有一个 `user_activities` 表，记录用户在网站的活动，包含 user_id, activity_type, points_earned（每次活动获得的积分）, activity_date 等字段。编写 SQL 查询，计算每个用户的总积分、平均每次活动获得的积分以及最高单次获得的积分。

**答案：**

```sql
SELECT 
    user_id, 
    SUM(points_earned) AS total_points,
    AVG(points_earned) AS avg_points,
    MAX(points_earned) AS max_points
FROM user_activities
GROUP BY user_id;
```

### 练习 2：字符串函数应用
假设 `users` 表中有 email 字段，包含用户的电子邮箱地址。编写一个查询，从邮箱地址中提取用户名部分（@符号之前的部分），并将其转换为全小写。

**答案：**

```sql
SELECT 
    email,
    LOWER(SUBSTRING(email, 1, INSTR(email, '@') - 1)) AS username
FROM users;
```

### 练习 3：日期函数应用
网站上有一个 `interviews` 表，记录了面试经历分享，包含 id, company, position, interview_date, experience 等字段。编写一个查询，找出最近一个季度（最近 3 个月）内分享的面试经历，并按照面试日期降序排列，同时显示距今多少天。

**答案：**

```sql
SELECT 
    company,
    position,
    interview_date,
    DATEDIFF(CURDATE(), interview_date) AS days_ago
FROM interviews
WHERE interview_date >= DATE_SUB(CURDATE(), INTERVAL 3 MONTH)
ORDER BY interview_date DESC;
```
