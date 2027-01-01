#!/usr/bin/env python3
"""
Download and optimize high-granularity Japan geographic datasets for TabiLog:
1. Japan 1,906 municipalities + 47 prefectures (TopoJSON from smartnews-smri/japan-topography, MLIT N03)
2. Japan railway lines, stations, and simplified real track geometries (from antfu/mlit-json, MLIT N02)
3. Curated Japanese + International (HK/US/Asia/Europe) airport database
"""

import json
import math
import os
import urllib.request
from collections import defaultdict

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA_DIR = os.path.join(ROOT, "data")
CACHE_DIR = "/tmp/tabi_japan_data_cache"
os.makedirs(DATA_DIR, exist_ok=True)
os.makedirs(CACHE_DIR, exist_ok=True)


def fetch(url, cache_name):
    path = os.path.join(CACHE_DIR, cache_name)
    if os.path.exists(path) and os.path.getsize(path) > 0:
        print(f"[cache] {cache_name}")
        return path
    print(f"[download] {url}")
    req = urllib.request.Request(url, headers={"User-Agent": "TabiLog-Builder/1.0"})
    with urllib.request.urlopen(req, timeout=60) as resp:
        data = resp.read()
    with open(path, "wb") as f:
        f.write(data)
    print(f"  -> {len(data):,} bytes")
    return path


def rdp(points, eps):
    """Ramer-Douglas-Peucker polyline simplification."""
    if len(points) <= 2:
        return points
    # Iterative stack-based RDP to avoid recursion limits
    keep = [False] * len(points)
    keep[0] = True
    keep[-1] = True
    stack = [(0, len(points) - 1)]
    while stack:
        start, end = stack.pop()
        if end <= start + 1:
            continue
        x1, y1 = points[start]
        x2, y2 = points[end]
        dx = x2 - x1
        dy = y2 - y1
        len_sq = dx * dx + dy * dy
        max_dist = -1.0
        max_idx = start
        for i in range(start + 1, end):
            px, py = points[i]
            if len_sq == 0:
                dist = math.hypot(px - x1, py - y1)
            else:
                t = max(0.0, min(1.0, ((px - x1) * dx + (py - y1) * dy) / len_sq))
                proj_x = x1 + t * dx
                proj_y = y1 + t * dy
                dist = math.hypot(px - proj_x, py - proj_y)
            if dist > max_dist:
                max_dist = dist
                max_idx = i
        if max_dist > eps:
            keep[max_idx] = True
            stack.append((start, max_idx))
            stack.append((max_idx, end))
    return [points[i] for i in range(len(points)) if keep[i]]


def quantize_pt(pt, scale=10000):
    return (round(pt[0] * scale), round(pt[1] * scale))


def chain_segments(segments):
    """Merge contiguous segments sharing exact endpoints into longer polylines."""
    if not segments:
        return []
    # Map endpoint key -> set of segment indices
    segs = [list(s) for s in segments if len(s) >= 2]
    used = [False] * len(segs)
    endpoints = defaultdict(list)
    for idx, s in enumerate(segs):
        k0 = quantize_pt(s[0], 5000)
        k1 = quantize_pt(s[-1], 5000)
        endpoints[k0].append((idx, 0))
        endpoints[k1].append((idx, 1))

    chains = []
    for idx in range(len(segs)):
        if used[idx]:
            continue
        used[idx] = True
        chain = list(segs[idx])

        # Extend forward
        while True:
            tail_key = quantize_pt(chain[-1], 5000)
            nxt = None
            for cand_idx, end_pos in endpoints[tail_key]:
                if not used[cand_idx]:
                    nxt = (cand_idx, end_pos)
                    break
            if nxt is None:
                break
            c_idx, e_pos = nxt
            used[c_idx] = True
            c_seg = segs[c_idx]
            if e_pos == 0:
                chain.extend(c_seg[1:])
            else:
                chain.extend(reversed(c_seg[:-1]))

        # Extend backward
        while True:
            head_key = quantize_pt(chain[0], 5000)
            nxt = None
            for cand_idx, end_pos in endpoints[head_key]:
                if not used[cand_idx]:
                    nxt = (cand_idx, end_pos)
                    break
            if nxt is None:
                break
            c_idx, e_pos = nxt
            used[c_idx] = True
            c_seg = segs[c_idx]
            if e_pos == 1:
                chain = c_seg[:-1] + chain
            else:
                chain = list(reversed(c_seg[1:])) + chain

        chains.append(chain)
    return chains


