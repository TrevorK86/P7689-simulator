# P7689 老手机模拟器（非官方爱好者作品）

MOTOROLA Timeport P7689 风格的老式 GSM 手机网页模拟器：2D 像素界面（96×64 蓝屏、菜单、拼音输入）＋ 用 Blender 参数化建模的 3D 模型，可在同一个页面里切换 2D / 3D 并共享状态。

## 目录结构
- `P7689-3D/`：Blender 参数化建模脚本 `build_p7689.py`、导出的 `P7689.glb`、预览渲染图。
- `P7689-模拟器/`：网页模拟器（index.html、lcd.js、app.js、actions.js、menu.js、games.js、view3d.js …）与本地服务 `serve.cjs`。
- `P7689-测试/`：测试截图等过程文件。

## 运行
在 `P7689-模拟器` 目录下：
```
node serve.cjs 8792
```
浏览器打开 http://127.0.0.1:8792/index.html （双击 `启动预览.cmd` 亦可）。多机测试用 `启动预览-2号机.cmd`（地址带 ?no=2）。

## 多机短信测试
- 本地服务提供 /api/sms 内存中转 + /api/phone 每机号档案（phones/<机号>.json）。
- 机号在左上角输入框设置，也可用 URL ?no=N 指定。

## 免责声明
本项目为个人学习/怀旧用途的非官方爱好者作品，与摩托罗拉/联想集团无任何关联；界面中的标志与名称已做改动（圈 W / WOTOLORA / TIMEPART / 中国联嗵等）。不包含任何官方维修手册或参考照片。
