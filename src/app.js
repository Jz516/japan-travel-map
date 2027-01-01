/**
 * 日本行记 · TabiLog — Main Application Controller
 */

import { store } from './store.js?v=10';
import { RailEngine } from './railEngine.js?v=10';
import { JapanMapEngine } from './mapEngine.js?v=10';
import { DrawerController } from './drawer.js?v=10';
import { searchTrainServices } from './trainNames.js?v=10';
import { expandSearchTerms, searchJapanPlacesOnline } from './placeNames.js?v=10';
import {
  getSyncConfig,
  saveSyncConfig,
  clearSyncToken,
  isSyncConfigured,
  pullFromGitHub,
  pushToGitHub
} from './githubSync.js?v=10';
import { normalizeQuery, escapeHtml, toast } from './utils.js?v=10';

const LEVEL_LABEL = {
  stayed: '住宿过夜',
  visited: '游玩停留',
  passed: '乘车经过',
  none: '未到访'
};

const LEVEL_SCORE = { stayed: 3, visited: 2, passed: 1, none: 0 };

class TabiLogApp {
  constructor() {
    this.railEngine = new RailEngine();
    this.mapEngine = null;
    this.drawer = null;
    this.airports = [];

    this.tripFilter = 'all';
    this.dirCategory = 'all';
    this.dirQuery = '';
    this.paintMode = false;
    this.paintLevel = 'stayed';
    this.syncBusy = false;
  }

  async boot() {
    const statusEl = document.getElementById('loading-status');
    try {
      statusEl.textContent = '正在载入日本 596 条铁路与 129 座机场数据...';
      const [apRes] = await Promise.all([
        fetch('./data/airports.json'),
        this.railEngine.load()
      ]);
      this.airports = await apRes.json();

      statusEl.textContent = '正在初始化 1,906 市区町村矢量地图...';
      this.mapEngine = new JapanMapEngine('map', this.railEngine, {
        onHoverMunicipality: (props) => this._handleHoverMuni(props),
        onSelectMunicipality: (code) => this.drawer.openMunicipalityInspector(code),
        onPaintMunicipality: (code, props, level) => this._handlePaintMuni(code, props, level),
        onSelectRailway: (id) => this.drawer.openRailwayInspector(id),
        onSelectFlight: (id) => this.drawer.openFlightInspector(id),
        onSelectPoi: (id) => this.drawer.openPoiInspector(id)
      });
      await this.mapEngine.init();

      this.drawer = new DrawerController(
        this.mapEngine,
        this.railEngine,
        this.airports,
        () => this.refreshAll()
      );

      this._bindUI();
      store.subscribe(() => this.refreshAll());
      this.refreshAll();

      // Auto-pull latest from GitHub private repo if already configured
      if (isSyncConfigured() && store.dirtyCount === 0) {
        this._silentAutoPull();
      }
    } catch (err) {
      console.error(err);
      statusEl.textContent = `加载出错：${err.message}`;
      return;
    }

    const overlay = document.getElementById('loading-overlay');
    overlay.classList.add('fade-out');
    setTimeout(() => overlay.remove(), 400);
  }

  async _silentAutoPull() {
    this._setSyncUI('syncing', '同步中...');
    try {
      const res = await pullFromGitHub();
      if (res.status === 'ok' && res.data) {
        store.replaceAll(res.data, false);
        toast('已从 GitHub 私有仓库拉取最新足迹', 'success', 2200);
      }
    } catch (err) {
      console.warn('Auto pull skipped:', err.message);
    } finally {
      this._updateSyncIndicator();
    }
  }