def order_stations(stations):
    """Order stations cleanly along the geographic route using nearest-neighbor from an extreme endpoint."""
    if len(stations) <= 2:
        return stations
    # Find station with minimum/maximum projection along principal spread axis (lat vs lng)
    lngs = [s[1] for s in stations]
    lats = [s[2] for s in stations]
    span_lng = max(lngs) - min(lngs)
    span_lat = max(lats) - min(lats)
    # Start from northeast or east (e.g. Tokyo -> Osaka) or north -> south
    if span_lng >= span_lat:
        start_idx = max(range(len(stations)), key=lambda i: stations[i][1])
    else:
        start_idx = max(range(len(stations)), key=lambda i: stations[i][2])

    remaining = set(range(len(stations)))
    remaining.remove(start_idx)
    order = [start_idx]
    cur = start_idx
    while remaining:
        cx, cy = stations[cur][1], stations[cur][2]
        nxt = min(remaining, key=lambda i: (stations[i][1] - cx) ** 2 + (stations[i][2] - cy) ** 2)
        order.append(nxt)
        remaining.remove(nxt)
        cur = nxt
    return [stations[i] for i in order]


def classify_line(name, operator, rtype):
    if "新幹線" in name or "リニア" in name:
        return "shinkansen"
    if rtype == 11 or "旅客鉄道" in operator or operator.startswith("JR"):
        return "jr"
    metro_ops = (
        "地下鉄", "メトロ", "交通局", "大阪市高速電気軌道",
        "札幌市", "仙台市", "東京都", "横浜市", "名古屋市", "京都市", "神戸市", "福岡市"
    )
    if any(k in operator for k in metro_ops) or "地下鉄" in name or rtype in (21, 22, 23, 24, 25):
        return "metro"
    return "private"


def build_municipalities():
    muni_path = fetch(
        "https://raw.githubusercontent.com/smartnews-smri/japan-topography/main/data/municipality/topojson/s0010/N03-21_210101.json",
        "N03-21_s0010.topojson",
    )
    pref_path = fetch(
        "https://raw.githubusercontent.com/smartnews-smri/japan-topography/main/data/municipality/topojson/s0010/prefectures.json",
        "prefectures_s0010.topojson",
    )
    with open(muni_path, "rb") as src, open(os.path.join(DATA_DIR, "japan-municipalities.topojson"), "wb") as dst:
        dst.write(src.read())
    with open(pref_path, "rb") as src, open(os.path.join(DATA_DIR, "japan-prefectures.topojson"), "wb") as dst:
        dst.write(src.read())
    print("[ok] copied municipalities & prefectures TopoJSON")


