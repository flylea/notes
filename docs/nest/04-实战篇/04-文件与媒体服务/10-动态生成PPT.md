# 动态生成 PPT

假设有一天，你需要整理一份中国所有大学信息的 ppt。

大学的信息是能搜到的，但是一份份整理到 ppt 里也太麻烦了。

能不能用代码自动生成 PPT 呢？

自然是可以的。

这里大学的信息可以从[中国大学 MOOC](https://www.icourse163.org/university/view/all.htm#/)这里抓取：

![图 106-1](../../assets/nest-ref/3b2f7ff8c2bf.webp)

*图 106-1：参考项目的界面、终端或操作结果。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/c7685b256da540b1a6d3cb27f3cd517c~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image)。*

![图 106-1](../../assets/nest-ref/62d67d0aaf48.webp)

*图 106-1：参考项目的界面、终端或操作结果。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/41ede95f567f4a94a1ca714818cdc2fe~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image)。*

我们用 puppeteer 来爬取大学的校徽、名字、介绍，然后用这些信息来生成 pdf 等。

创建个 Nest 项目：

```bash
nest new ppt-generate
```

![图 106-1](../../assets/nest-ref/1f136a8f688c.webp)

*图 106-1：参考项目的界面、终端或操作结果。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/030f1726ea0847c48a0d8ac2337117e0~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image)。*

安装 puppeteer：

```bash
npm install --save puppeteer
```

然后在 AppService 里引入下：

```javascript
import { Injectable } from '@nestjs/common';
import puppeteer from 'puppeteer';

let cache = null;

@Injectable()
export class AppService {
  getHello(): string {
    return 'Hello World!';
  }

  async getUniversityData() {
    if(cache) {
      return cache;
    }
  
    const browser = await puppeteer.launch({
        headless: true,
        defaultViewport: {
            width: 0,
            height: 0
        }
    });
    
    const page = await browser.newPage();
    
    await page.goto('https://www.icourse163.org/university/view/all.htm');
    
    await page.waitForSelector('.u-usitys');
    
    const universityList = await page.$eval('.u-usitys', el => {
        return [...el.querySelectorAll('.u-usity')].map(item => {
          return {
            name: item.querySelector('img').alt,
            img: item.querySelector('img').src,
            link: item.getAttribute('href')
          }
      })
    });

    await browser.close();

    cache = universityList;

    return universityList;
  }
}
```

这里用 puppeteer 抓取中国大学 mooc 的学校列表的信息。

headless 指定 true，不用看界面了。

然后简单在内存做了下 cache，没用 redis。

在 AppController 里加个路由：

```javascript
@Get('list')
async universityList() {
    return this.appService.getUniversityData();
}
```

把服务跑起来：

```bash
npm run start:dev
```

![图 106-1](../../assets/nest-ref/2f88763ce156.webp)

*图 106-1：参考项目的界面、终端或操作结果。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/28491837b2814e89bfc15edc30d80d43~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image)。*

试一下：

![图 106-1](../../assets/nest-ref/3871c600dfd3.webp)

*图 106-1：参考项目的界面、终端或操作结果。来源：[原图](https://p3-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/530b401efb444124904910ab1fed1190~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image)。*

然后继续点进详情页，拿到学校的描述：

![图 106-1](../../assets/nest-ref/62d67d0aaf48.webp)

*图 106-1：参考项目的界面、终端或操作结果。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/41ede95f567f4a94a1ca714818cdc2fe~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image)。*

![图 106-1](../../assets/nest-ref/2b9b9ff24c7f.webp)

*图 106-1：参考项目的界面、终端或操作结果。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/c759433c2be041fbb80ab0a4a3b12f92~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image)。*

抓取每个学校数据的时间太长，我们用 SSE（server sent event）的方式返回数据。

Sever Sent Event 就是服务端返回的 Content-Type 是 text/event-stream，这是一个流，可以多次返回内容，通过这种方式来随时推送数据。

![图 106-1](../../assets/nest-ref/364b5960fd04.webp)

*图 106-1：参考项目的界面、终端或操作结果。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/8d99ee4d7ad0471db06cb16280001d77~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image)。*

SSE 类似这样用：

![图 106-1](../../assets/nest-ref/cdbdce5b62a8.webp)

*图 106-1：参考项目的界面、终端或操作结果。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/d4b36d04da9b4038ba500018334d6a32~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image)。*