  // =========================================================================
  // UI BINDINGS
  // =========================================================================
  _bindUI() {
    // Sidebar collapse toggle
    const sidebar = document.getElementById('sidebar');
    document.getElementById('btn-toggle-sidebar').addEventListener('click', () => {
      sidebar.classList.toggle('collapsed');
    });

    // Sidebar tabs
    document.querySelectorAll('.sidebar-tabs .tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tab = btn.dataset.tab;
        document.querySelectorAll('.sidebar-tabs .tab-btn').forEach((b) => b.classList.toggle('active', b === btn));
        document.querySelectorAll('.tab-panel').forEach((p) => p.classList.toggle('active', p.id === `tab-${tab}`));
      });
    });

    // Add button
    document.getElementById('btn-open-add').addEventListener('click', () => {
      if (this.paintMode) this._togglePaintMode(false);
      this.drawer.openAddDrawer('railway');
    });

    // Paint mode toggle & brush buttons
    document.getElementById('btn-paint-mode').addEventListener('click', () => {
      this._togglePaintMode(!this.paintMode);
    });
    document.getElementById('btn-exit-paint').addEventListener('click', () => {
      this._togglePaintMode(false);
    });
    document.querySelectorAll('#paint-brushes .brush-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.paintLevel = btn.dataset.level;
        document.querySelectorAll('#paint-brushes .brush-btn').forEach((b) => b.classList.toggle('active', b === btn));
        this.mapEngine.setPaintMode(this.paintMode, this.paintLevel);
      });
    });

    // Cancel map pick banner
    document.getElementById('btn-cancel-pick').addEventListener('click', () => {
      this.mapEngine.cancelPickMode();
      document.getElementById('pick-banner').classList.add('hidden');
    });

    // Demo banner buttons
    document.getElementById('btn-clear-demo').addEventListener('click', () => {
      if (!confirm('将清空示例数据，准备开始记录你自己的日本旅行。确定吗？')) return;
      store.clearDemo();
      this.tripFilter = 'all';
      toast('示例已清空，现在可以开始记录你的专属日本行记！', 'success');
    });
    document.getElementById('btn-load-demo').addEventListener('click', () => {
      store.loadDemo();
      this.tripFilter = 'all';
      toast('已载入示例行程', 'info');
    });

    // Trip filter dropdown
    document.getElementById('trip-filter').addEventListener('change', (e) => {
      this.tripFilter = e.target.value;
      this.refreshAll();
    });

    // Basemap switcher
    document.querySelectorAll('#basemap-switcher .seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('#basemap-switcher .seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
        this.mapEngine.setBasemap(btn.dataset.basemap);
      });
    });

    // Layer checkboxes
    document.querySelectorAll('.layer-list input[data-layer]').forEach((chk) => {
      chk.addEventListener('change', () => {
        this.mapEngine.setLayerVisibility(chk.dataset.layer, chk.checked);
      });
    });

    // Map zoom / fit / reset controls
    document.getElementById('btn-zoom-in').addEventListener('click', () => this.mapEngine.map?.zoomIn());
    document.getElementById('btn-zoom-out').addEventListener('click', () => this.mapEngine.map?.zoomOut());
    document.getElementById('btn-fit-data').addEventListener('click', () => {
      this.mapEngine.fitAllFootprints(store.data, this.tripFilter);
    });
    document.getElementById('btn-reset-jp').addEventListener('click', () => this.mapEngine.resetJapan());

    // Directory search & filter chips
    document.getElementById('dir-search').addEventListener('input', (e) => {
      this.dirQuery = e.target.value.trim();
      this._renderDirectory();
    });
    document.querySelectorAll('#dir-chips .fchip').forEach((chip) => {
      chip.addEventListener('click', () => {
        this.dirCategory = chip.dataset.cat;
        document.querySelectorAll('#dir-chips .fchip').forEach((c) => c.classList.toggle('active', c === chip));
        this._renderDirectory();
      });
    });

    // Trips Tab creation
    let selectedTripColor = '#2563EB';
    const tripForm = document.getElementById('trip-form');
    document.getElementById('btn-new-trip').addEventListener('click', () => {
      tripForm.classList.toggle('hidden');
      document.getElementById('trip-name-input').focus();
    });
    document.getElementById('btn-cancel-trip').addEventListener('click', () => tripForm.classList.add('hidden'));
    document.querySelectorAll('#trip-color-swatches .cswatch').forEach((sw) => {
      sw.addEventListener('click', () => {
        selectedTripColor = sw.dataset.color;
        document.querySelectorAll('#trip-color-swatches .cswatch').forEach((s) => s.classList.toggle('active', s === sw));
      });
    });
    tripForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const name = document.getElementById('trip-name-input').value.trim();
      if (!name) return;
      store.addTrip({
        name,
        startDate: document.getElementById('trip-start-input').value,
        endDate: document.getElementById('trip-end-input').value,
        color: selectedTripColor
      });
      tripForm.reset();
      tripForm.classList.add('hidden');
      toast(`已创建行程「${name}」`, 'success');
    });

    // Global Search Bar
    this._bindGlobalSearch();

    // GitHub Sync Modal
    this._bindSyncModal();
  }

  _togglePaintMode(enabled) {
    this.paintMode = enabled;
    document.getElementById('btn-paint-mode').classList.toggle('active', enabled);
    document.getElementById('paint-bar').classList.toggle('hidden', !enabled);
    this.mapEngine.setPaintMode(enabled, this.paintLevel);
    if (enabled) {
      this.drawer.close();
      toast('已进入市町村涂色模式：直接点击地图上的任意市/区/町/村即可点亮', 'info', 3000);
    }
  }

  _handleHoverMuni(props) {
    const box = document.getElementById('hover-readout');
    if (!props) {
      box.classList.add('hidden');
      return;
    }
    const saved = store.data.municipalities[props._code];
    const lvText = saved ? LEVEL_LABEL[saved.level] : '未到访';
    document.getElementById('hover-name').textContent = `${props._pref} · ${props._shortName}`;
    document.getElementById('hover-meta').textContent = `${props._kindLabel} · ${lvText}`;
    box.classList.remove('hidden');
  }

  _handlePaintMuni(code, props, level) {
    store.setMunicipality(code, {
      pref: props._pref,
      name: props._shortName,
      kind: props._kind,
      level,
      tripId: this.tripFilter !== 'all' ? this.tripFilter : (store.data.municipalities[code]?.tripId || '')
    });
  }

  // =========================================================================
  // GLOBAL UNIVERSAL SEARCH (Saved items + 1,906 Municipalities + 596 Rail Lines + 129 Airports)
  // =========================================================================
  _bindGlobalSearch() {
    const input = document.getElementById('global-search');
    const clearBtn = document.getElementById('global-search-clear');
    const dropdown = document.getElementById('global-search-results');

    const close = () => dropdown.classList.add('hidden');

    input.addEventListener('input', () => {
      const raw = input.value.trim();
      clearBtn.classList.toggle('hidden', !raw);
      if (!raw) return close();
      const q = normalizeQuery(raw);
      const terms = expandSearchTerms(raw);
      const results = [];

      // 1. Saved POIs
      for (const p of store.data.pois) {
        const pn = normalizeQuery(p.name);
        const pa = normalizeQuery(p.address);
        if (terms.some((t) => pn.includes(t) || pa.includes(t))) {
          results.push({
            kind: 'poi',
            title: p.name,
            sub: p.address || p.subType,
            badge: p.type === 'hotel' ? '酒店' : p.type === 'restaurant' ? '餐馆' : '打卡',
            action: () => {
              this.mapEngine.flyTo(p.lng, p.lat, 13.5);
              this.drawer.openPoiInspector(p.id);
            }
          });
        }
      }

      // 2. 1,906 Municipalities (supports English/Romaji, Chinese, and Japanese!)
      let muniCount = 0;
      for (const info of this.mapEngine.muniIndex.values()) {
        const fullNorm = normalizeQuery(info.fullName);
        const shortNorm = normalizeQuery(info.shortName);
        if (terms.some((t) => fullNorm.includes(t) || shortNorm.includes(t))) {
          results.push({
            kind: 'muni',
            title: `${info.pref} · ${info.shortName}`,
            sub: `${info.kindLabel} · ${store.data.municipalities[info.code] ? LEVEL_LABEL[store.data.municipalities[info.code].level] : '点击标记'}`,
            badge: info.kind === 'rural' ? '乡村' : '城市',
            action: () => {
              if (info.bbox) this.mapEngine.fitBounds(info.bbox);
              else this.mapEngine.flyTo(info.center[0], info.center[1], 11);
              this.drawer.openMunicipalityInspector(info.code);
            }
          });
          if (++muniCount >= 7) break;
        }
      }

      // 2.5 English/Chinese/Japanese Train Services (Shinkansen, Limited Express & Local/Rapid -> auto Japanese name + route)
      const trainHits = searchTrainServices(raw, { onlyCrossLine: true, limit: 5 });
      for (const h of trainHits) {
        const hasStops = h.train.stops && h.train.stops.length >= 2;
        results.push({
          kind: 'train',
          title: `${h.jpRouteTitle}${h.num ? ` ${h.num}号` : ''}`,
          sub: `${h.primaryEn} · ${h.train.zh}${hasStops ? ` · ${h.train.stops[0]} → ${h.train.stops[h.train.stops.length - 1]}` : ''}`,
          badge: h.train.kind === 'shinkansen' ? '添加新干线' : h.train.kind === 'jr' ? '添加在来线' : '添加特急',
          action: () => this.drawer.openAddDrawer('railway', null, {
            mode: 'crossline',
            lineName: h.jpRouteTitle,
            trainName: h.jpTrainName,
            stops: hasStops ? h.train.stops.slice() : ['', ''],
            operator: h.train.operator,
            category: h.train.kind || 'limited_express',
            avoidShinkansen: h.train.avoidShinkansen !== false
          })
        });
      }

      // 3. 596 Japanese Railway Lines
      const lines = this.railEngine.searchLines(raw, 5);
      for (const ln of lines) {
        results.push({
          kind: 'rail',
          title: ln.n,
          sub: `${ln.o} · ${ln.s.length} 站`,
          badge: '添加铁路',
          action: () => this.drawer.openAddDrawer('railway', null, { lineId: ln.id })
        });
      }

      // 4. Airports
      let apCount = 0;
      for (const a of this.airports) {
        if (
          a.code.toLowerCase().includes(q) ||
          normalizeQuery(a.zh).includes(q) ||
          normalizeQuery(a.ja).includes(q) ||
          normalizeQuery(a.city).includes(q)
        ) {
          results.push({
            kind: 'airport',
            title: `${a.code} · ${a.zh}`,
            sub: `${a.city} · ${a.en}`,
            badge: '机场',
            action: () => this.mapEngine.flyTo(a.lng, a.lat, 11)
          });
          if (++apCount >= 4) break;
        }
      }

      // 5. Online English -> Japanese Hotel / Restaurant / Landmark Lookup action
      results.push({
        kind: 'online',
        title: `在线查找「${raw}」的日文名与精确位置`,
        sub: '支持英文酒店名、餐馆或景点（如 Gora Kadan / Park Hyatt Kyoto / Kiyomizu-dera）',
        badge: '英→日查找',
        action: async () => {
          toast(`正在查找「${raw}」的日文原名与位置...`, 'info', 2000);
          try {
            const hits = await searchJapanPlacesOnline(raw, 4);
            if (!hits.length) {
              toast(`未找到「${raw}」，可在添加面板尝试加上城市名或粘贴 Google Maps 坐标`, 'error', 3600);
              return;
            }
            const top = hits[0];
            this.mapEngine.flyTo(top.lng, top.lat, 14);
            this.drawer.openAddDrawer('hotel', null, {
              name: top.jpName,
              lng: top.lng,
              lat: top.lat,
              address: top.jpAddress
            });
            toast(`已定位并转为日文名：${top.jpName}`, 'success', 2800);
          } catch (err) {
            toast('在线地名查询失败，请稍后重试', 'error');
          }
        }
      });

      dropdown.innerHTML = results
        .slice(0, 15)
        .map((r, i) => `
          <div class="search-result-item" data-idx="${i}">
            <div class="sr-left">
              <span class="sr-title">${escapeHtml(r.title)}</span>
              <span class="sr-sub">${escapeHtml(r.sub)}</span>
            </div>
            <span class="sr-badge">${escapeHtml(r.badge)}</span>
          </div>`)
        .join('');
      dropdown.querySelectorAll('.search-result-item').forEach((el) => {
        el.addEventListener('click', () => {
          results[parseInt(el.dataset.idx, 10)].action();
          close();
        });
      });
      dropdown.classList.remove('hidden');
    });

    clearBtn.addEventListener('click', () => {
      input.value = '';
      clearBtn.classList.add('hidden');
      close();
    });

    document.addEventListener('click', (e) => {
      if (!e.target.closest('.topbar-search')) close();
    });
  }

  // =========================================================================
  // RENDER STATS, DIRECTORY, TRIPS & MAP
  // =========================================================================
  refreshAll() {
    const data = store.data;
    this.mapEngine.renderData(data, this.tripFilter);
    this._renderTripFilter();
    this._renderStats();
    this._renderDirectory();
    this._renderTripsTab();
    this._updateSyncIndicator();

    const isEmpty =
      !Object.keys(data.municipalities).length &&
      !data.railways.length &&
      !data.flights.length &&
      !data.pois.length;
    document.getElementById('demo-banner').classList.toggle('hidden', !data.isDemo);
    document.getElementById('btn-load-demo').classList.toggle('hidden', !isEmpty);
  }

  _renderTripFilter() {
    const sel = document.getElementById('trip-filter');
    const prev = this.tripFilter;
    const opts = [
      `<option value="all">全部行程</option>`,
      ...(store.data.trips || []).map(
        (t) => `<option value="${escapeHtml(t.id)}">${escapeHtml(t.name)}</option>`
      )
    ];
    sel.innerHTML = opts.join('');
    sel.value = prev && (prev === 'all' || store.data.trips.some((t) => t.id === prev)) ? prev : 'all';
    this.tripFilter = sel.value;
  }

  _renderStats() {
    const data = store.data;
    const matchTrip = (item) => this.tripFilter === 'all' || item.tripId === this.tripFilter;

    // Municipalities & Prefectures + Keikenchi
    const prefBest = new Map();
    let cityCount = 0;
    let ruralCount = 0;
    for (const m of Object.values(data.municipalities || {})) {
      if (!matchTrip(m)) continue;
      const sc = LEVEL_SCORE[m.level] || 0;
      if (sc <= 0) continue;
      if (m.kind === 'rural') ruralCount += 1;
      else cityCount += 1;
      const cur = prefBest.get(m.pref) || 0;
      if (sc > cur) prefBest.set(m.pref, sc);
    }

    const prefCount = prefBest.size;
    let keikenchi = 0;
    for (const sc of prefBest.values()) keikenchi += sc;

    const totalMuni = this.mapEngine.muniIndex.size || 1906;
    const visitedMuni = cityCount + ruralCount;

    document.getElementById('stat-pref-count').textContent = String(prefCount);
    document.getElementById('stat-pref-bar').style.width = `${((prefCount / 47) * 100).toFixed(1)}%`;
    document.getElementById('stat-pref-pct').textContent = `${((prefCount / 47) * 100).toFixed(1)}%`;
    document.getElementById('stat-keikenchi').textContent = String(keikenchi);

    document.getElementById('stat-muni-count').textContent = String(visitedMuni);
    document.getElementById('stat-muni-total').textContent = String(totalMuni);
    document.getElementById('stat-city-count').textContent = String(cityCount);
    document.getElementById('stat-rural-count').textContent = String(ruralCount);

    // Railways (round-trip counts double mileage & 2 rides)
    const rails = (data.railways || []).filter(matchTrip);
    const railKm = rails.reduce((s, r) => s + (Number(r.km) || 0) * (r.roundTrip ? 2 : 1), 0);
    const railRides = rails.reduce((s, r) => s + (r.roundTrip ? 2 : 1), 0);
    document.getElementById('stat-rail-km').textContent = Math.round(railKm).toLocaleString();
    document.getElementById('stat-rail-count').textContent = String(railRides);

    // Flights
    const flights = (data.flights || []).filter(matchTrip);
    const flightKm = flights.reduce((s, f) => s + (Number(f.km) || 0) * (f.roundTrip ? 2 : 1), 0);
    const flightLegs = flights.reduce((s, f) => s + (f.roundTrip ? 2 : 1), 0);
    document.getElementById('stat-flight-km').textContent = Math.round(flightKm).toLocaleString();
    document.getElementById('stat-flight-count').textContent = String(flightLegs);

    // POIs
    const pois = (data.pois || []).filter(matchTrip);
    document.getElementById('stat-hotel-count').textContent = String(pois.filter((p) => p.type === 'hotel').length);
    document.getElementById('stat-rest-count').textContent = String(pois.filter((p) => p.type === 'restaurant').length);
    document.getElementById('stat-place-count').textContent = String(pois.filter((p) => p.type === 'place').length);
  }

  _renderDirectory() {
    const host = document.getElementById('dir-list');
    const data = store.data;
    const matchTrip = (item) => this.tripFilter === 'all' || item.tripId === this.tripFilter;
    const q = normalizeQuery(this.dirQuery);
    const cat = this.dirCategory;

    const rows = [];

    if (cat === 'all' || cat === 'railway') {
      for (const r of data.railways.filter(matchTrip)) {
        const arrow = r.roundTrip ? ' ⇄ ' : ' → ';
        const sub = r.stops?.length >= 2
          ? r.stops.join(arrow)
          : r.fullLine
            ? (r.roundTrip ? '全线往返' : '全线')
            : r.customCoords?.length
              ? (r.roundTrip ? '自定义往返' : '自定义')
              : `${r.fromStation}${arrow}${r.toStation}`;
        const dispKm = r.roundTrip ? Number(((r.km || 0) * 2).toFixed(1)) : (r.km || 0);
        const isLE = r.category === 'limited_express';
        const isJR = r.category === 'jr';
        rows.push({
          title: r.lineName,
          sub: `${sub} · ${r.roundTrip ? '往返 ' : ''}${dispKm} km`,
          badge: isLE ? '特急' : isJR ? '在来线' : '铁路',
          badgeBg: isLE ? 'rgba(180,83,9,0.11)' : isJR ? 'rgba(5,150,105,0.11)' : 'rgba(29,78,216,0.10)',
          badgeColor: isLE ? '#B45309' : isJR ? '#059669' : '#1D4ED8',
          date: r.date || '',
          searchText: `${r.lineName} ${r.fromStation || ''} ${r.toStation || ''} ${(r.traversedLines || []).join(' ')} ${r.notes || ''}`,
          onClick: () => {
            const g = this.railEngine.resolveRailwayGeometry(r);
            if (g) {
              const bbox = this.mapEngine._computeFeatureBbox(g.geometry);
              if (bbox) this.mapEngine.fitBounds(bbox);
            }
            this.drawer.openRailwayInspector(r.id);
          }
        });
      }
    }

    if (cat === 'all' || cat === 'flight') {
      for (const f of data.flights.filter(matchTrip)) {
        rows.push({
          title: `${f.fromCode} ${f.roundTrip ? '⇄' : '→'} ${f.toCode}`,
          sub: `${f.airline || ''} ${f.flightNo || ''} · ${(f.roundTrip ? f.km * 2 : f.km).toLocaleString()} km`.trim(),
          badge: '航线',
          badgeBg: 'rgba(200,40,90,0.10)',
          badgeColor: '#C8285A',
          date: f.date || '',
          searchText: `${f.fromCode} ${f.toCode} ${f.fromName} ${f.toName} ${f.airline || ''} ${f.flightNo || ''}`,
          onClick: () => {
            this.mapEngine.fitBounds([
              Math.min(f.fromCoord[0], f.toCoord[0]) - 2,
              Math.min(f.fromCoord[1], f.toCoord[1]) - 2,
              Math.max(f.fromCoord[0], f.toCoord[0]) + 2,
              Math.max(f.fromCoord[1], f.toCoord[1]) + 2
            ]);
            this.drawer.openFlightInspector(f.id);
          }
        });
      }
    }

    if (cat === 'all' || cat === 'hotel' || cat === 'restaurant' || cat === 'place') {
      for (const p of data.pois.filter(matchTrip)) {
        if (cat !== 'all' && p.type !== cat) continue;
        const meta = p.type === 'hotel'
          ? { b: '酒店', bg: 'rgba(67,56,202,0.10)', c: '#4338CA' }
          : p.type === 'restaurant'
            ? { b: '餐馆', bg: 'rgba(223,90,32,0.11)', c: '#DF5A20' }
            : { b: '城乡', bg: 'rgba(15,118,110,0.11)', c: '#0F766E' };
        rows.push({
          title: p.name,
          sub: [p.subType, p.rating ? `${'★'.repeat(p.rating)}` : ''].filter(Boolean).join(' · '),
          badge: meta.b,
          badgeBg: meta.bg,
          badgeColor: meta.c,
          date: p.date || '',
          searchText: `${p.name} ${p.address || ''} ${p.subType || ''} ${p.notes || ''}`,
          onClick: () => {
            this.mapEngine.flyTo(p.lng, p.lat, 13.5);
            this.drawer.openPoiInspector(p.id);
          }
        });
      }
    }

    if (cat === 'all' || cat === 'municipality') {
      for (const m of Object.values(data.municipalities || {})) {
        if (!matchTrip(m)) continue;
        const info = this.mapEngine.muniIndex.get(m.code);
        rows.push({
          title: `${m.pref} · ${m.name}`,
          sub: `${m.kind === 'rural' ? '乡村(町·村)' : '城市(市·区)'} · ${LEVEL_LABEL[m.level] || ''}`,
          badge: m.kind === 'rural' ? '乡村' : '城市',
          badgeBg: m.kind === 'rural' ? 'rgba(37,128,110,0.11)' : 'rgba(43,89,195,0.09)',
          badgeColor: m.kind === 'rural' ? '#1E6E5E' : '#244AA5',
          date: m.date || '',
          searchText: `${m.pref} ${m.name} ${m.notes || ''}`,
          onClick: () => {
            if (info?.bbox) this.mapEngine.fitBounds(info.bbox);
            this.drawer.openMunicipalityInspector(m.code);
          }
        });
      }
    }

    const filtered = q ? rows.filter((r) => normalizeQuery(r.searchText).includes(q)) : rows;
    if (!filtered.length) {
      host.innerHTML = `<div class="empty-state">暂无匹配的足迹记录<br/>点击右上角「+ 添加足迹」或「市町村涂色」开始标记</div>`;
      return;
    }

    host.innerHTML = filtered
      .map((r, idx) => `
        <div class="dir-card" data-idx="${idx}">
          <div class="dir-card-top">
            <div class="dir-card-title"><span>${escapeHtml(r.title)}</span></div>
            <span class="tag-badge" style="background:${r.badgeBg};color:${r.badgeColor}">${escapeHtml(r.badge)}</span>
          </div>
          <div class="dir-card-meta">
            <span>${escapeHtml(r.sub)}</span>
            <span class="mono">${escapeHtml(r.date)}</span>
          </div>
        </div>`)
      .join('');

    host.querySelectorAll('.dir-card').forEach((el) => {
      el.addEventListener('click', () => filtered[parseInt(el.dataset.idx, 10)].onClick());
    });
  }

  _renderTripsTab() {
    const host = document.getElementById('trips-list');
    const trips = store.data.trips || [];
    if (!trips.length) {
      host.innerHTML = `<div class="empty-state">还没有创建行程<br/>创建行程后可按每次旅行筛选与回放足迹</div>`;
      return;
    }

    host.innerHTML = trips
      .map((t) => {
        const count =
          store.data.railways.filter((x) => x.tripId === t.id).length +
          store.data.flights.filter((x) => x.tripId === t.id).length +
          store.data.pois.filter((x) => x.tripId === t.id).length +
          Object.values(store.data.municipalities).filter((x) => x.tripId === t.id).length;
        const active = this.tripFilter === t.id;
        return `
          <div class="dir-card" data-tid="${escapeHtml(t.id)}" style="${active ? 'border-color:var(--ink-primary);box-shadow:var(--shadow-sm)' : ''}">
            <div class="dir-card-top">
              <div class="dir-card-title">
                <span class="dot" style="background:${escapeHtml(t.color || '#2563EB')}"></span>
                <span>${escapeHtml(t.name)}</span>
              </div>
              <button type="button" class="icon-btn btn-del-trip" data-del="${escapeHtml(t.id)}" style="width:24px;height:24px;font-size:15px" title="删除行程">&times;</button>
            </div>
            <div class="dir-card-meta">
              <span class="mono">${escapeHtml([t.startDate, t.endDate].filter(Boolean).join(' ~ ') || '未设日期')}</span>
              <span>${count} 项足迹 ${active ? '· 筛选中' : ''}</span>
            </div>
          </div>`;
      })
      .join('');

    host.querySelectorAll('.dir-card').forEach((card) => {
      card.addEventListener('click', (e) => {
        if (e.target.closest('.btn-del-trip')) return;
        const tid = card.dataset.tid;
        this.tripFilter = this.tripFilter === tid ? 'all' : tid;
        this.refreshAll();
        this.mapEngine.fitAllFootprints(store.data, this.tripFilter);
      });
    });

    host.querySelectorAll('.btn-del-trip').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const tid = btn.dataset.del;
        if (!confirm('删除该行程分组？（已标记的地图足迹会保留，仅解除行程关联）')) return;
        store.deleteTrip(tid);
        if (this.tripFilter === tid) this.tripFilter = 'all';
        toast('已删除行程分组', 'info');
      });
    });
  }

  // =========================================================================
  // GITHUB SYNC MODAL & BACKUP
  // =========================================================================
  _setSyncUI(state, text) {
    const dot = document.getElementById('sync-dot');
    const lbl = document.getElementById('sync-label');
    dot.className = `sync-dot ${state}`;
    lbl.textContent = text;
  }

  _updateSyncIndicator() {
    if (this.syncBusy) return;
    if (!isSyncConfigured()) {
      this._setSyncUI('idle', store.dirtyCount > 0 ? `仅本地 · ${store.dirtyCount}` : '仅本地');
      return;
    }
    if (store.dirtyCount > 0) {
      this._setSyncUI('dirty', `待同步 · ${store.dirtyCount}`);
    } else {
      this._setSyncUI('synced', '已同步');
    }
  }

  _bindSyncModal() {
    const modal = document.getElementById('sync-modal');
    const ownerInp = document.getElementById('gh-owner');
    const repoInp = document.getElementById('gh-repo');
    const branchInp = document.getElementById('gh-branch');
    const pathInp = document.getElementById('gh-path');
    const tokenInp = document.getElementById('gh-token');
    const statusTitle = document.getElementById('sync-modal-status');
    const statusDetail = document.getElementById('sync-modal-detail');

    let lastSyncError = null;

    const populateModal = () => {
      const cfg = getSyncConfig();
      ownerInp.value = cfg.owner || 'Jz516';
      repoInp.value = cfg.repo || 'japan-travel-data';
      branchInp.value = cfg.branch || 'main';
      pathInp.value = cfg.path || 'travel-data.json';
      tokenInp.value = cfg.token || '';

      const box = document.getElementById('sync-status-box');
      if (lastSyncError) {
        box.style.borderColor = 'rgba(220, 38, 38, 0.35)';
        box.style.background = 'rgba(220, 38, 38, 0.06)';
        statusTitle.textContent = '同步未成功';
        statusDetail.textContent = lastSyncError;
      } else if (cfg.token) {
        box.style.borderColor = '';
        box.style.background = '';
        const ts = cfg.lastSyncedAt ? new Date(cfg.lastSyncedAt).toLocaleString() : '尚未完成首次同步';
        statusTitle.textContent = store.dirtyCount > 0
          ? `已连接 ${cfg.owner}/${cfg.repo}（有 ${store.dirtyCount} 处本地改动未推送）`
          : `已连接 ${cfg.owner}/${cfg.repo}（同步正常）`;
        statusDetail.textContent = `上次同步时间：${ts}`;
      } else {
        box.style.borderColor = '';
        box.style.background = '';
        statusTitle.textContent = '尚未配置 GitHub 同步';
        statusDetail.textContent = '所有数据安全保存在浏览器本地。填入 Fine-grained Token 后即可与 Windows / Mac 双向同步。';
      }
    };

    const readFormCfg = () => ({
      owner: ownerInp.value.trim(),
      repo: repoInp.value.trim(),
      branch: branchInp.value.trim() || 'main',
      path: pathInp.value.trim() || 'travel-data.json',
      token: tokenInp.value.trim()
    });

    document.getElementById('btn-open-sync').addEventListener('click', () => {
      populateModal();
      modal.classList.remove('hidden');
    });
    document.getElementById('btn-close-sync').addEventListener('click', () => modal.classList.add('hidden'));
    modal.addEventListener('click', (e) => { if (e.target === modal) modal.classList.add('hidden'); });

    const runPull = async () => {
      const cfg = readFormCfg();
      lastSyncError = null;
      this.syncBusy = true;
      this._setSyncUI('syncing', '拉取中...');
      try {
        const res = await pullFromGitHub(cfg);
        if (res.status === 'empty') {
          toast('连接成功！私有仓库里还没有数据文件，点击「推送本地到云端」即可初始化。', 'info', 4000);
        } else {
          store.replaceAll(res.data, false);
          toast('已成功从 GitHub 私有仓库拉取最新足迹！', 'success');
        }
      } catch (err) {
        lastSyncError = err.message;
        toast(err.message, 'error', 5500);
      } finally {
        this.syncBusy = false;
        populateModal();
        this._updateSyncIndicator();
      }
    };

    const runPush = async (force = false) => {
      saveSyncConfig(readFormCfg());
      lastSyncError = null;
      this.syncBusy = true;
      this._setSyncUI('syncing', '推送中...');
      try {
        const res = await pushToGitHub(store.data, { force });
        store.replaceAll(res.data, false);
        toast('已同步推送至 GitHub 私有仓库！', 'success');
      } catch (err) {
        if (err.code === 'CONFLICT') {
          const ok = confirm('检测到另一台设备已更新过云端数据！\n点击「确定」将强制用当前设备覆盖云端；点击「取消」后请先点「从云端刷新」查看最新版本。');
          if (ok) {
            this.syncBusy = false;
            return runPush(true);
          }
        } else {
          lastSyncError = err.message;
          toast(err.message, 'error', 5500);
        }
      } finally {
        this.syncBusy = false;
        populateModal();
        this._updateSyncIndicator();
      }
    };

    document.getElementById('sync-form').addEventListener('submit', (e) => {
      e.preventDefault();
      runPull();
    });
    document.getElementById('btn-sync-push').addEventListener('click', () => runPush(false));
    document.getElementById('btn-sync-pull').addEventListener('click', () => runPull());

    document.getElementById('btn-clear-token').addEventListener('click', () => {
      clearSyncToken();
      populateModal();
      this._updateSyncIndicator();
      toast('已清除本机保存的 GitHub Token', 'info');
    });

    // Export / Import JSON backup
    document.getElementById('btn-export-json').addEventListener('click', () => {
      const blob = new Blob([JSON.stringify(store.data, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `tabilog-japan-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(a.href);
      toast('已导出 JSON 备份文件', 'success');
    });

    document.getElementById('input-import-json').addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        const parsed = JSON.parse(text);
        if (!parsed || typeof parsed !== 'object') throw new Error('无效 JSON');
        store.replaceAll(parsed, true);
        toast('已成功导入旅行记录！', 'success');
        modal.classList.add('hidden');
      } catch (err) {
        toast(`导入失败：${err.message}`, 'error');
      }
      e.target.value = '';
    });
  }
}

const app = new TabiLogApp();
app.boot();
