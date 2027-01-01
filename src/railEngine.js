/**
 * High-Granularity Japanese Railway Geometry & Nationwide Multi-Line Router
 * - Single-line mode: traces exact MLIT N02 track curves between any two stations on any of Japan's 596 lines.
 * - Cross-line / Limited Express mode: operator-aware A* over the entire 41,814-vertex national rail graph,
 *   seamlessly routing Limited Express trains across multiple regional JR main lines & through-service private lines!
 */

import { haversineKm, polylineKm, normalizeQuery } from './utils.js?v=10';
import { expandSearchTerms } from './placeNames.js?v=10';

export const LIMITED_EXPRESS_PRESETS = [
  { name: '特急 踊り子 / サフィール踊り子', stops: ['東京', '伊豆急下田'], operator: 'JR東日本・伊豆急行', avoidShinkansen: true },
  { name: '特急 富士回遊', stops: ['新宿', '河口湖'], operator: 'JR東日本・富士山麓電気鉄道', avoidShinkansen: true },
  { name: '特急 あずさ / かいじ', stops: ['新宿', '松本'], operator: 'JR東日本', avoidShinkansen: true },
  { name: '成田エクスプレス (N\'EX)', stops: ['成田空港', '東京', '新宿'], operator: 'JR東日本', avoidShinkansen: true },
  { name: '特急 ひたち', stops: ['品川', 'いわき', '仙台'], operator: 'JR東日本', avoidShinkansen: true },
  { name: '特急 ひだ (高山本線)', stops: ['名古屋', '岐阜', '富山'], operator: 'JR東海・JR西日本', avoidShinkansen: true },
  { name: '特急 しなの', stops: ['名古屋', '長野'], operator: 'JR東海・JR東日本', avoidShinkansen: true },
  { name: '特急 サンダーバード', stops: ['大阪', '京都', '敦賀'], operator: 'JR西日本', avoidShinkansen: true },
  { name: '特急 はるか (関空特急)', stops: ['関西空港', '京都'], operator: 'JR西日本', avoidShinkansen: true },
  { name: '特急 くろしお', stops: ['新大阪', '白浜'], operator: 'JR西日本', avoidShinkansen: true },
  { name: '特急 きのさき', stops: ['京都', '城崎温泉'], operator: 'JR西日本', avoidShinkansen: true },
  { name: '特急 スーパーはくと', stops: ['京都', '鳥取'], operator: 'JR西日本・智頭急行', avoidShinkansen: true },
  { name: '近鉄特急 ひのとり', stops: ['大阪難波', '近鉄名古屋'], operator: '近畿日本鉄道', avoidShinkansen: true },
  { name: '特急 やくも', stops: ['岡山', '倉敷', '出雲市'], operator: 'JR西日本', avoidShinkansen: true },
  { name: '特急 しおかぜ', stops: ['岡山', '松山'], operator: 'JR四国・JR西日本', avoidShinkansen: true },
  { name: '特急 南風', stops: ['岡山', '高知'], operator: 'JR四国・JR西日本', avoidShinkansen: true },
  { name: '特急 ゆふいんの森', stops: ['博多', '由布院', '別府'], operator: 'JR九州', avoidShinkansen: true },
  { name: '特急 ソニック', stops: ['博多', '大分'], operator: 'JR九州', avoidShinkansen: true },
  { name: '特急 北斗', stops: ['札幌', '苫小牧', '函館'], operator: 'JR北海道', avoidShinkansen: true },
  { name: '特急 おおぞら', stops: ['札幌', '釧路'], operator: 'JR北海道', avoidShinkansen: true },
  { name: '特急 宗谷', stops: ['札幌', '旭川', '稚内'], operator: 'JR北海道', avoidShinkansen: true },
  { name: '寝台特急 サンライズ出雲', stops: ['東京', '名古屋', '大阪', '岡山', '倉敷', '出雲市'], operator: 'JR各社', avoidShinkansen: true }
];

