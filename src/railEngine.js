/**
 * High-Granularity Japanese Railway Geometry & Station-to-Station Router
 * Traces exact MLIT N02 track curves between any two stations on any of Japan's 596 lines.
 */

import { haversineKm, polylineKm, normalizeQuery } from './utils.js';

export class RailEngine {
  constructor() {
    this.catalog = [];      // [{ id, n, o, c, s: [[name, lng, lat], ...] }]
    this.catalogMap = new Map();
    this.tracks = {};       // { lineId: [ [[lng, lat], ...], ... ] }
    this.searchIndex = [];
    this.graphCache = new Map();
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
    this.searchIndex = this.catalog.map((line) => {
      this.catalogMap.set(line.id, line);
      const stNames = line.s.map((st) => st[0]).join(' ');
      return {
        line,
        normName: normalizeQuery(line.n),
        normOp: normalizeQuery(line.o),
        normStations: normalizeQuery(stNames)
      };
    });
  }

  getLine(lineId) {
    return this.catalogMap.get(lineId) || null;
  }

  /**
   * Search railway lines by Chinese/Japanese line name, operator, or station name.
   */
  searchLines(query, limit = 25) {
    const q = normalizeQuery(query);
    if (!q) return this.catalog.slice(0, limit);

    const exact = [];
    const opMatch = [];
    const stMatch = [];
    for (const item of this.searchIndex) {
      if (item.normName.includes(q)) {
        exact.push(item.line);
      } else if (item.normOp.includes(q)) {
        opMatch.push(item.line);
      } else if (item.normStations.includes(q)) {
        stMatch.push(item.line);
      }
    }
    return [...exact, ...opMatch, ...stMatch].slice(0, limit);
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

  /**
   * Build a connected graph of all vertices for a line's track polylines (cached).
   */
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

    // Connect nearby vertices across different polylines (handling minor gaps at junctions/stations)
    if (segRanges.length > 1) {
      // Connect each segment's endpoints to nearest vertices on other segments within 3km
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

      // Ensure full connectivity across components using MST-like bridging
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
   * Compute the real GeoJSON geometry and km distance for a railway record.
   * Supports:
   *  - Custom/manual polyline (`customCoords`)
   *  - Full official line (`fullLine: true`)
   *  - Station-to-station exact track slice (`fromStation`, `toStation`)
   */
  resolveRailwayGeometry(record) {
    if (record.customCoords && record.customCoords.length >= 2) {
      return {
        geometry: { type: 'LineString', coordinates: record.customCoords },
        km: Number(polylineKm(record.customCoords).toFixed(1))
      };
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

    // Dijkstra shortest path along the real track vertices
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
      // Fallback straight connection if disconnected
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

    // Anchor cleanly to station points if slightly offset (> 150m)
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