改下 AppController

```javascript
@Sse('list')
async universityList() {
    return this.appService.getUniversityData();
}
```

还有 AppService

![图 106-1](../../assets/nest-ref/a5bfd7f44601.webp)

*图 106-1：参考项目的界面、终端或操作结果。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/ec62843bd95a40c094c3985911192f27~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image)。*

```javascript
import { Injectable } from '@nestjs/common';
import puppeteer from 'puppeteer';
import { Observable, Subscriber } from 'rxjs';

let cache = null;

@Injectable()
export class AppService {
  getHello(): string {
    return 'Hello World!';
  }

  async getUniversityData() {
    if(cache) {
      return cache;
    }

    async function getData(observer: Subscriber<Record<string, any>>) {
      
      const browser = await puppeteer.launch({
          headless: true,
          defaultViewport: {
              width: 0,
              height: 0
          }
      });
      
      const page = await browser.newPage();
      
      await page.goto('https://www.icourse163.org/university/view/all.htm');
      
      await page.waitForSelector('.u-usitys');

      const universityList: Array<Record<string, any>> = await page.$eval('.u-usitys', el => {
          return [...el.querySelectorAll('.u-usity')].map(item => {
            return {
              name: item.querySelector('img').alt,
              img: item.querySelector('img').src,
              link: item.getAttribute('href')
            }
        })
      });

      for(let i = 0; i < universityList.length; i ++) {
        const item = universityList[i];
        await page.goto('https://www.icourse163.org' + item.link);

        await page.waitForSelector('.m-cnt');

        const content = await page.$eval('.m-cnt p', el => el.textContent);
        item.desc = content;

        observer.next({data: item});

      }

      await browser.close();

      cache = universityList;
    }

    return  new Observable((observer) => {
      getData(observer);
    });

  }
}
```

主要是返回一个 rxjs 的 Observable 然后不断用 observer.next 返回数据。

试一下：

![图 106-1](../../assets/nest-ref/e2d58359c492.gif)

*图 106-1：参考项目的界面、终端或操作结果。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/b6b115e9a3e44e3db881934be842c497~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image)。*

**SSE 和爬虫简直是绝配！

**

接下来生成 ppt，用 [pptxgenjs](https://www.npmjs.com/package/pptxgenjs) 这个包。

用法很简单：

![图 106-1](../../assets/nest-ref/757810e07b16.webp)

*图 106-1：参考项目的界面、终端或操作结果。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/6966b1961d96426c8ac059e3a119283d~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image)。*

![图 106-1](../../assets/nest-ref/d1f704511f9d.webp)

*图 106-1：参考项目的界面、终端或操作结果。来源：[原图](https://p6-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/4faa895370a748c789116de57ccf4923~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image)。*

new 一个实例，添加一个 Slide，然后添加 text image 等内容，最后写入文件。

我们先测试下：

```bash
npm install --save pptxgenjs
```

新建 test.js

```javascript
const pptxgen = require('pptxgenjs');

const ppt = new pptxgen();

const slide  = ppt.addSlide();

slide.addText('北京大学', { x: '10%', y: '10%', color: '#ff0000', fontSize: 30,  align: ppt.AlignH.center,});

slide.addImage({ 
    path: "https://nos.netease.com/edu-image/F78C41FA9703708FB193137A688F7195.png?imageView&thumbnail=150y150&quality=100", 
    x: '42%',
    y: '25%',
});

slide.addText(`北京大学创办于 1898 年，初名京师大学堂，是中国第一所国立综合性大学，也是当时中国最高教育行政机关。辛亥革命后，于 1912 年改为现名。学校为教育部直属全国重点大学，国家“211 工程”、“985 工程”建设大学、C9 联盟，以及东亚研究型大学协会、国际研究型大学联盟、环太平洋大学联盟、东亚四大学论坛的重要成员。`, 
    { x: '10%', y: '60%', color: '#000000', fontSize: 14,}
);

ppt.writeFile({
    fileName: '中国所有大学.pptx'
})
```

分别指定文字和图片的 x、y，对齐方式 align。

跑一下：

```bash
node ./test.js
```

![图 106-1](../../assets/nest-ref/97ea64d21c6a.webp)

*图 106-1：参考项目的界面、终端或操作结果。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/7d3ae4466df44cfebb60f310ea2478af~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image)。*

打开看一下：