// Lightweight binary min-heap for fast A* routing (~1-10ms across all of Japan)
class MinHeap {
  constructor() {
    this.a = [];
  }
  get size() {
    return this.a.length;
  }
  push(f, g, node) {
    const a = this.a;
    a.push([f, g, node]);
    let i = a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (a[p][0] <= a[i][0]) break;
      const tmp = a[p];
      a[p] = a[i];
      a[i] = tmp;
      i = p;
    }
  }
  pop() {
    const a = this.a;
    const top = a[0];
    const last = a.pop();
    if (a.length > 0) {
      a[0] = last;
      let i = 0;
      const n = a.length;
      while (true) {
        let l = (i << 1) + 1;
        let r = l + 1;
        let s = i;
        if (l < n && a[l][0] < a[s][0]) s = l;
        if (r < n && a[r][0] < a[s][0]) s = r;
        if (s === i) break;
        const tmp = a[i];
        a[i] = a[s];
        a[s] = tmp;
        i = s;
      }
    }
    return top;
  }
}

function opGroup(line) {
  if (line.c === 'jr' || line.c === 'shinkansen') return 'JR';
  return line.o;
}

export class RailEngine {
  constructor() {
    this.catalog = [];      // [{ id, n, o, c, s: [[name, lng, lat], ...] }]
    this.catalogMap = new Map();
    this.tracks = {};       // { lineId: [ [[lng, lat], ...], ... ] }
    this.searchIndex = [];
    this.stationIndex = []; // Deduplicated station search index across all 596 lines
    this.graphCache = new Map();
    this.nationalGraph = null;
    this.crossLineCache = new Map();
  }

  async load() {
    const [catRes, trkRes] = await Promise.all([
      fetch('./data/rail-catalog.json'),
      fetch('./data/rail-tracks.json')
    ]);
    if (!catRes.ok || !trkRes.ok) throw new Error('铁路数据载入失败');
    this.catalog = await catRes.json();
    this.tracks = await trkRes.json();
    this.catalogMap.clear();

    const stationMap = new Map();
    this.searchIndex = this.catalog.map((line) => {
      this.catalogMap.set(line.id, line);
      const stNames = line.s.map((st) => st[0]).join(' ');
      for (const st of line.s) {
        const [name, lng, lat] = st;
        let entry = stationMap.get(name);
        if (!entry) {
          entry = {
            name,
            norm: normalizeQuery(name),
            lng,
            lat,
            cats: new Set(),
            lines: []
          };
          stationMap.set(name, entry);
        }
        entry.cats.add(line.c);
        if (entry.lines.length < 4) entry.lines.push(line.n);
      }
      return {
        line,
        normName: normalizeQuery(line.n),
        normOp: normalizeQuery(line.o),
        normStations: normalizeQuery(stNames)
      };
    });

    // Sort major multi-line stations first so hub searches like "東京" / "大阪" / "名古屋" rank at the top
    this.stationIndex = Array.from(stationMap.values()).sort((a, b) => b.lines.length - a.lines.length);
  }

  getLine(lineId) {
    return this.catalogMap.get(lineId) || null;
  }

  /**
   * Search railway lines by English/Romaji, Chinese, or Japanese line name, operator, or station name.
   */
  searchLines(query, limit = 25) {
    const terms = expandSearchTerms(query);
    if (!terms.length) return this.catalog.slice(0, limit);

    const exact = [];
    const opMatch = [];
    const stMatch = [];
    for (const item of this.searchIndex) {
      if (terms.some((q) => item.normName.includes(q))) {
        exact.push(item.line);
      } else if (terms.some((q) => item.normOp.includes(q))) {
        opMatch.push(item.line);
      } else if (terms.some((q) => item.normStations.includes(q))) {
        stMatch.push(item.line);
      }
    }
    return [...exact, ...opMatch, ...stMatch].slice(0, limit);
  }

  /**
   * Search all ~9,000 Japanese railway stations (English/Romaji, Chinese, or Japanese) for cross-line routing.
   */
  searchStations(query, limit = 24) {
    const terms = expandSearchTerms(query);
    if (!terms.length) return this.stationIndex.slice(0, limit);
    const exact = [];
    const starts = [];
    const contains = [];
    for (const st of this.stationIndex) {
      if (terms.some((q) => st.norm === q)) exact.push(st);
      else if (terms.some((q) => st.norm.startsWith(q))) starts.push(st);
      else if (terms.some((q) => st.norm.includes(q))) contains.push(st);
    }
    return [...exact, ...starts, ...contains].slice(0, limit);
  }