def build_railways():
    lines_path = fetch(
        "https://raw.githubusercontent.com/antfu/mlit-json/main/data/lines.json",
        "mlit_lines.json",
    )
    stations_path = fetch(
        "https://raw.githubusercontent.com/antfu/mlit-json/main/data/stations.json",
        "mlit_stations.json",
    )
    sections_path = fetch(
        "https://raw.githubusercontent.com/antfu/mlit-json/main/data/sections.json",
        "mlit_sections.json",
    )

    with open(lines_path, "r", encoding="utf-8") as f:
        raw_lines = json.load(f)
    with open(stations_path, "r", encoding="utf-8") as f:
        raw_stations = json.load(f)
    with open(sections_path, "r", encoding="utf-8") as f:
        raw_sections = json.load(f)

    # Group stations by (operator, line) deduplicating by station name
    stations_by_line = defaultdict(dict)
    for st in raw_stations:
        key = (st["operator"], st["line"])
        name = st["name"]
        if name not in stations_by_line[key]:
            stations_by_line[key][name] = [
                name,
                round(st["lng"], 4),
                round(st["lat"], 4),
            ]

    # Group track sections by (operator, line)
    sections_by_line = defaultdict(list)
    for sec in raw_sections:
        key = (sec["operator"], sec["line"])
        coords = sec.get("coordinates")
        if coords and len(coords) >= 2:
            sections_by_line[key].append(coords)

    catalog = []
    tracks = {}

    # Sort lines: Shinkansen first, then JR, then Metro, then Private, then name
    cat_rank = {"shinkansen": 0, "jr": 1, "metro": 2, "private": 3}

    enriched = []
    for ln in raw_lines:
        op = ln["operator"]
        name = ln["name"]
        rtype = ln.get("type", 12)
        cat = classify_line(name, op, rtype)
        key = (op, name)
        st_list = list(stations_by_line.get(key, {}).values())
        sec_list = sections_by_line.get(key, [])
        if not st_list and not sec_list:
            continue
        enriched.append((cat_rank[cat], name, op, cat, st_list, sec_list))

    enriched.sort(key=lambda x: (x[0], x[1], x[2]))

    total_pts_before = 0
    total_pts_after = 0

    for idx, (_, name, op, cat, st_list, sec_list) in enumerate(enriched):
        line_id = f"L{idx:04d}"
        ordered_st = order_stations(st_list)

        # Chain & simplify sections
        for s in sec_list:
            total_pts_before += len(s)
        chained = chain_segments(sec_list)
        eps = 0.00045 if cat == "shinkansen" else 0.00025
        simplified = []
        for ch in chained:
            simp = rdp(ch, eps)
            rounded = [[round(p[0], 4), round(p[1], 4)] for p in simp]
            # Remove consecutive duplicates
            dedup = [rounded[0]]
            for p in rounded[1:]:
                if p != dedup[-1]:
                    dedup.append(p)
            if len(dedup) >= 2:
                simplified.append(dedup)
                total_pts_after += len(dedup)

        catalog.append({
            "id": line_id,
            "n": name,
            "o": op,
            "c": cat,
            "s": ordered_st,
        })
        tracks[line_id] = simplified

    cat_out = os.path.join(DATA_DIR, "rail-catalog.json")
    trk_out = os.path.join(DATA_DIR, "rail-tracks.json")

    with open(cat_out, "w", encoding="utf-8") as f:
        json.dump(catalog, f, ensure_ascii=False, separators=(",", ":"))
    with open(trk_out, "w", encoding="utf-8") as f:
        json.dump(tracks, f, ensure_ascii=False, separators=(",", ":"))

    print(f"[ok] railways: {len(catalog)} lines, points {total_pts_before:,} -> {total_pts_after:,}")
    print(f"  rail-catalog.json: {os.path.getsize(cat_out):,} bytes")
    print(f"  rail-tracks.json:  {os.path.getsize(trk_out):,} bytes")


