/**
 * Local-first Travelogue State Store (localStorage + IndexedDB photo cache)
 * Includes clean Starter Demo dataset so users can preview the high-granularity map immediately.
 */

import { uid } from './utils.js?v=10';

const STORAGE_KEY = 'tabilog_japan_data_v1';
const DIRTY_KEY = 'tabilog_japan_dirty_v1';
const IDB_NAME = 'tabilog_photos_db';
const IDB_STORE = 'photos';

// --- IndexedDB for compressed WebP photos (keeps localStorage & JSON tiny) ---
let dbPromise = null;
function openPhotoDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

export async function savePhotoLocal(photoId, dataUrl) {
  const db = await openPhotoDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    tx.objectStore(IDB_STORE).put(dataUrl, photoId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getPhotoLocal(photoId) {
  const db = await openPhotoDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readonly');
    const req = tx.objectStore(IDB_STORE).get(photoId);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
}

export async function deletePhotoLocal(photoId) {
  const db = await openPhotoDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    tx.objectStore(IDB_STORE).delete(photoId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

// --- Schema & Demo Factory ---
export function createEmptyData() {
  return {
    version: 1,
    isDemo: false,
    updatedAt: new Date().toISOString(),
    trips: [],
    municipalities: {},
    railways: [],
    flights: [],
    pois: []
  };
}

export function createDemoData() {
  const t1 = 'trip_demo_kansai';
  const t2 = 'trip_demo_hokkaido';
  return {
    version: 1,
    isDemo: true,
    updatedAt: new Date().toISOString(),
    trips: [
      {
        id: t1,
        name: '2025 春 · 东京、京都与北陆',
        startDate: '2025-04-02',
        endDate: '2025-04-12',
        color: '#2563EB',
        notes: '从香港飞关西，串联京都、金泽、白川乡与东京镰仓。'
      },
      {
        id: t2,
        name: '2024 冬 · 北海道雪国铁道',
        startDate: '2024-12-18',
        endDate: '2024-12-26',
        color: '#059669',
        notes: '从旧金山直飞羽田转新千岁，札幌、小樽、美瑛雪原巡礼。'
      }
    ],
    municipalities: {
      '13101': { code: '13101', pref: '東京都', name: '千代田区', kind: 'city', level: 'stayed', tripId: t1, date: '2025-04-08', notes: '东京站周边与丸之内散步' },
      '13113': { code: '13113', pref: '東京都', name: '渋谷区', kind: 'city', level: 'visited', tripId: t1, date: '2025-04-09', notes: '代官山与明治神宫' },
      '14204': { code: '14204', pref: '神奈川県', name: '鎌倉市', kind: 'city', level: 'visited', tripId: t1, date: '2025-04-10', notes: '乘坐江之电看湘南海岸' },
      '14382': { code: '14382', pref: '神奈川県', name: '箱根町', kind: 'rural', level: 'stayed', tripId: t1, date: '2025-04-11', notes: '强罗温泉一泊二食' },
      '26105': { code: '26105', pref: '京都府', name: '京都市 東山区', kind: 'city', level: 'stayed', tripId: t1, date: '2025-04-03', notes: '清晨八坂通与清水寺周边' },
      '26103': { code: '26103', pref: '京都府', name: '京都市 左京区', kind: 'city', level: 'visited', tripId: t1, date: '2025-04-04', notes: '哲学之道樱花隧道与南禅寺' },
      '17201': { code: '17201', pref: '石川県', name: '金沢市', kind: 'city', level: 'stayed', tripId: t1, date: '2025-04-06', notes: '兼六园、东茶屋街与21世纪美术馆' },
      '21604': { code: '21604', pref: '岐阜県', name: '白川村', kind: 'rural', level: 'visited', tripId: t1, date: '2025-04-05', notes: '合掌造村落清晨静谧时光' },
      '27128': { code: '27128', pref: '大阪府', name: '大阪市 中央区', kind: 'city', level: 'passed', tripId: t1, date: '2025-04-02', notes: '关西空港抵达换乘' },
      '01101': { code: '01101', pref: '北海道', name: '札幌市 中央区', kind: 'city', level: 'stayed', tripId: t2, date: '2024-12-19', notes: '大通公园白色灯树节' },
      '01203': { code: '01203', pref: '北海道', name: '小樽市', kind: 'city', level: 'visited', tripId: t2, date: '2024-12-20', notes: '小樽运河雪景与朝里站海边' },
      '01459': { code: '01459', pref: '北海道', name: '美瑛町', kind: 'rural', level: 'stayed', tripId: t2, date: '2024-12-22', notes: '美瑛雪原丘陵与白须瀑布' }
    },
    railways: [
      {
        id: 'rail_demo_1',
        lineId: 'L0007',
        lineName: '東海道新幹線',
        operator: '東海旅客鉄道',
        category: 'shinkansen',
        fromStation: '東京',
        toStation: '京都',
        fullLine: false,
        km: 476.3,
        tripId: t1,
        date: '2025-04-07',
        trainName: 'のぞみ 24号',
        notes: '右侧 E 座看到了清晰的富士山！'
      },
      {
        id: 'rail_demo_2',
        lineId: 'L0475',
        lineName: '江ノ島電鉄線',
        operator: '江ノ島電鉄',
        category: 'private',
        fromStation: '鎌倉',
        toStation: '藤沢',
        fullLine: true,
        km: 10.0,
        tripId: t1,
        date: '2025-04-10',
        trainName: '江ノ電 305形',
        notes: '穿过民宅巷口后突然豁然开朗的七里滨海岸线。'
      },
      {
        id: 'rail_demo_3',
        lineId: 'L0034',
        lineName: '函館線',
        operator: '北海道旅客鉄道',
        category: 'jr',
        fromStation: '札幌',
        toStation: '小樽',
        fullLine: false,
        km: 33.8,
        tripId: t2,
        date: '2024-12-20',
        trainName: '快速エアポート',
        notes: '钱函到朝里一段贴着冬季日本海飞驰，雪浪极美。'
      }
    ],
    flights: [
      {
        id: 'flt_demo_1',
        fromCode: 'HKG',
        toCode: 'KIX',
        fromName: '香港国际机场',
        toName: '关西国际机场',
        fromCoord: [113.9185, 22.3080],
        toCoord: [135.2440, 34.4347],
        km: 2475,
        airline: '国泰航空',
        flightNo: 'CX506',
        date: '2025-04-02',
        roundTrip: false,
        tripId: t1,
        notes: '香港出发赏樱之旅'
      },
      {
        id: 'flt_demo_2',
        fromCode: 'SFO',
        toCode: 'HND',
        fromName: '旧金山国际机场',
        toName: '东京羽田国际机场',
        fromCoord: [-122.3790, 37.6213],
        toCoord: [139.7798, 35.5494],
        km: 8286,
        airline: '全日空 ANA',
        flightNo: 'NH107',
        date: '2024-12-18',
        roundTrip: false,
        tripId: t2,
        notes: '跨太平洋直飞羽田'
      },
      {
        id: 'flt_demo_3',
        fromCode: 'HND',
        toCode: 'CTS',
        fromName: '东京羽田国际机场',
        toName: '新千岁机场',
        fromCoord: [139.7798, 35.5494],
        toCoord: [141.6923, 42.7752],
        km: 820,
        airline: '日本航空 JAL',
        flightNo: 'JL505',
        date: '2024-12-19',
        roundTrip: true,
        tripId: t2,
        notes: '羽田转机飞札幌'
      }
    ],
    pois: [
      {
        id: 'poi_demo_1',
        type: 'hotel',
        subType: '温泉旅馆',
        name: '强罗花坛 Gora Kadan',
        lng: 139.0486,
        lat: 35.2477,
        address: '神奈川県足柄下郡箱根町強羅 1300',
        rating: 5,
        nights: 1,
        date: '2025-04-11',
        tripId: t1,
        url: '',
        notes: '木构长廊与竹林露天风吕，春季怀石料理非常克制精致。',
        photos: []
      },
      {
        id: 'poi_demo_2',
        type: 'hotel',
        subType: '精品酒店',
        name: '京都柏悦酒店 Park Hyatt Kyoto',
        lng: 135.7805,
        lat: 34.9990,
        address: '京都府京都市東山区高台寺桝屋町 360',
        rating: 5,
        nights: 2,
        date: '2025-04-03',
        tripId: t1,
        url: '',
        notes: '二宁坂旁，傍晚酒吧窗外正对八坂之塔落日。',
        photos: []
      },
      {
        id: 'poi_demo_3',
        type: 'restaurant',
        subType: '寿司·海鲜',
        name: '近江町市场 · もりもり寿し',
        lng: 136.6562,
        lat: 36.5717,
        address: '石川県金沢市青草町 88',
        rating: 5,
        priceTier: '¥¥',
        date: '2025-04-06',
        tripId: t1,
        url: '',
        notes: '北陆喉黑鱼（のどぐろ）和甜虾鲜到难以置信！',
        photos: []
      },
      {
        id: 'poi_demo_4',
        type: 'restaurant',
        subType: '地方特色',
        name: '札幌汤咖喱 GARAKU',
        lng: 141.3547,
        lat: 43.0566,
        address: '北海道札幌市中央区南2条西2丁目',
        rating: 4,
        priceTier: '¥',
        date: '2024-12-19',
        tripId: t2,
        url: '',
        notes: '大雪天排了半小时队，炙烤西兰花和鸡腿配热汤咖喱太治愈。',
        photos: []
      },
      {
        id: 'poi_demo_5',
        type: 'place',
        subType: '乡村·古镇',
        name: '白川乡合掌造聚落',
        lng: 136.9062,
        lat: 36.2578,
        address: '岐阜県大野郡白川村荻町',
        rating: 5,
        date: '2025-04-05',
        tripId: t1,
        url: '',
        notes: '上午 9 点前从城山展望台俯瞰山谷与茅草屋顶，几乎没有旅行团。',
        photos: []
      },
      {
        id: 'poi_demo_6',
        type: 'place',
        subType: '自然秘境',
        name: '美瑛 · 圣诞树之木与雪原',
        lng: 142.4567,
        lat: 43.5419,
        address: '北海道上川郡美瑛町美馬牛',
        rating: 5,
        date: '2024-12-22',
        tripId: t2,
        url: '',
        notes: '纯白雪丘上的孤树，冬日蓝调时刻极其宁静。',
        photos: []
      }
    ]
  };
}

class TravelStore {
  constructor() {
    this.listeners = new Set();
    this.dirtyCount = parseInt(localStorage.getItem(DIRTY_KEY) || '0', 10) || 0;
    this.data = this._load();
  }

  _load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return this._normalize(parsed);
      }
    } catch (e) {
      console.warn('Failed to parse local data, loading demo:', e);
    }
    const demo = createDemoData();
    this._saveRaw(demo, false);
    return demo;
  }

  _normalize(d) {
    return {
      version: 1,
      isDemo: Boolean(d.isDemo),
      updatedAt: d.updatedAt || new Date().toISOString(),
      trips: Array.isArray(d.trips) ? d.trips : [],
      municipalities: d.municipalities && typeof d.municipalities === 'object' ? d.municipalities : {},
      railways: Array.isArray(d.railways) ? d.railways : [],
      flights: Array.isArray(d.flights) ? d.flights : [],
      pois: Array.isArray(d.pois) ? d.pois : []
    };
  }

  _saveRaw(data, markDirty = true) {
    data.updatedAt = new Date().toISOString();
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    if (markDirty) {
      this.dirtyCount += 1;
      localStorage.setItem(DIRTY_KEY, String(this.dirtyCount));
    }
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  emit(reason = 'change') {
    for (const fn of this.listeners) {
      try { fn(this.data, reason); } catch (err) { console.error(err); }
    }
  }

  clearDirty() {
    this.dirtyCount = 0;
    localStorage.setItem(DIRTY_KEY, '0');
    this.emit('sync');
  }

  replaceAll(newData, markDirty = false) {
    this.data = this._normalize(newData);
    this._saveRaw(this.data, markDirty);
    if (!markDirty) {
      this.dirtyCount = 0;
      localStorage.setItem(DIRTY_KEY, '0');
    }
    this.emit('replace');
  }

  clearDemo() {
    this.replaceAll(createEmptyData(), true);
  }

  loadDemo() {
    this.replaceAll(createDemoData(), false);
  }

  // --- Municipalities ---
  setMunicipality(code, info) {
    if (!info || info.level === 'none') {
      delete this.data.municipalities[code];
    } else {
      this.data.municipalities[code] = {
        ...this.data.municipalities[code],
        ...info,
        code
      };
    }
    this.data.isDemo = false;
    this._saveRaw(this.data, true);
    this.emit('municipalities');
  }

  // --- Railways ---
  upsertRailway(item) {
    const idx = this.data.railways.findIndex((r) => r.id === item.id);
    if (idx >= 0) {
      this.data.railways[idx] = { ...this.data.railways[idx], ...item };
    } else {
      this.data.railways.push({ ...item, id: item.id || uid('rail') });
    }
    this.data.isDemo = false;
    this._saveRaw(this.data, true);
    this.emit('railways');
  }

  deleteRailway(id) {
    this.data.railways = this.data.railways.filter((r) => r.id !== id);
    this._saveRaw(this.data, true);
    this.emit('railways');
  }

  // --- Flights ---
  upsertFlight(item) {
    const idx = this.data.flights.findIndex((f) => f.id === item.id);
    if (idx >= 0) {
      this.data.flights[idx] = { ...this.data.flights[idx], ...item };
    } else {
      this.data.flights.push({ ...item, id: item.id || uid('flt') });
    }
    this.data.isDemo = false;
    this._saveRaw(this.data, true);
    this.emit('flights');
  }

  deleteFlight(id) {
    this.data.flights = this.data.flights.filter((f) => f.id !== id);
    this._saveRaw(this.data, true);
    this.emit('flights');
  }

  // --- POIs (Hotels / Restaurants / Places) ---
  upsertPoi(item) {
    const idx = this.data.pois.findIndex((p) => p.id === item.id);
    if (idx >= 0) {
      this.data.pois[idx] = { ...this.data.pois[idx], ...item };
    } else {
      this.data.pois.push({ ...item, id: item.id || uid('poi') });
    }
    this.data.isDemo = false;
    this._saveRaw(this.data, true);
    this.emit('pois');
  }

  deletePoi(id) {
    const target = this.data.pois.find((p) => p.id === id);
    if (target && Array.isArray(target.photos)) {
      for (const ph of target.photos) {
        deletePhotoLocal(ph.id).catch(() => {});
      }
    }
    this.data.pois = this.data.pois.filter((p) => p.id !== id);
    this._saveRaw(this.data, true);
    this.emit('pois');
  }

  // --- Trips ---
  addTrip(trip) {
    const item = { ...trip, id: trip.id || uid('trip') };
    this.data.trips.unshift(item);
    this.data.isDemo = false;
    this._saveRaw(this.data, true);
    this.emit('trips');
    return item;
  }

  deleteTrip(id) {
    this.data.trips = this.data.trips.filter((t) => t.id !== id);
    // Detach trip references cleanly without deleting travel records
    for (const r of this.data.railways) if (r.tripId === id) r.tripId = '';
    for (const f of this.data.flights) if (f.tripId === id) f.tripId = '';
    for (const p of this.data.pois) if (p.tripId === id) p.tripId = '';
    for (const k of Object.keys(this.data.municipalities)) {
      if (this.data.municipalities[k].tripId === id) this.data.municipalities[k].tripId = '';
    }
    this._saveRaw(this.data, true);
    this.emit('trips');
  }
}

export const store = new TravelStore();