  /**
   * Build a FeatureCollection of ALL 596 Japanese railways for the subtle reference baselayer.
   */
  buildAllTracksGeoJSON() {
    const features = [];
    for (const line of this.catalog) {
      const segs = this.tracks[line.id];
      if (!segs || !segs.length) continue;
      features.push({
        type: 'Feature',
        properties: { id: line.id, name: line.n, category: line.c },
        geometry: {
          type: 'MultiLineString',
          coordinates: segs
        }
      });
    }
    return { type: 'FeatureCollection', features };
  }

  // =========================================================================
  // NATIONWIDE MULTI-LINE GRAPH (Lazy-built once in ~35ms)
  // =========================================================================
  _ensureNationalGraph() {
    if (this.nationalGraph) return this.nationalGraph;

    const coords = [];
    const nodeLine = [];
    const nodeCat = [];
    const nodeOp = [];
    const adj = [];
    const lineNodes = new Map();
    const grid = new Map();

    const addGrid = (gx, gy, nid) => {
      const key = `${gx},${gy}`;
      let arr = grid.get(key);
      if (!arr) {
        arr = [];
        grid.set(key, arr);
      }
      arr.push(nid);
    };

    for (const ln of this.catalog) {
      const lid = ln.id;
      const lcat = ln.c;
      const lop = opGroup(ln);
      const segs = this.tracks[lid] || [];
      const lNodes = [];
      lineNodes.set(lid, lNodes);

      for (const seg of segs) {
        if (!seg || seg.length < 2) continue;
        const start = coords.length;
        for (let i = 0; i < seg.length; i++) {
          const pt = seg[i];
          const nid = coords.length;
          coords.push(pt);
          nodeLine.push(lid);
          nodeCat.push(lcat);
          nodeOp.push(lop);
          adj.push([]);
          lNodes.push(nid);
          addGrid(Math.floor(pt[0] * 100), Math.floor(pt[1] * 100), nid);
          if (i > 0) {
            const u = start + i - 1;
            const v = start + i;
            const w = haversineKm(seg[i - 1][0], seg[i - 1][1], pt[0], pt[1]);
            adj[u].push([v, w, 0]); // kind 0 = track edge
            adj[v].push([u, w, 0]);
          }
        }
      }
    }

    // Group station anchor nodes across all lines
    const stGroups = new Map();
    for (const ln of this.catalog) {
      const ns = lineNodes.get(ln.id);
      if (!ns || !ns.length) continue;
      const lop = opGroup(ln);
      for (const [stName, slng, slat] of ln.s) {
        let bestN = ns[0];
        let bestSq = Infinity;
        for (let i = 0; i < ns.length; i++) {
          const n = ns[i];
          const dx = coords[n][0] - slng;
          const dy = coords[n][1] - slat;
          const sq = dx * dx + dy * dy;
          if (sq < bestSq) {
            bestSq = sq;
            bestN = n;
          }
        }
        let arr = stGroups.get(stName);
        if (!arr) {
          arr = [];
          stGroups.set(stName, arr);
        }
        arr.push({ node: bestN, lng: slng, lat: slat, lineId: ln.id, cat: ln.c, op: lop });
      }
    }

    // 1. Link shared stations across lines
    for (const items of stGroups.values()) {
      if (items.length < 2) continue;
      for (let i = 0; i < items.length; i++) {
        const a = items[i];
        for (let j = i + 1; j < items.length; j++) {
          const b = items[j];
          if (a.node === b.node) continue;
          const d = haversineKm(a.lng, a.lat, b.lng, b.lat);
          if (d < 1.0) {
            const kind = a.op === b.op ? 1 : 2; // 1 = same operator transfer, 2 = cross-operator transfer
            adj[a.node].push([b.node, d, kind]);
            adj[b.node].push([a.node, d, kind]);
          }
        }
      }
    }

    // 2. Link physical track junctions & minor segment gaps via spatial grid
    for (const [key, nlist] of grid.entries()) {
      const [gx, gy] = key.split(',').map(Number);
      const cand = [];
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          const cell = grid.get(`${gx + dx},${gy + dy}`);
          if (cell) for (let k = 0; k < cell.length; k++) cand.push(cell[k]);
        }
      }
      for (let i = 0; i < nlist.length; i++) {
        const u = nlist[i];
        const lu = nodeLine[u];
        const ou = nodeOp[u];
        const pu = coords[u];
        for (let j = 0; j < cand.length; j++) {
          const v = cand[j];
          if (v <= u) continue;
          const lv = nodeLine[v];
          if (lu === lv) {
            if (Math.abs(u - v) > 2) {
              const d = haversineKm(pu[0], pu[1], coords[v][0], coords[v][1]);
              if (d < 0.35) {
                adj[u].push([v, d, 0]);
                adj[v].push([u, d, 0]);
              }
            }
          } else {
            const d = haversineKm(pu[0], pu[1], coords[v][0], coords[v][1]);
            if (d < 0.25) {
              const kind = ou === nodeOp[v] ? 1 : 2;
              adj[u].push([v, d, kind]);
              adj[v].push([u, d, kind]);
            }
          }
        }
      }
    }

    this.nationalGraph = { coords, nodeLine, nodeCat, nodeOp, adj, stGroups };
    return this.nationalGraph;
  }

  _routeNationalLeg(fromName, toName, avoidShinkansen = true) {
    const g = this._ensureNationalGraph();
    const { coords, nodeCat, adj, stGroups } = g;

    const rawStarts = stGroups.get(fromName) || [];
    const rawEnds = stGroups.get(toName) || [];
    const starts = avoidShinkansen ? rawStarts.filter((x) => x.cat !== 'shinkansen') : rawStarts;
    const ends = avoidShinkansen ? rawEnds.filter((x) => x.cat !== 'shinkansen') : rawEnds;
    if (!starts.length || !ends.length) return null;

    const endSet = new Set(ends.map((x) => x.node));
    const goalLng = ends[0].lng;
    const goalLat = ends[0].lat;

    const n = coords.length;
    const dist = new Float64Array(n).fill(Infinity);
    const prev = new Int32Array(n).fill(-1);
    const heap = new MinHeap();

    for (const s of starts) {
      // Slight preference to depart from JR/private main lines rather than city subways at big hubs
      const initCost = s.cat === 'metro' ? 12.0 : 0.0;
      if (initCost < dist[s.node]) {
        dist[s.node] = initCost;
        heap.push(initCost + haversineKm(coords[s.node][0], coords[s.node][1], goalLng, goalLat), initCost, s.node);
      }
    }

    let reached = -1;
    while (heap.size > 0) {
      const [, curG, u] = heap.pop();
      if (curG > dist[u]) continue;
      if (endSet.has(u)) {
        reached = u;
        break;
      }
      const edges = adj[u];
      for (let i = 0; i < edges.length; i++) {
        const [v, w, kind] = edges[i];
        const vc = nodeCat[v];
        if (avoidShinkansen && vc === 'shinkansen') continue;

        let step = w;
        if (kind === 0) {
          if (vc === 'metro') step *= 3.5;
        } else if (kind === 1) {
          // Staying on the same line avoids tiny 1-stop detours onto parallel suburban lines
          step += 1.8;
        } else {
          // Strong cross-operator penalty keeps JR Limited Express on JR tracks & Kintetsu on Kintetsu tracks,
          // while still seamlessly allowing real through-services (Odoriko -> Izukyu, Fuji Excursion -> Fujikyu)!
          step += 28.0;
        }

        const ng = curG + step;
        if (ng < dist[v]) {
          dist[v] = ng;
          prev[v] = u;
          heap.push(ng + haversineKm(coords[v][0], coords[v][1], goalLng, goalLat), ng, v);
        }
      }
    }

    if (reached === -1) return null;
    const path = [];
    let cur = reached;
    while (cur !== -1) {
      path.push(cur);
      cur = prev[cur];
    }
    path.reverse();
    return path;
  }

  /**
   * Route a cross-line / Limited Express journey across multiple Japanese railway lines.
   * stops: [fromStation, ...viaStations, toStation]
   */
  resolveCrossLineRoute(stops, avoidShinkansen = true) {
    const cleanStops = (stops || []).map((s) => (s || '').trim()).filter(Boolean);
    if (cleanStops.length < 2) return null;

    const cacheKey = `${cleanStops.join('|')}#${avoidShinkansen ? 'noS' : 'all'}`;
    if (this.crossLineCache.has(cacheKey)) return this.crossLineCache.get(cacheKey);

    const g = this._ensureNationalGraph();
    const fullNodes = [];
    for (let i = 0; i < cleanStops.length - 1; i++) {
      if (cleanStops[i] === cleanStops[i + 1]) continue;
      const leg = this._routeNationalLeg(cleanStops[i], cleanStops[i + 1], avoidShinkansen);
      if (!leg) return null;
      if (fullNodes.length) {
        for (let k = 1; k < leg.length; k++) fullNodes.push(leg[k]);
      } else {
        for (let k = 0; k < leg.length; k++) fullNodes.push(leg[k]);
      }
    }
    if (fullNodes.length < 2) return null;

    const pathCoords = [];
    const traversedLines = [];
    for (let i = 0; i < fullNodes.length; i++) {
      const nid = fullNodes[i];
      const pt = g.coords[nid];
      if (!pathCoords.length || pathCoords[pathCoords.length - 1][0] !== pt[0] || pathCoords[pathCoords.length - 1][1] !== pt[1]) {
        pathCoords.push(pt);
      }
      const ln = this.catalogMap.get(g.nodeLine[nid]);
      if (ln && (!traversedLines.length || traversedLines[traversedLines.length - 1] !== ln.n)) {
        traversedLines.push(ln.n);
      }
    }

    const result = {
      geometry: { type: 'LineString', coordinates: pathCoords },
      km: Number(polylineKm(pathCoords).toFixed(1)),
      traversedLines
    };
    this.crossLineCache.set(cacheKey, result);
    return result;
  }

  // =========================================================================
  // SINGLE-LINE GRAPH (Cached per line)
  // =========================================================================
  _getLineGraph(lineId) {
    if (this.graphCache.has(lineId)) return this.graphCache.get(lineId);
    const segs = this.tracks[lineId] || [];
    const coords = [];
    const adj = [];
    const segRanges = [];

    for (const seg of segs) {
      if (!seg || seg.length < 2) continue;
      const startIdx = coords.length;
      for (let i = 0; i < seg.length; i++) {
        coords.push(seg[i]);
        adj.push([]);
        if (i > 0) {
          const u = startIdx + i - 1;
          const v = startIdx + i;
          const w = haversineKm(seg[i - 1][0], seg[i - 1][1], seg[i][0], seg[i][1]);
          adj[u].push([v, w]);
          adj[v].push([u, w]);
        }
      }
      segRanges.push([startIdx, coords.length - 1]);
    }

    if (segRanges.length > 1) {
      for (let a = 0; a < segRanges.length; a++) {
        const endpointsA = [segRanges[a][0], segRanges[a][1]];
        for (const u of endpointsA) {
          for (let b = a + 1; b < segRanges.length; b++) {
            let bestV = -1;
            let bestD = Infinity;
            for (let v = segRanges[b][0]; v <= segRanges[b][1]; v++) {
              const d = haversineKm(coords[u][0], coords[u][1], coords[v][0], coords[v][1]);
              if (d < bestD) {
                bestD = d;
                bestV = v;
              }
            }
            if (bestV >= 0 && bestD < 3.0) {
              const w = bestD * 1.15;
              adj[u].push([bestV, w]);
              adj[bestV].push([u, w]);
            }
          }
        }
      }

      const comp = new Int32Array(coords.length).fill(-1);
      const getComponents = () => {
        comp.fill(-1);
        const groups = [];
        for (let i = 0; i < coords.length; i++) {
          if (comp[i] !== -1) continue;
          const cid = groups.length;
          const nodes = [];
          const q = [i];
          comp[i] = cid;
          while (q.length) {
            const cur = q.pop();
            nodes.push(cur);
            for (const [nxt] of adj[cur]) {
              if (comp[nxt] === -1) {
                comp[nxt] = cid;
                q.push(nxt);
              }
            }
          }
          groups.push(nodes);
        }
        return groups;
      };

      let groups = getComponents();
      let safety = 0;
      while (groups.length > 1 && safety++ < 20) {
        let bestPair = null;
        let bestD = Infinity;
        const g0 = groups[0];
        for (let gi = 1; gi < groups.length; gi++) {
          for (const u of g0) {
            for (const v of groups[gi]) {
              const d = haversineKm(coords[u][0], coords[u][1], coords[v][0], coords[v][1]);
              if (d < bestD) {
                bestD = d;
                bestPair = [u, v];
              }
            }
          }
        }
        if (!bestPair) break;
        const [u, v] = bestPair;
        adj[u].push([v, bestD * 1.25]);
        adj[v].push([u, bestD * 1.25]);
        groups = getComponents();
      }
    }

    const graph = { coords, adj };
    this.graphCache.set(lineId, graph);
    return graph;
  }

  _nearestVertex(coords, lng, lat) {
    let bestIdx = 0;
    let bestSq = Infinity;
    for (let i = 0; i < coords.length; i++) {
      const dx = coords[i][0] - lng;
      const dy = coords[i][1] - lat;
      const sq = dx * dx + dy * dy;
      if (sq < bestSq) {
        bestSq = sq;
        bestIdx = i;
      }
    }
    return bestIdx;
  }

  /**
   * Compute the real GeoJSON geometry and km distance for ANY railway record:
   *  - Custom/manual polyline (`customCoords`)
   *  - Cross-line / Limited Express multi-line route (`mode === 'crossline'` or `stops?.length >= 2`)
   *  - Full official single line (`fullLine: true`)
   *  - Single-line station-to-station slice (`lineId`, `fromStation`, `toStation`)
   */
  resolveRailwayGeometry(record) {
    if (record.customCoords && record.customCoords.length >= 2) {
      return {
        geometry: { type: 'LineString', coordinates: record.customCoords },
        km: Number(polylineKm(record.customCoords).toFixed(1))
      };
    }

    if (record.mode === 'crossline' || (!record.lineId && Array.isArray(record.stops) && record.stops.length >= 2)) {
      const stops = Array.isArray(record.stops) && record.stops.length >= 2
        ? record.stops
        : [record.fromStation, ...(record.viaStations || []), record.toStation].filter(Boolean);
      return this.resolveCrossLineRoute(stops, record.avoidShinkansen !== false);
    }

    const line = this.getLine(record.lineId);
    const segs = this.tracks[record.lineId];
    if (!line || !segs || !segs.length) return null;

    if (record.fullLine || !record.fromStation || !record.toStation || record.fromStation === record.toStation) {
      let totalKm = 0;
      for (const s of segs) totalKm += polylineKm(s);
      return {
        geometry: { type: 'MultiLineString', coordinates: segs },
        km: Number(totalKm.toFixed(1))
      };
    }

    const stA = line.s.find((s) => s[0] === record.fromStation);
    const stB = line.s.find((s) => s[0] === record.toStation);
    if (!stA || !stB) {
      let totalKm = 0;
      for (const s of segs) totalKm += polylineKm(s);
      return {
        geometry: { type: 'MultiLineString', coordinates: segs },
        km: Number(totalKm.toFixed(1))
      };
    }

    const { coords, adj } = this._getLineGraph(record.lineId);
    if (coords.length < 2) return null;

    const startIdx = this._nearestVertex(coords, stA[1], stA[2]);
    const endIdx = this._nearestVertex(coords, stB[1], stB[2]);

    if (startIdx === endIdx) {
      const pair = [[stA[1], stA[2]], [stB[1], stB[2]]];
      return {
        geometry: { type: 'LineString', coordinates: pair },
        km: Number(polylineKm(pair).toFixed(1))
      };
    }

    const n = coords.length;
    const dist = new Float64Array(n).fill(Infinity);
    const prev = new Int32Array(n).fill(-1);
    const visited = new Uint8Array(n);
    dist[startIdx] = 0;

    for (let iter = 0; iter < n; iter++) {
      let u = -1;
      let best = Infinity;
      for (let i = 0; i < n; i++) {
        if (!visited[i] && dist[i] < best) {
          best = dist[i];
          u = i;
        }
      }
      if (u === -1 || u === endIdx) break;
      visited[u] = 1;
      for (const [v, w] of adj[u]) {
        const nd = dist[u] + w;
        if (nd < dist[v]) {
          dist[v] = nd;
          prev[v] = u;
        }
      }
    }

    if (prev[endIdx] === -1) {
      const pair = [[stA[1], stA[2]], [stB[1], stB[2]]];
      return {
        geometry: { type: 'LineString', coordinates: pair },
        km: Number(polylineKm(pair).toFixed(1))
      };
    }

    const path = [];
    let cur = endIdx;
    while (cur !== -1) {
      path.push(coords[cur]);
      cur = prev[cur];
    }
    path.reverse();

    if (haversineKm(path[0][0], path[0][1], stA[1], stA[2]) > 0.15) {
      path.unshift([stA[1], stA[2]]);
    }
    const last = path[path.length - 1];
    if (haversineKm(last[0], last[1], stB[1], stB[2]) > 0.15) {
      path.push([stB[1], stB[2]]);
    }

    return {
      geometry: { type: 'LineString', coordinates: path },
      km: Number(polylineKm(path).toFixed(1))
    };
  }
}