def build_airports():
    # Comprehensive Japan domestic + Hong Kong + US + Asia + Europe + Oceania airports
    # [iata, zh, ja, en, city, region, lng, lat]
    airports = [
        # --- Japan Major & Regional ---
        ["HND", "东京羽田国际机场", "羽田空港", "Tokyo Haneda", "东京", "JP", 139.7798, 35.5494],
        ["NRT", "东京成田国际机场", "成田国際空港", "Tokyo Narita", "东京/千叶", "JP", 140.3929, 35.7720],
        ["KIX", "关西国际机场", "関西国際空港", "Kansai International", "大阪", "JP", 135.2440, 34.4347],
        ["ITM", "大阪伊丹机场", "大阪国際空港 (伊丹)", "Osaka Itami", "大阪", "JP", 135.4382, 34.7855],
        ["UKB", "神户机场", "神戸空港", "Kobe", "神户", "JP", 135.2239, 34.6328],
        ["NGO", "中部国际机场", "中部国際空港 (セントレア)", "Chubu Centrair", "名古屋", "JP", 136.8054, 34.8584],
        ["NKM", "名古屋小牧机场", "県営名古屋空港", "Nagoya Komaki", "名古屋", "JP", 136.9244, 35.2550],
        ["CTS", "新千岁机场", "新千歳空港", "New Chitose", "札幌", "JP", 141.6923, 42.7752],
        ["OKD", "札幌丘珠机场", "丘珠空港", "Sapporo Okadama", "札幌", "JP", 141.3814, 43.1161],
        ["HKD", "函馆机场", "函館空港", "Hakodate", "函馆", "JP", 140.8219, 41.7700],
        ["AKJ", "旭川机场", "旭川空港", "Asahikawa", "旭川", "JP", 142.4475, 43.6708],
        ["OBO", "带广机场", "帯広空港", "Obihiro", "带广", "JP", 143.2172, 42.7333],
        ["KUH", "钏路机场", "釧路空港", "Kushiro", "钏路", "JP", 144.1931, 43.0410],
        ["MMB", "女满别机场", "女満別空港", "Memanbetsu", "网走/知床", "JP", 144.1641, 43.8806],
        ["SHB", "中标津机场", "中標津空港", "Nakashibetsu", "根室", "JP", 144.9600, 43.5775],
        ["WKJ", "稚内机场", "稚内空港", "Wakkanai", "稚内", "JP", 141.8008, 45.4042],
        ["RIS", "利尻机场", "利尻空港", "Rishiri", "利尻岛", "JP", 141.1864, 45.2420],
        ["AOJ", "青森机场", "青森空港", "Aomori", "青森", "JP", 140.6886, 40.7347],
        ["MSJ", "三泽机场", "三沢空港", "Misawa", "三泽", "JP", 141.3684, 40.7032],
        ["AXT", "秋田机场", "秋田空港", "Akita", "秋田", "JP", 140.2186, 39.6156],
        ["ONJ", "大馆能代机场", "大館能代空港", "Odate-Noshiro", "大馆", "JP", 140.3717, 40.1919],
        ["HNA", "花卷机场", "いわて花巻空港", "Hanamaki", "盛冈/花卷", "JP", 141.1353, 39.4286],
        ["SDJ", "仙台机场", "仙台空港", "Sendai", "仙台", "JP", 140.9170, 38.1397],
        ["GAJ", "山形机场", "山形空港", "Yamagata", "山形", "JP", 140.3711, 38.4119],
        ["SYO", "庄内机场", "庄内空港", "Shonai", "鹤冈/酒田", "JP", 139.7872, 38.8122],
        ["FKS", "福岛机场", "福島空港", "Fukushima", "福岛", "JP", 140.4281, 37.2274],
        ["IBR", "茨城机场", "茨城空港", "Ibaraki", "茨城", "JP", 140.4153, 36.1811],
        ["OIM", "大岛机场", "大島空港", "Oshima", "伊豆大岛", "JP", 139.3603, 34.7820],
        ["HAC", "八丈岛机场", "八丈島空港", "Hachijojima", "八丈岛", "JP", 139.7858, 33.1150],
        ["KIJ", "新潟机场", "新潟空港", "Niigata", "新潟", "JP", 139.1116, 37.9558],
        ["TOY", "富山机场", "富山空港", "Toyama", "富山", "JP", 137.1875, 36.6483],
        ["KMQ", "小松机场", "小松空港", "Komatsu", "金泽/小松", "JP", 136.4065, 36.3946],
        ["NTQ", "能登机场", "のと里山空港", "Noto", "轮岛/能登", "JP", 136.9622, 37.2933],
        ["MMJ", "松本机场", "信州まつもと空港", "Matsumoto", "松本", "JP", 137.9228, 36.1668],
        ["FSZ", "静冈机场", "富士山静岡空港", "Mt. Fuji Shizuoka", "静冈", "JP", 138.1894, 34.7961],
        ["SHM", "南纪白滨机场", "南紀白浜空港", "Nanki-Shirahama", "白滨", "JP", 135.3644, 33.6622],
        ["TTJ", "鸟取机场", "鳥取砂丘コナン空港", "Tottori", "鸟取", "JP", 134.1664, 35.5301],
        ["YGJ", "米子机场", "米子鬼太郎空港", "Yonago", "米子/境港", "JP", 133.2364, 35.4922],
        ["IZO", "出云机场", "出雲縁結び空港", "Izumo", "出云/松江", "JP", 132.8900, 35.4136],
        ["IWJ", "石见机场", "萩・石見空港", "Iwami", "益田/津和野", "JP", 131.7903, 34.6764],
        ["OKI", "隐岐机场", "隠岐世界ジオパーク空港", "Oki", "隐岐群岛", "JP", 133.3233, 36.1783],
        ["OKJ", "冈山机场", "岡山桃太郎空港", "Okayama", "冈山", "JP", 133.8553, 34.7569],
        ["HIJ", "广岛机场", "広島空港", "Hiroshima", "广岛", "JP", 132.9194, 34.4361],
        ["IWK", "岩国锦带桥机场", "岩国錦帯橋空港", "Iwakuni", "岩国", "JP", 132.2356, 34.1439],
        ["UBJ", "山口宇部机场", "山口宇部空港", "Yamaguchi Ube", "宇部/山口", "JP", 131.2786, 33.9300],
        ["TKS", "德岛机场", "徳島阿波おどり空港", "Tokushima", "德岛", "JP", 134.6066, 34.1328],
        ["TAK", "高松机场", "高松空港", "Takamatsu", "高松", "JP", 134.0156, 34.2142],
        ["MYJ", "松山机场", "松山空港", "Matsuyama", "松山", "JP", 132.6997, 33.8272],
        ["KCZ", "高知机场", "高知龍馬空港", "Kochi", "高知", "JP", 133.6694, 33.5461],
        ["FUK", "福冈机场", "福岡空港", "Fukuoka", "福冈", "JP", 130.4507, 33.5859],
        ["KKJ", "北九州机场", "北九州空港", "Kitakyushu", "北九州", "JP", 131.0347, 33.8459],
        ["HSG", "佐贺机场", "九州佐賀国際空港", "Saga", "佐贺", "JP", 130.3022, 33.1497],
        ["NGS", "长崎机场", "長崎空港", "Nagasaki", "长崎", "JP", 129.9136, 32.9169],
        ["FUJ", "福江机场", "五島つばき空港", "Goto-Fukue", "五岛列岛", "JP", 128.8328, 32.6663],
        ["TSJ", "对马机场", "対馬やまねこ空港", "Tsushima", "对马", "JP", 129.3306, 34.2849],
        ["KMJ", "熊本机场", "阿蘇くまもと空港", "Kumamoto", "熊本", "JP", 130.8551, 32.8373],
        ["OIT", "大分机场", "大分空港", "Oita", "大分/别府", "JP", 131.7372, 33.4794],
        ["KMI", "宫崎机场", "宮崎ブーゲンビリア空港", "Miyazaki", "宫崎", "JP", 131.4486, 31.8772],
        ["KOJ", "鹿儿岛机场", "鹿児島空港", "Kagoshima", "鹿儿岛", "JP", 130.7194, 31.8034],
        ["KUM", "屋久岛机场", "屋久島空港", "Yakushima", "屋久岛", "JP", 130.6591, 30.3856],
        ["TNE", "种子岛机场", "種子島空港", "Tanegashima", "种子岛", "JP", 130.9914, 30.6051],
        ["ASJ", "奄美机场", "奄美空港", "Amami", "奄美大岛", "JP", 129.7125, 28.4306],
        ["OKA", "那霸机场", "那覇空港", "Naha", "冲绳那霸", "JP", 127.6465, 26.1958],
        ["MMY", "宫古机场", "宮古空港", "Miyako", "宫古岛", "JP", 125.2951, 24.7828],
        ["SHI", "下地岛机场", "みやこ下地島空港", "Shimojishima", "宫古/下地岛", "JP", 125.1447, 24.8267],
        ["ISG", "新石垣机场", "新石垣空港", "New Ishigaki", "石垣岛", "JP", 124.2450, 24.3964],
        ["UEO", "久米岛机场", "久米島空港", "Kumejima", "久米岛", "JP", 126.7138, 26.3635],
        ["OGN", "与那国机场", "与那国空港", "Yonaguni", "与那国岛", "JP", 122.9788, 24.4675],

        # --- Hong Kong / Macau / Taiwan ---
        ["HKG", "香港国际机场", "香港国際空港", "Hong Kong International", "香港", "HK", 113.9185, 22.3080],
        ["MFM", "澳门国际机场", "マカオ国際空港", "Macau International", "澳门", "MO", 113.5916, 22.1496],
        ["TPE", "台北桃园国际机场", "台湾桃園国際空港", "Taipei Taoyuan", "台北", "TW", 121.2342, 25.0797],
        ["TSA", "台北松山机场", "台北松山空港", "Taipei Songshan", "台北", "TW", 121.5526, 25.0694],
        ["KHH", "高雄国际机场", "高雄国際空港", "Kaohsiung", "高雄", "TW", 120.3500, 22.5771],
        ["RMQ", "台中清泉岗机场", "台中空港", "Taichung", "台中", "TW", 120.6206, 24.2647],

        # --- United States & Canada ---
        ["SFO", "旧金山国际机场", "サンフランシスコ国際空港", "San Francisco International", "旧金山", "US", -122.3790, 37.6213],
        ["LAX", "洛杉矶国际机场", "ロサンゼルス国際空港", "Los Angeles International", "洛杉矶", "US", -118.4085, 33.9416],
        ["SEA", "西雅图-塔科马国际机场", "シアトル・タコマ国際空港", "Seattle-Tacoma International", "西雅图", "US", -122.3088, 47.4502],
        ["JFK", "纽约肯尼迪国际机场", "ジョン・F・ケネディ国際空港", "New York JFK", "纽约", "US", -73.7781, 40.6413],
        ["EWR", "纽瓦克自由国际机场", "ニューアーク・リバティー国際空港", "Newark Liberty", "纽约/纽瓦克", "US", -74.1745, 40.6895],
        ["BOS", "波士顿洛根国际机场", "ボストン・ローガン国際空港", "Boston Logan", "波士顿", "US", -71.0096, 42.3656],
        ["IAD", "华盛顿杜勒斯国际机场", "ワシントン・ダレス国際空港", "Washington Dulles", "华盛顿", "US", -77.4565, 38.9531],
        ["ORD", "芝加哥奥黑尔国际机场", "シカゴ・オヘア国際空港", "Chicago O'Hare", "芝加哥", "US", -87.9073, 41.9742],
        ["DFW", "达拉斯-沃思堡国际机场", "ダラス・フォートワース国際空港", "Dallas/Fort Worth", "达拉斯", "US", -97.0403, 32.8998],
        ["IAH", "休斯敦乔治·布什洲际机场", "ジョージ・ブッシュ・インターコンチネンタル空港", "Houston Intercontinental", "休斯敦", "US", -95.3368, 29.9902],
        ["ATL", "亚特兰大哈茨菲尔德-杰克逊机场", "アトランタ国際空港", "Atlanta Hartsfield-Jackson", "亚特兰大", "US", -84.4277, 33.6407],
        ["HNL", "檀香山丹尼尔·井上国际机场", "ダニエル・K・イノウエ国際空港", "Honolulu International", "火奴鲁鲁", "US", -157.9225, 21.3187],
        ["SJC", "圣何塞国际机场", "サンノゼ国際空港", "San Jose Mineta", "圣何塞", "US", -121.9290, 37.3639],
        ["SAN", "圣地亚哥国际机场", "サンディエゴ国際空港", "San Diego International", "圣地亚哥", "US", -117.1933, 32.7338],
        ["DEN", "丹佛国际机场", "デンバー国際空港", "Denver International", "丹佛", "US", -104.6737, 39.8561],
        ["MSP", "明尼阿波利斯-圣保罗机场", "ミネアポリス・セントポール国際空港", "Minneapolis-Saint Paul", "明尼阿波利斯", "US", -93.2223, 44.8848],
        ["DTW", "底特律都会机场", "デトロイト・メトロポリタン空港", "Detroit Metropolitan", "底特律", "US", -83.3554, 42.2162],
        ["MIA", "迈阿密国际机场", "マイアミ国際空港", "Miami International", "迈阿密", "US", -80.2870, 25.7959],
        ["LAS", "拉斯维加斯哈里·里德机场", "ハリー・リード国際空港", "Las Vegas Harry Reid", "拉斯维加斯", "US", -115.1537, 36.0840],
        ["YVR", "温哥华国际机场", "バンクーバー国際空港", "Vancouver International", "温哥华", "CA", -123.1815, 49.1967],
        ["YYZ", "多伦多皮尔逊国际机场", "トロント・ピアソン国際空港", "Toronto Pearson", "多伦多", "CA", -79.6248, 43.6777],

        # --- Mainland China ---
        ["PVG", "上海浦东国际机场", "上海浦東国際空港", "Shanghai Pudong", "上海", "CN", 121.8052, 31.1443],
        ["SHA", "上海虹桥国际机场", "上海虹橋国際空港", "Shanghai Hongqiao", "上海", "CN", 121.3363, 31.1979],
        ["PEK", "北京首都国际机场", "北京首都国際空港", "Beijing Capital", "北京", "CN", 116.5975, 40.0799],
        ["PKX", "北京大兴国际机场", "北京大興国際空港", "Beijing Daxing", "北京", "CN", 116.4106, 39.5098],
        ["CAN", "广州白云国际机场", "広州白雲国際空港", "Guangzhou Baiyun", "广州", "CN", 113.2988, 23.3924],
        ["SZX", "深圳宝安国际机场", "深圳宝安国際空港", "Shenzhen Bao'an", "深圳", "CN", 113.8107, 22.6393],
        ["CTU", "成都双流国际机场", "成都双流国際空港", "Chengdu Shuangliu", "成都", "CN", 103.9471, 30.5785],
        ["TFU", "成都天府国际机场", "成都天府国際空港", "Chengdu Tianfu", "成都", "CN", 104.4413, 30.3125],
        ["HGH", "杭州萧山国际机场", "杭州蕭山国際空港", "Hangzhou Xiaoshan", "杭州", "CN", 120.4345, 30.2295],
        ["NKG", "南京禄口国际机场", "南京禄口国際空港", "Nanjing Lukou", "南京", "CN", 118.8620, 31.7420],
        ["XMN", "厦门高崎国际机场", "廈門高崎国際空港", "Xiamen Gaoqi", "厦门", "CN", 118.1277, 24.5440],
        ["DLC", "大连周水子国际机场", "大連周水子国際空港", "Dalian Zhoushuizi", "大连", "CN", 121.5386, 38.9657],
        ["TAO", "青岛胶东国际机场", "青島膠東国際空港", "Qingdao Jiaodong", "青岛", "CN", 120.0956, 36.3661],

        # --- East / SE Asia / Europe / Oceania ---
        ["ICN", "首尔仁川国际机场", "仁川国際空港", "Seoul Incheon", "首尔", "KR", 126.4407, 37.4602],
        ["GMP", "首尔金浦国际机场", "金浦国際空港", "Seoul Gimpo", "首尔", "KR", 126.7906, 37.5583],
        ["PUS", "釜山金海国际机场", "金海国際空港", "Busan Gimhae", "釜山", "KR", 128.9382, 35.1796],
        ["SIN", "新加坡樟宜机场", "シンガポール・チャンギ国際空港", "Singapore Changi", "新加坡", "SG", 103.9915, 1.3644],
        ["BKK", "曼谷素万那普国际机场", "スワンナプーム国際空港", "Bangkok Suvarnabhumi", "曼谷", "TH", 100.7501, 13.6900],
        ["KUL", "吉隆坡国际机场", "クアラルンプール国際空港", "Kuala Lumpur International", "吉隆坡", "MY", 101.7099, 2.7456],
        ["MNL", "马尼拉国际机场", "ニノイ・アキノ国際空港", "Manila Ninoy Aquino", "马尼拉", "PH", 121.0198, 14.5086],
        ["SGN", "胡志明市新山一机场", "タンソンニャット国際空港", "Ho Chi Minh City", "胡志明市", "VN", 106.6519, 10.8188],
        ["HAN", "河内内排国际机场", "ノイバイ国際空港", "Hanoi Noi Bai", "河内", "VN", 105.8072, 21.2212],
        ["LHR", "伦敦希思罗机场", "ロンドン・ヒースロー空港", "London Heathrow", "伦敦", "GB", -0.4543, 51.4700],
        ["CDG", "巴黎戴高乐机场", "パリ＝シャルル・ド・ゴール空港", "Paris Charles de Gaulle", "巴黎", "FR", 2.5479, 49.0097],
        ["FRA", "法兰克福国际机场", "フランクフルト空港", "Frankfurt", "法兰克福", "DE", 8.5622, 50.0379],
        ["ZRH", "苏黎世机场", "チューリッヒ空港", "Zurich", "苏黎世", "CH", 8.5492, 47.4647],
        ["AMS", "阿姆斯特丹史基浦机场", "アムステルダム・スキポール空港", "Amsterdam Schiphol", "阿姆斯特丹", "NL", 4.7683, 52.3105],
        ["HEL", "赫尔辛基万塔机场", "ヘルシンキ・ヴァンター国際空港", "Helsinki-Vantaa", "赫尔辛基", "FI", 24.9633, 60.3172],
        ["IST", "伊斯坦布尔机场", "イスタンブール空港", "Istanbul", "伊斯坦布尔", "TR", 28.7519, 41.2753],
        ["DXB", "迪拜国际机场", "ドバイ国際空港", "Dubai International", "迪拜", "AE", 55.3657, 25.2532],
        ["DOH", "多哈哈马德国际机场", "ハマド国際空港", "Doha Hamad", "多哈", "QA", 51.6081, 25.2731],
        ["SYD", "悉尼国际机场", "シドニー国際空港", "Sydney", "悉尼", "AU", 151.1772, -33.9461],
        ["MEL", "墨尔本机场", "メルボルン空港", "Melbourne", "墨尔本", "AU", 144.8433, -37.6733],
        ["AKL", "奥克兰机场", "オークランド国際空港", "Auckland", "奥克兰", "NZ", 174.7850, -37.0082],
    ]
    out = [
        {"code": a[0], "zh": a[1], "ja": a[2], "en": a[3], "city": a[4], "r": a[5], "lng": a[6], "lat": a[7]}
        for a in airports
    ]
    path = os.path.join(DATA_DIR, "airports.json")
    with open(path, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
    print(f"[ok] airports.json: {len(out)} airports ({os.path.getsize(path):,} bytes)")


if __name__ == "__main__":
    build_municipalities()
    build_railways()
    build_airports()
    print("[done] all Japan datasets built successfully!")
