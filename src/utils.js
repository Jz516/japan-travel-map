/**
 * Core utilities: Chinese-Japanese search normalization, geodesic math,
 * antimeridian-safe great-circle arcs, Google Maps URL parser, WebP photo compressor, toasts.
 */

// Key Simplified Chinese -> Japanese Kanji character mappings for Japan place/station/rail search
const CN_TO_JP = {
  '东': '東', '西': '西', '南': '南', '北': '北', '中': '中',
  '涩': '渋', '镰': '鎌', '冈': '岡', '广': '広', '岛': '島',
  '长': '長', '线': '線', '干': '幹', '铁': '鉄', '驿': '駅',
  '站': '駅', '冲': '沖', '绳': '縄', '滨': '浜', '轻': '軽',
  '泽': '沢', '热': '熱', '关': '関', '爱': '愛', '静': '静',
  '叶': '葉', '鸟': '鳥', '德': '徳', '媛': '媛', '福': '福',
  '鹿': '鹿', '儿': '児', '桥': '橋', '樱': '桜', '黑': '黒',
  '龙': '竜', '边': '辺', '县': '県', '区': '区', '厅': '庁',
  '电': '電', '车': '車', '园': '園', '馆': '館', '岚': '嵐',
  '飞': '飛', '驒': '騨', '诹': '諏', '访': '訪', '钏': '釧',
  '网': '網', '汤': '湯', '冢': '塚', '龟': '亀', '鹤': '鶴',
  '盐': '塩', '丰': '豊', '荣': '栄', '乐': '楽', '实': '実',
  '总': '総', '绿': '緑', '乡': '郷', '国': '国', '学': '学',
  '万': '万', '会': '会', '浅': '浅', '泷': '滝', '湾': '湾',
  '门': '門', '间': '間', '开': '開', '关': '関', '阳': '陽',
  '阴': '陰', '陆': '陸', '险': '険', '隐': '隠', '难': '難',
  '雾': '霧', '风': '風', '马': '馬', '鱼': '魚', '鸟': '鳥',
  '鸡': '鶏', '鸣': '鳴', '鸭': '鴨', '鹰': '鷹', '麦': '麦',
  '齐': '斉', '齿': '歯', '宝': '宝', '宫': '宮', '宽': '寛',
  '对': '対', '寿': '寿', '将': '将', '尔': '爾', '屿': '嶼',
  '岁': '歳', '岗': '崗', '岭': '嶺', '庄': '荘', '庆': '慶',
  '库': '庫', '应': '応', '张': '張', '强': '強', '归': '帰',
  '当': '当', '彻': '徹', '怀': '懐', '惠': '恵', '户': '戸',
  '护': '護', '摄': '撮', '新': '新', '时': '時', '晓': '暁',
  '晚': '晩', '术': '術', '机': '機', '权': '権', '条': '条',
  '来': '来', '杨': '楊', '松': '松', '极': '極', '枫': '楓',
  '柏': '柏', '树': '樹', '样': '様', '桦': '樺', '桧': '桧',
  '梦': '夢', '检': '検', '楼': '楼', '横': '横', '步': '歩',
  '气': '気', '汉': '漢', '沟': '溝', '沪': '滬', '泪': '涙',
  '洁': '潔', '济': '済', '浓': '濃', '涉': '渉', '涌': '湧',
  '润': '潤', '渊': '淵', '满': '満', '滩': '灘', '潜': '潜',
  '灵': '霊', '烧': '焼', '烟': '煙', '狮': '獅', '独': '独',
  '狭': '狭', '环': '環', '现': '現', '画': '画', '矶': '磯',
  '矿': '鉱', '研': '研', '碎': '砕', '礼': '礼', '离': '離',
  '种': '種', '稻': '稲', '穗': '穂', '窗': '窓', '筑': '築',
  '红': '紅', '约': '約', '纯': '純', '纸': '紙', '纺': '紡',
  '织': '織', '经': '経', '结': '結', '绘': '絵', '统': '統',
  '丝': '糸', '继': '継', '维': '維', '缘': '縁', '罗': '羅',
  '联': '連', '胜': '勝', '脑': '脳', '舍': '舎', '艺': '芸',
  '节': '節', '苏': '蘇', '莲': '蓮', '荧': '蛍', '营': '営',
  '蓝': '藍', '藏': '蔵', '虑': '慮', '虾': '蝦', '观': '観',
  '视': '視', '觉': '覚', '计': '計', '记': '記', '讲': '講',
  '设': '設', '译': '訳', '诗': '詩', '话': '話', '语': '語',
  '调': '調', '谢': '謝', '贝': '貝', '贤': '賢', '贵': '貴',
  '贺': '賀', '赏': '賞', '赞': '賛', '越': '越', '轨': '軌',
  '转': '転', '轮': '輪', '软': '軟', '辉': '輝', '辽': '遼',
  '达': '達', '迁': '遷', '过': '過', '运': '運', '还': '還',
  '进': '進', '远': '遠', '连': '連', '迟': '遅', '适': '適',
  '选': '選', '邮': '郵', '邻': '隣', '酒': '酒', '钱': '銭',
  '铃': '鈴', '银': '銀', '铺': '舗', '镇': '鎮', '镜': '鏡',
  '阁': '閣', '须': '須', '领': '領', '馆': '館', '饭': '飯',
  '饮': '飲', '饼': '餅', '驾': '駕', '验': '験', '鲜': '鮮',
  '鲤': '鯉', '鲸': '鯨', '鹤': '鶴', '默': '黙', '泻': '潟',
  '枥': '栃', '崎': '崎', '岛': '島', '埼': '埼'
};

