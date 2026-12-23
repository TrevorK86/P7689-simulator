# P7689-simulator · 一台开机用了十年的功能机（非官方怀旧模拟器）

这是我用得最久的一台功能机：从初二攥到大二，按键上的字都被拇指磨淡了。它很久没开过机，大概是报废了，也说不定早被我娘当废品卖了。里面那张卡、那几条没回的短信，就那样永久封在了新世纪的第一个十年里。

于是有了这个项目：用网页把它的样子和脾气重新拼出来——一块 96×64 的蓝屏、一套菜单、一枚能打出拼音的九宫格，还有一个用 Blender 参数化建出 3D 模型。现在可以在同一台电脑上开多台模拟器互发短信；下一步打算做跨设备通信和语音通话，方便我媳妇催我下班。

---

This is the feature phone I used the longest — from the second year of middle school to my sophomore year of college. Its keypad legends were worn smooth by my thumb. It hasn't been switched on for years; probably dead, or maybe sold as scrap by my mom. The SIM card inside and the unanswered messages are sealed forever in the first decade of the new century.

So here is this project: rebuilding its look and temper in a web page — a 96×64 blue LCD, the whole menu tree, a T9 keypad that speaks Pinyin, and a parametric 3D model built in Blender. Today multiple simulators on one PC can text each other; next up, cross-device messaging and voice calls — so my wife can tell me to leave work.

---

## 项目策划 / Project Lead
- **钳工牛师傅**（Master Niu, the Fitter）

## 产品开发 / Product Development
- **DeepSeek-V4.1-Flash 1214**

## 截图 / Screenshots

| 3D 正面 | 3D 背面 | 3D 斜视 |
|---|---|---|
| ![3D 正面](screenshots/3d-front.png) | ![3D 背面](screenshots/3d-back.png) | ![3D 斜视](screenshots/3d-hero.png) |

| 2D 标准深灰 | 2D 银灰沙滩金 | 写短信界面 |
|---|---|---|
| ![2D 标准深灰](screenshots/2d-standard.png) | ![2D 银灰沙滩金](screenshots/2d-gold.png) | ![写短信](screenshots/sms-compose.png) |

## 技术特点 / Highlights
- **真·像素屏**：96×64 蓝底黑字，逐点绘制；中/英文混排字库、图标、菜单标题栏、软键提示，全按真机卡位。
- **能打汉字的九宫格**：T9 多击 + 汉语拼音候选，支持电脑键盘/小键盘直接敲字母自动转多击（h→4×2、i→4×3），C 红字 / OK 绿字。
- **一份模型两种看法**：Blender 参数化脚本（1 BU = 1 mm）从参考照片的轮廓表生成机身、按键、透镜、天线；网页里 2D 平面与 3D 实时视图一键切换且状态互通。
- **3D 也能按**：3D 视图里直接点击按键、拨杆上下拖动（±30° 翻转），按键下沉 1 mm 回弹；视角锁开关（苹果风格滑块）在手机下方。
- **多机联调**：同一台电脑可开多台不同机号的模拟器（URL 带 ?no=N 即指定机号），本地 Node 服务做短信中转（/api/sms）与每机号档案（/api/phone），支持发信、收信、回复、删除、未读提示。
- **模拟真实脾气**：电量 12 小时自然耗尽，没电开不了机并闪「电量不足」；右下角点「充电」会插上充电线（2D 机底扁口线、3D 垂坠软线），按钮变成「取消充电」，插电 2 小时充满；本机初始化需输入 000 二次确认。
- **声音也是仿的**：Web Audio 合成双音按键音（DTMF 正弦波）、回铃音、忙音、接通/挂断音、新短信提示音。
- **电话簿与设置**：添加联系人（姓名 + 号码，存 SIM 卡或手机记忆）、网络选择（中国联嗵 / 中国移㗢）、铃声、时间随系统走。
- **可调配色**：标准深灰 / 银灰沙滩金两套外壳，3D 与 2D 同步换色，界面左上角下拉框即选。
- **键盘映射**：方向键 = 拨杆上下左右，回车 = OK，Esc/Backspace/Delete = 返回或删除，↑ 键 = 返回上一级，小键盘数字区整行上下对位（789→123）。

## 在线玩 / Play online
- GitHub Pages：https://trevork86.github.io/P7689-simulator/ （纯静态：单机可玩 2D/3D；短信互通只支持同一浏览器开多个窗口）
- 下载到自己电脑：Code → Download ZIP，解压后进 `P7689-模拟器` 双击 `启动预览.cmd`（需要装 Node.js）；或多机测试用 `启动预览-2号机.cmd`。

## 运行 / Run
在 `P7689-模拟器` 目录下：
```
node serve.cjs 8792
```
浏览器打开 http://127.0.0.1:8792/index.html （或双击 `启动预览.cmd` 开 1 号机，`启动预览-2号机.cmd` 开 2 号机）。

## 跨网域短信 / Cross-network SMS
同一台电脑多窗口互通开箱即用。跨机器（例如 PC ↔ Mac，经 Tailscale 组网）做法：
1. 两台机器都装好本仓库并各跑 `node serve.cjs 8792`（服务默认监听 0.0.0.0，Windows 首次会弹防火墙询问请允许）。
2. 在 `P7689-模拟器/peers.json` 里填对方机器的地址（参照 `peers.example.json`），每台机器填对方的：
   ```json
   ["http://<对方IP或主机名>:8792"]
   ```
3. 重启本地服务（或等它自动重读）。之后本机发出的短信会自动转发给 peers 里的机器，对面收进收件箱；中继带标记不二次转发，不会打转。
4. 也可用 `GET/POST /api/peers` 查看或修改 peer 列表。

## 目录 / Layout
- `P7689-3D/` — Blender 参数化建模脚本 `build_p7689.py`、导出 `P7689.glb`、预览渲染图
- `P7689-模拟器/` — 网页模拟器（index.html、lcd.js、app.js、actions.js、menu.js、games.js、view3d.js、serve.cjs …）

## 声明 / Disclaimer
个人学习与怀旧用途的非官方爱好者作品，与摩托罗拉/联想集团无关；界面中的标志和名称已作改动（圈 W / WATALARO / TIMEPART / 中国联嗵 / 中国移㗢）。仓库不包含任何官方维修手册或参考照片。
