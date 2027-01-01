# 日本行记 · TabiLog

高颗粒度日本旅行互动足迹地图（浅色清爽排版），支持在 Mac、Windows 与手机浏览器间通过 **GitHub 私有仓库** 安全同步。

## 核心功能

- **1,906 市区町村高颗粒度城乡足迹**：基于国土交通省「国土数値情報 N03」数据，精确到每一个市、特别区、町、村，支持「住宿过夜 / 游玩停留 / 乘车经过」分级填色、一键涂色画笔、城市(市·区)与乡村(町·村)独立统计，以及 47 都道府县经县值统计。
- **596 条真实日本铁路线与站间轨道切片**：基于「国土数値情報 N02」真实轨道数据，涵盖新干线、JR 在来线、私铁、地铁与地方铁道；支持选定起点站→终点站自动沿真实轨道绘制并计算里程，同时支持手动沿图描点（缆车、渡轮、高速巴士等）。
- **大圆航线**：内置 129 座日本国内及国际机场（含香港 HKG 及美国主要枢纽 SFO/LAX/JFK 等），自动绘制跨太平洋无断层大圆弧线并计算航距。
- **酒店、餐馆与城镇乡村打卡**：支持地图点击选点、粘贴 Google Maps 链接/坐标秒解析、OSM 日本地名搜索三种定位方式，支持评分、价位、游记笔记与浏览器端 WebP 自动压缩照片墙。
- **三款清爽浅色底图**：Carto 清爽浅色、Carto 暖调街道、日本国土地理院淡色地图（GSI）。
- **GitHub 私有仓库同步（Mac ↔ Windows）**：程序本身不含任何个人数据，可免费托管在 GitHub Pages；个人旅行记录与压缩照片通过 Fine-grained PAT 安全读写你自己的私有仓库，带 SHA 冲突检测与本地草稿保护。

## 本地运行

```bash
python3 -m http.server 8080
```

然后在浏览器访问 `http://localhost:8080`。

## 配置 Mac ↔ Windows 跨端同步

1. 在 GitHub 创建一个**私有仓库**（例如 `japan-travel-data`，勾选 Initialize with README）。
2. 在 GitHub `Settings → Developer settings → Personal access tokens → Fine-grained tokens` 新建令牌：
   - **Repository access**：仅选择这 1 个私有仓库 `japan-travel-data`。
   - **Permissions**：仅授予 `Contents: Read and write`。
3. 打开本网页右上角同步按钮，填入用户名、私有仓库名与 Token（仅保存于当前浏览器本地），即可在 Mac 和 Windows 间安全双向同步。

## 数据来源致谢

- 日本行政区划（N03）：国土交通省「国土数値情報」 / `smartnews-smri/japan-topography`
- 日本铁路与车站（N02）：国土交通省「国土数値情報」 / `antfu/mlit-json`
- 底图：© OpenStreetMap / © CARTO / © 国土地理院