export function normalizeQuery(str) {
  if (!str) return '';
  let out = String(str).trim().toLowerCase();
  let mapped = '';
  for (const ch of out) {
    mapped += CN_TO_JP[ch] || ch;
  }
  return mapped.replace(/\s+/g, '');
}

export function uid(prefix = 'id') {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function escapeHtml(str) {
  if (str == null) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;
const EARTH_R_KM = 6371.0088;

export function haversineKm(lng1, lat1, lng2, lat2) {
  const dLat = (lat2 - lat1) * DEG2RAD;
  const dLng = (lng2 - lng1) * DEG2RAD;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * DEG2RAD) * Math.cos(lat2 * DEG2RAD) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_R_KM * Math.asin(Math.min(1, Math.sqrt(a)));
}

export function polylineKm(coords) {
  if (!coords || coords.length < 2) return 0;
  let total = 0;
  for (let i = 1; i < coords.length; i++) {
    total += haversineKm(coords[i - 1][0], coords[i - 1][1], coords[i][0], coords[i][1]);
  }
  return total;
}

/**
 * Generates a smooth geodesic Great-Circle Arc between [lng1, lat1] and [lng2, lat2].
 * Properly unwraps across the Pacific antimeridian (e.g. SFO/LAX/JFK <-> HND/NRT)
 * so MapLibre GL draws a continuous curved path over the Pacific Ocean instead of a line across Eurasia.
 */
export function greatCircleArc(p1, p2, steps = 64) {
  const lon1 = p1[0] * DEG2RAD;
  const lat1 = p1[1] * DEG2RAD;
  const lon2 = p2[0] * DEG2RAD;
  const lat2 = p2[1] * DEG2RAD;

  const sinLat1 = Math.sin(lat1), cosLat1 = Math.cos(lat1);
  const sinLat2 = Math.sin(lat2), cosLat2 = Math.cos(lat2);
  const cosD = Math.max(-1, Math.min(1, sinLat1 * sinLat2 + cosLat1 * cosLat2 * Math.cos(lon2 - lon1)));
  const d = Math.acos(cosD);

  if (d < 1e-6) return [p1, p2];

  const raw = [];
  const sinD = Math.sin(d);
  for (let i = 0; i <= steps; i++) {
    const f = i / steps;
    const A = Math.sin((1 - f) * d) / sinD;
    const B = Math.sin(f * d) / sinD;
    const x = A * cosLat1 * Math.cos(lon1) + B * cosLat2 * Math.cos(lon2);
    const y = A * cosLat1 * Math.sin(lon1) + B * cosLat2 * Math.sin(lon2);
    const z = A * sinLat1 + B * sinLat2;
    const lat = Math.atan2(z, Math.sqrt(x * x + y * y)) * RAD2DEG;
    const lng = Math.atan2(y, x) * RAD2DEG;
    raw.push([lng, lat]);
  }

  // Unwrap longitudes so consecutive steps stay continuous near Japan (~138E)
  const unwrapped = [raw[0].slice()];
  // If starting in Western Hemisphere (e.g. US -122) and heading to Japan (+139), shift negative longitudes into +200..+360 range
  if (unwrapped[0][0] < 0 && raw[raw.length - 1][0] > 90) {
    unwrapped[0][0] += 360;
  }
  for (let i = 1; i < raw.length; i++) {
    let lng = raw[i][0];
    const prev = unwrapped[i - 1][0];
    while (lng - prev > 180) lng -= 360;
    while (lng - prev < -180) lng += 360;
    unwrapped.push([Number(lng.toFixed(4)), Number(raw[i][1].toFixed(4))]);
  }
  return unwrapped;
}

/**
 * Parse Google Maps URLs or raw coordinate pairs into { lat, lng } or null.
 * Supports:
 * - https://www.google.com/maps/place/.../@35.6812,139.7671,17z
 * - ...!3d35.6812!4d139.7671...
 * - ?q=35.6812,139.7671 or ll=35.6812,139.7671
 * - Raw "35.6812, 139.7671" or "35.6812 139.7671"
 */
export function parseLocationInput(text) {
  if (!text) return null;
  const s = text.trim();

  // !3dLAT!4dLNG (most exact pin coordinate in Google Maps URLs)
  const bang = s.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/);
  if (bang) {
    return validateLatLng(parseFloat(bang[1]), parseFloat(bang[2]));
  }

  // @LAT,LNG
  const at = s.match(/@(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/);
  if (at) {
    return validateLatLng(parseFloat(at[1]), parseFloat(at[2]));
  }

  // q=LAT,LNG or ll=LAT,LNG or query=LAT,LNG
  const qp = s.match(/[?&](?:q|ll|query)=(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/);
  if (qp) {
    return validateLatLng(parseFloat(qp[1]), parseFloat(qp[2]));
  }

  // Raw "lat, lng" or "lat lng"
  const raw = s.match(/^(-?\d+(?:\.\d+)?)\s*[,，\s]\s*(-?\d+(?:\.\d+)?)$/);
  if (raw) {
    return validateLatLng(parseFloat(raw[1]), parseFloat(raw[2]));
  }

  return null;
}

function validateLatLng(lat, lng) {
  if (Number.isNaN(lat) || Number.isNaN(lng)) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  return { lat: Number(lat.toFixed(5)), lng: Number(lng.toFixed(5)) };
}

/**
 * Compress an uploaded image File to lightweight WebP dataUrl (maxEdge 1400px, quality 0.80).
 */
export function compressImageToWebP(file, maxEdge = 1400, quality = 0.8) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('无法读取图片'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('图片格式不受支持'));
      img.onload = () => {
        let { width, height } = img;
        if (width > maxEdge || height > maxEdge) {
          if (width >= height) {
            height = Math.round((height * maxEdge) / width);
            width = maxEdge;
          } else {
            width = Math.round((width * maxEdge) / height);
            height = maxEdge;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);
        let dataUrl = canvas.toDataURL('image/webp', quality);
        if (!dataUrl.startsWith('data:image/webp')) {
          dataUrl = canvas.toDataURL('image/jpeg', quality);
        }
        resolve(dataUrl);
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Determine whether a Japanese municipality is urban (city/ward) or rural (town/village).
 */
export function classifyMuniKind(n03_003, n03_004) {
  const full = `${n03_003 || ''}${n03_004 || ''}`;
  const tail = n03_004 || n03_003 || '';
  if (tail.endsWith('村')) return { kind: 'rural', label: '乡村 · 村' };
  if (tail.endsWith('町')) return { kind: 'rural', label: '乡村 · 町' };
  if (tail.endsWith('区') || full.includes('市')) return { kind: 'city', label: tail.endsWith('区') ? '都市 · 区' : '都市 · 市' };
  return { kind: 'city', label: '市町村' };
}

export function formatMuniName(props) {
  const pref = props.N03_001 || '';
  const c3 = props.N03_003 || '';
  const c4 = props.N03_004 || '';
  let shortName = c4 || c3 || pref;
  if (c3 && c4 && c3.endsWith('市')) {
    shortName = `${c3} ${c4}`;
  } else if (c3 && c4 && c3.endsWith('郡')) {
    shortName = `${c4}`;
  }
  const fullName = [pref, c3, c4].filter(Boolean).join(' ');
  return { pref, shortName, fullName, code: props.N03_007 || fullName };
}

export function toast(message, type = 'info', duration = 2800) {
  const container = document.getElementById('toast-container');
  if (!container) return;
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transition = 'opacity 0.25s';
    setTimeout(() => el.remove(), 260);
  }, duration);
}