![图 106-1](../../assets/nest-ref/38a85ed583ff.webp)

*图 106-1：参考项目的界面、终端或操作结果。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/0fcade45cdec4a529c275070e3c92fb5~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image)。*

没问题。

然后我们在 list 接口里加一下这个：

顺便替换下校徽图片，之前取的这个：

![图 106-1](../../assets/nest-ref/8eb734632f9a.webp)

*图 106-1：参考项目的界面、终端或操作结果。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/ab6418a383ed4acd9a7cfe8c5f996b7b~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image)。*

换成这里的：

![图 106-1](../../assets/nest-ref/1094b5b65312.webp)

*图 106-1：参考项目的界面、终端或操作结果。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/349f5724193a40a5825b31b9a4b2a8fb~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image)。*

```javascript
import { Injectable } from '@nestjs/common';
import puppeteer from 'puppeteer';
import { Observable, Subscriber } from 'rxjs';
const pptxgen = require('pptxgenjs');

let cache = null;

@Injectable()
export class AppService {
  getHello(): string {
    return 'Hello World!';
  }

  async getUniversityData() {
    if(cache) {
      return cache;
    }

    async function getData(observer: Subscriber<Record<string, any>>) {
      
      const browser = await puppeteer.launch({
          headless: true,
          defaultViewport: {
              width: 0,
              height: 0
          }
      });
      
      const page = await browser.newPage();
      
      await page.goto('https://www.icourse163.org/university/view/all.htm');
      
      await page.waitForSelector('.u-usitys');

      const universityList: Array<Record<string, any>> = await page.$eval('.u-usitys', el => {
          return [...el.querySelectorAll('.u-usity')].map(item => {
            return {
              name: item.querySelector('img').alt,
              link: item.getAttribute('href')
            }
        })
      });

      const ppt = new pptxgen();

      for(let i = 0; i < universityList.length; i ++) {
        const item = universityList[i];
        await page.goto('https://www.icourse163.org' + item.link);

        await page.waitForSelector('.m-cnt');

        const content = await page.$eval('.m-cnt p', el => el.textContent);
        item.desc = content;

        item.img = await page.$eval('.g-doc img', el => el.getAttribute('src'));

        observer.next({data: item});

        const slide = ppt.addSlide();

        slide.addText(item.name, { x: '10%', y: '10%', color: '#ff0000', fontSize: 30,  align: ppt.AlignH.center,});

        slide.addImage({ 
            path: item.img, 
            x: '42%',
            y: '25%',
        });

        slide.addText(item.desc, 
            { x: '10%', y: '60%', color: '#000000', fontSize: 14,}
        );
      }

      await browser.close();

      await ppt.writeFile({
        fileName: '中国所有大学.pptx'
      })

      cache = universityList;
    }

    return  new Observable((observer) => {
      getData(observer);
    });
  }
}
```

![图 106-1](../../assets/nest-ref/e21e4e3da784.webp)

*图 106-1：参考项目的界面、终端或操作结果。来源：[原图](https://p1-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/f54c2e41ca4b4b6ba62b578ccadc1fce~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image)。*

跑一下：

![图 106-1](../../assets/nest-ref/ed42c435561d.webp)

*图 106-1：参考项目的界面、终端或操作结果。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/f5086d500d394dbcbb8f1b416bbd9bc2~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image)。*

跑完之后可以看到，动态生成了 400 多张 ppt：

![图 106-1](../../assets/nest-ref/1f069bd7be81.gif)

*图 106-1：参考项目的界面、终端或操作结果。来源：[原图](https://p9-juejin.byteimg.com/tos-cn-i-k3u1fbpfcp/e8be1fd2d7d3482a8482a54e039c9eb5~tplv-k3u1fbpfcp-jj-mark:0:0:0:0:q75.image)。*

案例代码上传了 github：https://github.com/QuarkGluonPlasma/nestjs-course-code/tree/main/ppt-generate

## 本章小结

我们使用 puppeteer 抓取了大学的信息，用 SSE 的方式创建了接口，不断返回爬取到的数据。

然后用 pptxgenjs 来生成了 ppt。

这样，400 多张 PPT 瞬间就生成了，不用自己手动搞。

## 参考链接

- [Nest 通关秘籍案例代码](https://github.com/QuarkGluonPlasma/nestjs-course-code)
- [NestJS 官方文档](https://docs.nestjs.com/)
