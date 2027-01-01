/**
 * Right Sliding Drawer Controller:
 * - 5-tab Add / Edit Experience (Railway, Flight, Hotel, Restaurant, City/Countryside Place)
 * - Rich Detail Inspectors (Municipality, Railway, Flight, Hotel/Restaurant/Place with WebP photo gallery)
 */

import { store, savePhotoLocal } from './store.js?v=10';
import { resolvePhotoUrl } from './githubSync.js?v=10';
import { searchTrainServices } from './trainNames.js?v=10';
import {
  searchJapanPlacesOnline,
  convertEnglishNameToJapanese,
  hasJapaneseChars
} from './placeNames.js?v=10';
import {
  normalizeQuery,
  escapeHtml,
  haversineKm,
  greatCircleArc,
  parseLocationInput,
  compressImageToWebP,
  polylineKm,
  uid,
  toast
} from './utils.js?v=10';

const SUBTYPES = {
  hotel: ['精品酒店', '温泉旅馆', '商务酒店', '民宿·町家', '青旅·胶囊', '其他住宿'],
  restaurant: ['寿司·海鲜', '怀石·割烹', '拉面·面类', '烧肉·烤鸟', '居酒屋', '咖啡·甜品', '地方特色', '西餐·其他'],
  place: ['乡村·古镇', '温泉乡', '自然秘境', '城市街区', '神社·寺庙', '美术馆·建筑', '海岛·海岸']
};

const LEVEL_META = {
  stayed: { label: '住宿过夜', color: '#25806E', bg: 'rgba(37,128,110,0.12)' },
  visited: { label: '游玩停留', color: '#D67432', bg: 'rgba(214,116,50,0.12)' },
  passed: { label: '乘车经过', color: '#6487A5', bg: 'rgba(100,135,165,0.14)' },
  none: { label: '未到访', color: '#64748B', bg: '#F1F5F9' }
};

const RAIL_CAT_LABEL = {
  shinkansen: '新干线',
  limited_express: '特急 / 跨线联运',
  jr: 'JR 在来线',
  metro: '地铁 / 路面电车',
  private: '私铁 / 地方铁道',
  custom: '自定义路线'
};

export class DrawerController {
  constructor(mapEngine, railEngine, airports, onAfterChange) {
    this.mapEngine = mapEngine;
    this.railEngine = railEngine;
    this.airports = airports;
    this.onAfterChange = onAfterChange;

    this.el = document.getElementById('right-drawer');
    this.titleEl = document.getElementById('drawer-title');
    this.bodyEl = document.getElementById('drawer-body');

    document.getElementById('btn-close-drawer').addEventListener('click', () => this.close());
  }

  open(title) {
    this.titleEl.textContent = title;
    this.el.classList.remove('hidden');
    if (window.innerWidth < 1024) {
      document.getElementById('sidebar')?.classList.add('collapsed');
    }
  }

  close() {
    this.el.classList.add('hidden');
    this.mapEngine.setPreviewGeometry(null);
    this.mapEngine.setTempPin(null);
    this.mapEngine.stopManualDraw();
    this.mapEngine.cancelPickMode();
    document.getElementById('pick-banner')?.classList.add('hidden');
  }

  _tripOptionsHtml(selectedId = '') {
    const trips = store.data.trips || [];
    return [
      `<option value="">未归属特定行程</option>`,
      ...trips.map(
        (t) => `<option value="${escapeHtml(t.id)}" ${t.id === selectedId ? 'selected' : ''}>${escapeHtml(t.name)}</option>`
      )
    ].join('');
  }

  _tripName(tripId) {
    if (!tripId) return '未归属行程';
    const t = (store.data.trips || []).find((x) => x.id === tripId);
    return t ? t.name : '未归属行程';
  }

  // =========================================================================
  // 1. ADD / EDIT DRAWER (5 Tabs)
  // =========================================================================
  openAddDrawer(activeTab = 'railway', editing = null, preset = null) {
    this.mapEngine.setPreviewGeometry(null);
    this.mapEngine.setTempPin(null);
    this.mapEngine.stopManualDraw();

    const isEdit = Boolean(editing);
    this.open(isEdit ? '编辑足迹记录' : '添加日本旅行足迹');

    const tabs = [
      { id: 'railway', label: '铁路' },
      { id: 'flight', label: '航线' },
      { id: 'hotel', label: '酒店' },
      { id: 'restaurant', label: '餐馆' },
      { id: 'place', label: '城乡' }
    ];

    this.bodyEl.innerHTML = `
      ${isEdit ? '' : `
        <div class="add-tabs" id="drawer-add-tabs">
          ${tabs.map((t) => `<button type="button" class="add-tab-btn ${t.id === activeTab ? 'active' : ''}" data-tab="${t.id}">${t.label}</button>`).join('')}
        </div>
      `}
      <div id="drawer-form-host"></div>
    `;

    const host = this.bodyEl.querySelector('#drawer-form-host');
    const renderTab = (tab) => {
      this.mapEngine.setPreviewGeometry(null);
      this.mapEngine.setTempPin(null);
      this.mapEngine.stopManualDraw();
      this.mapEngine.cancelPickMode();
      document.getElementById('pick-banner')?.classList.add('hidden');

      if (tab === 'railway') this._renderRailwayForm(host, editing, preset);
      else if (tab === 'flight') this._renderFlightForm(host, editing);
      else this._renderPoiForm(host, tab, editing, preset);
    };

    this.bodyEl.querySelectorAll('.add-tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.bodyEl.querySelectorAll('.add-tab-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        renderTab(btn.dataset.tab);
      });
    });

    renderTab(activeTab);
  }

  // --- Tab 1: Railway Form (Single-Line / Cross-Line Limited Express / Manual) ---
  _renderRailwayForm(host, editing = null, preset = null) {
    let mode = editing?.customCoords?.length
      ? 'manual'
      : editing?.mode === 'crossline' || (!editing?.lineId && editing?.stops?.length >= 2)
        ? 'crossline'
        : preset?.mode === 'crossline'
          ? 'crossline'
          : 'official';

    let selectedLine = editing?.lineId
      ? this.railEngine.getLine(editing.lineId)
      : preset?.lineId
        ? this.railEngine.getLine(preset.lineId)
        : null;
    let manualCoords = editing?.customCoords ? editing.customCoords.map((p) => p.slice()) : [];
    let crossStops = editing?.stops?.length >= 2
      ? editing.stops.slice()
      : preset?.stops?.length >= 2
        ? preset.stops.slice()
        : ['', ''];
    let crossAvoidShinkansen = editing
      ? editing.avoidShinkansen !== false
      : preset?.avoidShinkansen !== undefined
        ? preset.avoidShinkansen
        : true;
    let crossOperator = editing?.operator || preset?.operator || '';
    let crossCategory = editing?.category || preset?.category || 'limited_express';
    let crossTraversedLines = editing?.traversedLines || [];
    let resolvedKm = editing?.km || 0;
    const initCrossName = editing?.mode === 'crossline' ? (editing.lineName || '') : (preset?.lineName || '');
    const initTrainName = editing?.trainName || preset?.trainName || '';

    host.innerHTML = `
      <form id="rail-form" class="form-stack">
        <div class="basemap-switcher" style="grid-template-columns: 1fr 1fr 1fr;">
          <button type="button" class="seg-btn ${mode === 'official' ? 'active' : ''}" data-rmode="official">单条线路</button>
          <button type="button" class="seg-btn ${mode === 'crossline' ? 'active' : ''}" data-rmode="crossline">跨线 / 特急</button>
          <button type="button" class="seg-btn ${mode === 'manual' ? 'active' : ''}" data-rmode="manual">手动描点</button>
        </div>

        <!-- Mode A: Single Official Line -->
        <div id="rail-official-section" class="form-stack ${mode === 'official' ? '' : 'hidden'}">
          <div class="form-group">
            <label>搜索铁路线或车次名（支持中/日/英文，如 山手线 / Tokaido / Lilac 44）</label>
            <input id="rail-line-search" type="text" class="text-input" placeholder="如：东海道新干线、山手线、江之电、Lilac 44、Thunderbird..." value="${escapeHtml(selectedLine?.n || '')}" />
            <div id="rail-line-picker" class="picker-list"></div>
          </div>

          <div id="rail-station-box" class="form-stack ${selectedLine ? '' : 'hidden'}">
            <div class="row-between">
              <label style="display:flex;align-items:center;gap:7px;font-size:12.5px;cursor:pointer;">
                <input id="rail-full-line" type="checkbox" ${editing?.fullLine ? 'checked' : ''} />
                <span>乘坐整条线路（全线点亮）</span>
              </label>
              <button type="button" id="btn-swap-single" class="btn-xs btn-ghost" title="对调起点站与终点站">⇄ 反转方向</button>
            </div>
            <div id="rail-seg-selects" class="grid-2 ${editing?.fullLine ? 'hidden' : ''}">
              <div class="form-group">
                <label>起点站</label>
                <select id="rail-from-station" class="select-input"></select>
              </div>
              <div class="form-group">
                <label>终点站</label>
                <select id="rail-to-station" class="select-input"></select>
              </div>
            </div>
          </div>
        </div>

        <!-- Mode B: Cross-Line Limited Express / Conventional Through-Service -->
        <div id="rail-crossline-section" class="form-stack ${mode === 'crossline' ? '' : 'hidden'}">
          <div class="form-group">
            <label>英文 / 中文 / 日文车名快查（支持 Local / Rapid / 特急 / 新干线）</label>
            <input id="rail-le-search" type="text" class="text-input" autocomplete="off" placeholder="如：Local / Rapid / Lilac 44 / Thunderbird / Hida 5 / Yufuin..." />
            <div id="rail-le-picker" class="picker-list hidden"></div>
          </div>

          <div class="grid-2">
            <div class="form-group">
              <label>路线 / 列车日文名称</label>
              <input id="rail-cross-name" type="text" class="text-input" autocomplete="off" placeholder="如：普通 / 快速 / 特急 ライラック" value="${escapeHtml(initCrossName)}" />
              <div id="rail-cross-name-suggest" class="picker-list hidden" style="margin-top:4px;max-height:150px"></div>
            </div>
            <div class="form-group">
              <label>线路 / 种别配色</label>
              <select id="rail-cross-category" class="select-input">
                <option value="limited_express" ${crossCategory === 'limited_express' ? 'selected' : ''}>特急 (琥珀金)</option>
                <option value="jr" ${crossCategory === 'jr' ? 'selected' : ''}>JR 在来线 · 普通/快速 (翠绿)</option>
                <option value="private" ${crossCategory === 'private' ? 'selected' : ''}>私铁 · 普通/急行 (朱红)</option>
                <option value="metro" ${crossCategory === 'metro' ? 'selected' : ''}>地铁 / 路面电车 (暖橙)</option>
                <option value="shinkansen" ${crossCategory === 'shinkansen' ? 'selected' : ''}>新干线 (靛蓝)</option>
              </select>
            </div>
          </div>

          <div class="locator-box">
            <div class="row-between">
              <label style="font-size:12px;font-weight:600;color:var(--ink-primary)">跨线起止与经由站（支持全国约 9,000 站）</label>
              <div class="btn-group">
                <button type="button" id="btn-reverse-stops" class="btn-xs btn-ghost" title="反转起止方向">⇄ 反转</button>
                <button type="button" id="btn-add-via" class="btn-xs btn-outline">+ 经由站</button>
              </div>
            </div>
            <div id="cross-stops-host" class="form-stack" style="gap:7px"></div>
            <div class="helper-text">自动跨越各地方本线与直通私铁（如 JR + 伊豆急行 / 富士急行）。若两地有海线/山线分支，可添加 1 个经由站精确锁定走向。</div>
          </div>

          <label style="display:flex;align-items:center;gap:7px;font-size:12.5px;cursor:pointer;">
            <input id="rail-avoid-shinkansen" type="checkbox" ${crossAvoidShinkansen ? 'checked' : ''} />
            <span>避开新干线（走特急 / 在来线轨道）</span>
          </label>
        </div>

        <!-- Mode C: Manual Polyline -->
        <div id="rail-manual-section" class="form-stack ${mode === 'manual' ? '' : 'hidden'}">
          <div class="form-group">
            <label>路线名称（如：箱根空中缆车 / 宫岛渡轮 / 高速巴士）</label>
            <input id="rail-manual-name" type="text" class="text-input" placeholder="输入路线名称" value="${escapeHtml(editing?.customCoords?.length ? (editing.lineName || '') : '')}" />
          </div>
          <div class="locator-box">
            <div class="helper-text">在地图上依次点击途径节点绘制线路，已添加 <strong id="manual-pt-count" class="mono">${manualCoords.length}</strong> 个点。</div>
            <div class="locator-actions">
              <button type="button" id="btn-start-manual" class="btn-xs btn-primary">在地图上点选路线</button>
              <button type="button" id="btn-undo-manual" class="btn-xs btn-outline">撤销一点</button>
              <button type="button" id="btn-clear-manual" class="btn-xs btn-ghost">清空</button>
            </div>
          </div>
        </div>

        <div id="rail-preview-card" class="route-preview-card hidden">
          <div class="route-preview-title" id="rail-preview-title"></div>
          <div class="route-preview-meta mono" id="rail-preview-meta"></div>
          <div class="route-preview-sub" id="rail-preview-sub"></div>
        </div>

        <div class="grid-2">
          <div class="form-group" style="position:relative">
            <label>车次 / 种别（输 Local / Rapid / Nozomi 自动转日文）</label>
            <input id="rail-train-name" type="text" class="text-input" autocomplete="off" placeholder="如：Local / Rapid / Nozomi 24 / Lilac 44" value="${escapeHtml(initTrainName)}" />
            <div id="rail-train-suggest" class="picker-list hidden" style="margin-top:4px;max-height:150px"></div>
          </div>
          <div class="form-group">
            <label>乘坐日期</label>
            <input id="rail-date" type="date" class="text-input" value="${escapeHtml(editing?.date || '')}" />
          </div>
        </div>

        <div class="grid-2">
          <div class="form-group">
            <label>所属行程</label>
            <select id="rail-trip" class="select-input">${this._tripOptionsHtml(editing?.tripId || '')}</select>
          </div>
          <div class="form-group" style="justify-content:flex-end;">
            <label style="display:flex;align-items:center;gap:7px;height:36px;cursor:pointer;font-weight:500;color:var(--ink-primary);">
              <input id="rail-roundtrip" type="checkbox" ${editing?.roundTrip ? 'checked' : ''} />
              <span>当日往返（计双倍里程）</span>
            </label>
          </div>
        </div>

        <div class="form-group">
          <label>乘车笔记</label>
          <textarea id="rail-notes" class="textarea-input" placeholder="窗外风景、座位推荐、车站便当记录...">${escapeHtml(editing?.notes || '')}</textarea>
        </div>

        <div class="row-between">
          <button type="button" id="btn-rail-cancel" class="btn-md btn-outline">取消</button>
          <button type="submit" class="btn-md btn-primary">${editing ? '保存修改' : '添加到地图'}</button>
        </div>
      </form>
    `;

    const searchInput = host.querySelector('#rail-line-search');
    const pickerEl = host.querySelector('#rail-line-picker');
    const stationBox = host.querySelector('#rail-station-box');
    const fullCheck = host.querySelector('#rail-full-line');
    const segSelects = host.querySelector('#rail-seg-selects');
    const fromSel = host.querySelector('#rail-from-station');
    const toSel = host.querySelector('#rail-to-station');
    const previewCard = host.querySelector('#rail-preview-card');
    const previewTitle = host.querySelector('#rail-preview-title');
    const previewMeta = host.querySelector('#rail-preview-meta');
    const previewSub = host.querySelector('#rail-preview-sub');
    const crossStopsHost = host.querySelector('#cross-stops-host');
    const avoidShinkansenChk = host.querySelector('#rail-avoid-shinkansen');
    const crossNameInput = host.querySelector('#rail-cross-name');
    const crossNameSuggest = host.querySelector('#rail-cross-name-suggest');
    const crossCatSelect = host.querySelector('#rail-cross-category');
    const leSearchInput = host.querySelector('#rail-le-search');
    const lePicker = host.querySelector('#rail-le-picker');
    const trainNameInput = host.querySelector('#rail-train-name');
    const trainSuggest = host.querySelector('#rail-train-suggest');
    const roundTripChk = host.querySelector('#rail-roundtrip');

    const updatePreview = (fit = false) => {
      previewSub.textContent = '';
      const isRT = Boolean(roundTripChk?.checked);
      const arrow = isRT ? ' ⇄ ' : ' → ';
      const kmLabel = (oneWayKm) =>
        isRT ? `当日往返约 ${(oneWayKm * 2).toFixed(1)} km（单程 ${oneWayKm} km × 2）` : `真实轨道约 ${oneWayKm} km`;

      if (mode === 'manual') {
        host.querySelector('#manual-pt-count').textContent = String(manualCoords.length);
        this.mapEngine.setManualPoints(manualCoords);
        if (manualCoords.length >= 2) {
          resolvedKm = Number(polylineKm(manualCoords).toFixed(1));
          previewCard.classList.remove('hidden');
          previewTitle.textContent = `${host.querySelector('#rail-manual-name').value.trim() || '自定义路线预览'}${isRT ? '（当日往返）' : ''}`;
          previewMeta.textContent = `${manualCoords.length} 个节点 · ${kmLabel(resolvedKm)}`;
        } else {
          previewCard.classList.add('hidden');
        }
        return;
      }

      if (mode === 'crossline') {
        const clean = crossStops.map((s) => s.trim()).filter(Boolean);
        if (clean.length < 2) {
          previewCard.classList.add('hidden');
          this.mapEngine.setPreviewGeometry(null);
          return;
        }
        const res = this.railEngine.resolveCrossLineRoute(clean, avoidShinkansenChk.checked);
        if (!res) {
          previewCard.classList.remove('hidden');
          previewTitle.textContent = '暂未找到连通铁轨路径';
          previewMeta.textContent = '请确认所选车站名来自下方候选列表，或取消勾选「避开新干线」重试';
          this.mapEngine.setPreviewGeometry(null);
          return;
        }
        resolvedKm = res.km;
        crossTraversedLines = res.traversedLines || [];
        this.mapEngine.setPreviewGeometry(res.geometry);
        previewCard.classList.remove('hidden');
        const label = crossNameInput.value.trim() || `${clean[0]}${arrow}${clean[clean.length - 1]}`;
        previewTitle.textContent = `${label} · ${clean.join(arrow)}`;
        previewMeta.textContent = `${kmLabel(res.km)} · 跨越 ${crossTraversedLines.length} 条线路`;
        previewSub.textContent = `途径：${crossTraversedLines.join(' → ')}`;
        if (fit) {
          const bbox = this.mapEngine._computeFeatureBbox(res.geometry);
          if (bbox) this.mapEngine.fitBounds(bbox);
        }
        return;
      }

      if (!selectedLine) {
        previewCard.classList.add('hidden');
        this.mapEngine.setPreviewGeometry(null);
        return;
      }

      const isFull = fullCheck.checked;
      const fromSt = fromSel.value;
      const toSt = toSel.value;
      const res = this.railEngine.resolveRailwayGeometry({
        lineId: selectedLine.id,
        fromStation: fromSt,
        toStation: toSt,
        fullLine: isFull
      });
      if (!res) return;
      resolvedKm = res.km;
      this.mapEngine.setPreviewGeometry(res.geometry);
      previewCard.classList.remove('hidden');
      previewTitle.textContent = `${selectedLine.n} · ${isFull ? (isRT ? '全线往返' : '全线') : `${fromSt}${arrow}${toSt}`}`;
      previewMeta.textContent = `${selectedLine.o} · ${kmLabel(res.km)}`;

      if (fit) {
        const bbox = this.mapEngine._computeFeatureBbox(res.geometry);
        if (bbox) this.mapEngine.fitBounds(bbox);
      }
    };

    roundTripChk?.addEventListener('change', () => updatePreview(false));

    // --- Cross-Line Stops Builder ---
    const renderCrossStops = () => {
      crossStopsHost.innerHTML = '';
      crossStops.forEach((val, idx) => {
        const isFirst = idx === 0;
        const isLast = idx === crossStops.length - 1;
        const roleLabel = isFirst ? '起点站' : isLast ? '终点站' : `经由 ${idx}`;
        const wrap = document.createElement('div');
        wrap.className = 'cross-stop-row';
        wrap.innerHTML = `
          <div class="row-between" style="gap:6px">
            <span class="sr-badge" style="min-width:52px;text-align:center">${roleLabel}</span>
            <input type="text" class="text-input cross-stop-input" style="font-size:12.5px;padding:6px 9px" placeholder="搜车站名（中/日文，如 东京/大阪/由布院）" value="${escapeHtml(val)}" />
            ${(!isFirst && !isLast) ? `<button type="button" class="icon-btn btn-rm-stop" style="width:26px;height:26px;font-size:15px" title="移除经由站">&times;</button>` : ''}
          </div>
          <div class="picker-list hidden cross-stop-list" style="margin-top:4px;max-height:140px"></div>
        `;
        const inp = wrap.querySelector('.cross-stop-input');
        const list = wrap.querySelector('.cross-stop-list');

        const showCandidates = () => {
          const matches = this.railEngine.searchStations(inp.value, 18);
          list.classList.remove('hidden');
          list.innerHTML = matches.length
            ? matches.map((st) => `
                <div class="picker-item" data-st="${escapeHtml(st.name)}">
                  <span><strong>${escapeHtml(st.name)}</strong></span>
                  <span class="sr-badge" style="max-width:170px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escapeHtml(st.lines.slice(0, 2).join(' / '))}</span>
                </div>`).join('')
            : `<div class="empty-state" style="padding:8px">未找到匹配车站</div>`;
          list.querySelectorAll('.picker-item').forEach((item) => {
            item.addEventListener('click', () => {
              crossStops[idx] = item.dataset.st;
              inp.value = item.dataset.st;
              list.classList.add('hidden');
              updatePreview(true);
            });
          });
        };

        inp.addEventListener('focus', showCandidates);
        inp.addEventListener('input', () => {
          crossStops[idx] = inp.value;
          showCandidates();
        });
        inp.addEventListener('blur', () => {
          setTimeout(() => list.classList.add('hidden'), 160);
        });

        wrap.querySelector('.btn-rm-stop')?.addEventListener('click', () => {
          crossStops.splice(idx, 1);
          renderCrossStops();
          updatePreview(true);
        });

        crossStopsHost.appendChild(wrap);
      });
    };

    host.querySelector('#btn-add-via').addEventListener('click', () => {
      if (crossStops.length >= 7) return toast('最多支持添加 5 个经由站', 'info');
      crossStops.splice(crossStops.length - 1, 0, '');
      renderCrossStops();
    });

    host.querySelector('#btn-reverse-stops').addEventListener('click', () => {
      crossStops.reverse();
      renderCrossStops();
      updatePreview(true);
    });

    host.querySelector('#btn-swap-single').addEventListener('click', () => {
      const tmp = fromSel.value;
      fromSel.value = toSel.value;
      toSel.value = tmp;
      updatePreview(true);
    });

    const applyTrainHitToCrossLine = (h) => {
      mode = 'crossline';
      host.querySelectorAll('[data-rmode]').forEach((b) => b.classList.toggle('active', b.dataset.rmode === 'crossline'));
      host.querySelector('#rail-official-section').classList.add('hidden');
      host.querySelector('#rail-crossline-section').classList.remove('hidden');
      host.querySelector('#rail-manual-section').classList.add('hidden');
      this.mapEngine.stopManualDraw();

      crossNameInput.value = h.jpRouteTitle;
      trainNameInput.value = h.jpTrainName;
      if (h.train.stops && h.train.stops.length >= 2) {
        crossStops = h.train.stops.slice();
      }
      crossOperator = h.train.operator;
      crossCategory = h.train.kind || 'limited_express';
      if (crossCatSelect) crossCatSelect.value = crossCategory;
      avoidShinkansenChk.checked = h.train.avoidShinkansen !== false;
      leSearchInput.value = `${h.primaryEn} → ${h.jpTrainName}`;
      lePicker.classList.add('hidden');
      crossNameSuggest.classList.add('hidden');
      renderCrossStops();
      updatePreview(Boolean(h.train.stops && h.train.stops.length >= 2));
    };

    crossCatSelect?.addEventListener('change', () => {
      crossCategory = crossCatSelect.value;
    });

    // --- English / Chinese / Japanese Train Service Finder (Cross-Line Quick Fill) ---
    const renderLePicker = () => {
      const hits = searchTrainServices(leSearchInput.value, { onlyCrossLine: true, limit: 20 });
      lePicker.classList.remove('hidden');
      if (!hits.length) {
        lePicker.innerHTML = `<div class="empty-state" style="padding:8px">未匹配到内置车名，可在下方自由选择起止站</div>`;
        return;
      }
      lePicker.innerHTML = hits
        .map((h, i) => `
          <div class="picker-item" data-hidx="${i}">
            <div style="display:flex;flex-direction:column;min-width:0">
              <span style="font-weight:600">${escapeHtml(h.jpRouteTitle)}${h.num ? ` <span class="mono" style="color:var(--accent-indigo)">${escapeHtml(h.num)}号</span>` : ''}</span>
              <span style="font-size:11px;color:var(--ink-muted)">${escapeHtml(h.primaryEn)} · ${escapeHtml(h.train.zh)}</span>
            </div>
            <span class="sr-badge">${h.train.stops ? `${escapeHtml(h.train.stops[0])}→${escapeHtml(h.train.stops[h.train.stops.length - 1])}` : '自选起止站'}</span>
          </div>`)
        .join('');
      lePicker.querySelectorAll('.picker-item').forEach((el) => {
        el.addEventListener('mousedown', (ev) => {
          ev.preventDefault();
          const h = hits[parseInt(el.dataset.hidx, 10)];
          if (h) applyTrainHitToCrossLine(h);
        });
      });
    };

    leSearchInput.addEventListener('focus', renderLePicker);
    leSearchInput.addEventListener('input', renderLePicker);
    leSearchInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !lePicker.classList.contains('hidden')) {
        const first = lePicker.querySelector('.picker-item');
        if (first) {
          e.preventDefault();
          first.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
        }
      }
    });
    leSearchInput.addEventListener('blur', () => setTimeout(() => lePicker.classList.add('hidden'), 170));

    // Also allow typing English directly into "#rail-cross-name" (e.g. "lilac 44")
    const renderCrossNameSuggest = () => {
      const raw = crossNameInput.value.trim();
      if (!raw) {
        crossNameSuggest.classList.add('hidden');
        return;
      }
      const hits = searchTrainServices(raw, { onlyCrossLine: true, limit: 8 });
      if (!hits.length || (hits.length === 1 && hits[0].jpRouteTitle === raw)) {
        crossNameSuggest.classList.add('hidden');
        return;
      }
      crossNameSuggest.classList.remove('hidden');
      crossNameSuggest.innerHTML = hits
        .map((h, i) => `
          <div class="picker-item" data-cidx="${i}">
            <span><strong>${escapeHtml(h.jpRouteTitle)}</strong>${h.num ? ` <span class="mono">${escapeHtml(h.num)}号</span>` : ''} <small style="color:var(--ink-muted)">(${escapeHtml(h.primaryEn)})</small></span>
            <span class="sr-badge">${h.train.stops ? `${escapeHtml(h.train.stops[0])}→${escapeHtml(h.train.stops[h.train.stops.length - 1])}` : '自选起止站'}</span>
          </div>`)
        .join('');
      crossNameSuggest.querySelectorAll('.picker-item').forEach((el) => {
        el.addEventListener('mousedown', (ev) => {
          ev.preventDefault();
          const h = hits[parseInt(el.dataset.cidx, 10)];
          if (h) applyTrainHitToCrossLine(h);
        });
      });
    };
    crossNameInput.addEventListener('input', renderCrossNameSuggest);
    crossNameInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !crossNameSuggest.classList.contains('hidden')) {
        const first = crossNameSuggest.querySelector('.picker-item');
        if (first) {
          e.preventDefault();
          first.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
        }
      }
    });
    crossNameInput.addEventListener('blur', () => setTimeout(() => crossNameSuggest.classList.add('hidden'), 170));

    // --- English -> Japanese Converter on "车次名" Input (Works in ALL 3 railway modes!) ---
    const renderTrainSuggest = () => {
      const raw = trainNameInput.value.trim();
      if (!raw) {
        trainSuggest.classList.add('hidden');
        return;
      }
      const hits = searchTrainServices(raw, { onlyCrossLine: false, limit: 8 });
      // Hide dropdown if exact Japanese name is already filled
      if (!hits.length || (hits.length === 1 && hits[0].jpTrainName === raw)) {
        trainSuggest.classList.add('hidden');
        return;
      }
      trainSuggest.classList.remove('hidden');
      trainSuggest.innerHTML = hits
        .map((h, i) => `
          <div class="picker-item" data-tidx="${i}">
            <span><strong>${escapeHtml(h.jpTrainName)}</strong> <small style="color:var(--ink-muted)">(${escapeHtml(h.primaryEn)})</small></span>
            <span class="sr-badge">${escapeHtml(h.train.corridor.slice(0, 10))}</span>
          </div>`)
        .join('');
      trainSuggest.querySelectorAll('.picker-item').forEach((el) => {
        el.addEventListener('mousedown', (ev) => {
          ev.preventDefault();
          const h = hits[parseInt(el.dataset.tidx, 10)];
          if (!h) return;
          trainNameInput.value = h.jpTrainName;
          trainSuggest.classList.add('hidden');
          // If in crossline mode and route name is empty, fill Japanese route title too
          if (mode === 'crossline' && !crossNameInput.value.trim()) {
            crossNameInput.value = h.jpRouteTitle;
          }
        });
      });
    };

    trainNameInput.addEventListener('input', renderTrainSuggest);
    trainNameInput.addEventListener('focus', renderTrainSuggest);
    trainNameInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !trainSuggest.classList.contains('hidden')) {
        const first = trainSuggest.querySelector('.picker-item');
        if (first) {
          e.preventDefault();
          first.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
        }
      }
    });
    trainNameInput.addEventListener('blur', () => setTimeout(() => trainSuggest.classList.add('hidden'), 160));

    avoidShinkansenChk.addEventListener('change', () => updatePreview(true));
    crossNameInput.addEventListener('input', () => {
      if (mode === 'crossline' && !previewCard.classList.contains('hidden')) {
        const clean = crossStops.map((s) => s.trim()).filter(Boolean);
        if (clean.length >= 2) {
          previewTitle.textContent = `${crossNameInput.value.trim() || `${clean[0]} → ${clean[clean.length - 1]}`} · ${clean.join(' → ')}`;
        }
      }
    });

    // --- Single-Line Pickers ---
    const populateStations = (line, initFrom, initTo) => {
      stationBox.classList.remove('hidden');
      const opts = line.s.map((st) => `<option value="${escapeHtml(st[0])}">${escapeHtml(st[0])}</option>`).join('');
      fromSel.innerHTML = opts;
      toSel.innerHTML = opts;
      if (initFrom && line.s.some((s) => s[0] === initFrom)) {
        fromSel.value = initFrom;
      } else if (line.s.length) {
        fromSel.value = line.s[0][0];
      }
      if (initTo && line.s.some((s) => s[0] === initTo)) {
        toSel.value = initTo;
      } else if (line.s.length) {
        toSel.value = line.s[line.s.length - 1][0];
      }
      updatePreview(true);
    };

    const renderLineList = (q) => {
      const matches = this.railEngine.searchLines(q, 26);
      const trainHits = q && q.trim() ? searchTrainServices(q, { onlyCrossLine: true, limit: 6 }) : [];
      if (!matches.length && !trainHits.length) {
        pickerEl.innerHTML = `<div class="empty-state" style="padding:10px">未找到匹配铁路线或车次</div>`;
        return;
      }

      const trainHtml = trainHits
        .map((h, i) => `
          <div class="picker-item" data-train-hit="${i}" style="background:${h.train.kind === 'jr' ? 'rgba(5,150,105,0.06)' : 'rgba(180,83,9,0.06)'}">
            <div style="display:flex;flex-direction:column;min-width:0">
              <span style="font-weight:600">${escapeHtml(h.jpRouteTitle)}${h.num ? ` <span class="mono" style="color:var(--accent-indigo)">${escapeHtml(h.num)}号</span>` : ''}</span>
              <span style="font-size:11px;color:var(--ink-muted)">${escapeHtml(h.primaryEn)} · ${h.train.stops ? `${escapeHtml(h.train.stops[0])} → ${escapeHtml(h.train.stops[h.train.stops.length - 1])}` : escapeHtml(h.train.zh)}</span>
            </div>
            <span class="sr-badge" style="background:${h.train.kind === 'jr' ? 'rgba(5,150,105,0.12);color:#059669' : 'rgba(180,83,9,0.12);color:#B45309'}">${h.train.kind === 'jr' ? '在来线·填入' : '车次·一键填入'}</span>
          </div>`)
        .join('');

      const lineHtml = matches
        .map(
          (ln) => `
          <div class="picker-item ${selectedLine?.id === ln.id ? 'selected' : ''}" data-lid="${ln.id}">
            <span>${escapeHtml(ln.n)}</span>
            <span class="sr-badge">${escapeHtml(ln.o.replace(/旅客鉄道|株式会社/g, '').slice(0, 8))}</span>
          </div>`
        )
        .join('');

      pickerEl.innerHTML = trainHtml + lineHtml;

      pickerEl.querySelectorAll('[data-train-hit]').forEach((el) => {
        el.addEventListener('click', () => {
          const h = trainHits[parseInt(el.dataset.trainHit, 10)];
          if (h) applyTrainHitToCrossLine(h);
        });
      });

      pickerEl.querySelectorAll('[data-lid]').forEach((el) => {
        el.addEventListener('click', () => {
          selectedLine = this.railEngine.getLine(el.dataset.lid);
          searchInput.value = selectedLine.n;
          renderLineList(selectedLine.n);
          populateStations(selectedLine);
        });
      });
    };

    searchInput.addEventListener('input', () => renderLineList(searchInput.value));
    fullCheck.addEventListener('change', () => {
      segSelects.classList.toggle('hidden', fullCheck.checked);
      updatePreview(true);
    });
    fromSel.addEventListener('change', () => updatePreview(true));
    toSel.addEventListener('change', () => updatePreview(true));

    // Mode toggle
    host.querySelectorAll('[data-rmode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        mode = btn.dataset.rmode;
        host.querySelectorAll('[data-rmode]').forEach((b) => b.classList.toggle('active', b.dataset.rmode === mode));
        host.querySelector('#rail-official-section').classList.toggle('hidden', mode !== 'official');
        host.querySelector('#rail-crossline-section').classList.toggle('hidden', mode !== 'crossline');
        host.querySelector('#rail-manual-section').classList.toggle('hidden', mode !== 'manual');
        if (mode !== 'manual') this.mapEngine.stopManualDraw();
        updatePreview(false);
      });
    });

    // Manual draw buttons
    host.querySelector('#btn-start-manual').addEventListener('click', () => {
      toast('请在地图上依次点击添加路线节点', 'info');
      this.mapEngine.startManualDraw((pt) => {
        manualCoords.push(pt);
        updatePreview(false);
      });
    });
    host.querySelector('#btn-undo-manual').addEventListener('click', () => {
      manualCoords.pop();
      updatePreview(false);
    });
    host.querySelector('#btn-clear-manual').addEventListener('click', () => {
      manualCoords = [];
      updatePreview(false);
    });

    host.querySelector('#btn-rail-cancel').addEventListener('click', () => this.close());

    renderLineList(selectedLine?.n || '');
    renderCrossStops();
    if (mode === 'official' && selectedLine) {
      populateStations(selectedLine, editing?.fromStation, editing?.toStation);
    } else if (mode === 'crossline' && crossStops.filter(Boolean).length >= 2) {
      updatePreview(true);
    } else if (mode === 'manual' && manualCoords.length) {
      updatePreview(false);
    }

    host.querySelector('#rail-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const isRoundTrip = Boolean(roundTripChk?.checked);
      if (mode === 'manual') {
        const name = host.querySelector('#rail-manual-name').value.trim();
        if (!name) return toast('请填写路线名称', 'error');
        if (manualCoords.length < 2) return toast('请至少在地图上点选 2 个节点', 'error');
        store.upsertRailway({
          id: editing?.id,
          mode: 'manual',
          lineId: null,
          lineName: name,
          operator: '自定义交通',
          category: 'custom',
          customCoords: manualCoords,
          km: Number(polylineKm(manualCoords).toFixed(1)),
          roundTrip: isRoundTrip,
          trainName: host.querySelector('#rail-train-name').value.trim(),
          date: host.querySelector('#rail-date').value,
          tripId: host.querySelector('#rail-trip').value,
          notes: host.querySelector('#rail-notes').value.trim()
        });
      } else if (mode === 'crossline') {
        const cleanStops = crossStops.map((s) => s.trim()).filter(Boolean);
        if (cleanStops.length < 2) return toast('请先选择起点站和终点站', 'error');
        const avoidS = avoidShinkansenChk.checked;
        const res = this.railEngine.resolveCrossLineRoute(cleanStops, avoidS);
        if (!res) return toast('无法在所选车站间匹配连通轨道，请检查站名是否选自候选列表', 'error');
        const selectedCat = crossCatSelect?.value || crossCategory || 'limited_express';
        const fallbackPrefix = selectedCat === 'jr' ? '在来線' : selectedCat === 'shinkansen' ? '新幹線' : selectedCat === 'private' ? '私鉄' : '特急';
        const displayName = crossNameInput.value.trim() || `${fallbackPrefix} ${cleanStops[0]} ${isRoundTrip ? '⇄' : '→'} ${cleanStops[cleanStops.length - 1]}`;
        store.upsertRailway({
          id: editing?.id,
          mode: 'crossline',
          lineId: null,
          lineName: displayName,
          operator: crossOperator || editing?.operator || `跨线联运 (${res.traversedLines.length} 线)`,
          category: selectedCat,
          stops: cleanStops,
          fromStation: cleanStops[0],
          toStation: cleanStops[cleanStops.length - 1],
          avoidShinkansen: avoidS,
          traversedLines: res.traversedLines,
          km: res.km,
          roundTrip: isRoundTrip,
          trainName: host.querySelector('#rail-train-name').value.trim(),
          date: host.querySelector('#rail-date').value,
          tripId: host.querySelector('#rail-trip').value,
          notes: host.querySelector('#rail-notes').value.trim()
        });
      } else {
        if (!selectedLine) return toast('请先选择一条铁路线', 'error');
        const isFull = fullCheck.checked;
        const fromSt = fromSel.value;
        const toSt = toSel.value;
        if (!isFull && fromSt === toSt) return toast('起点站和终点站不能相同', 'error');
        const res = this.railEngine.resolveRailwayGeometry({
          lineId: selectedLine.id,
          fromStation: fromSt,
          toStation: toSt,
          fullLine: isFull
        });
        store.upsertRailway({
          id: editing?.id,
          mode: 'official',
          lineId: selectedLine.id,
          lineName: selectedLine.n,
          operator: selectedLine.o,
          category: selectedLine.c,
          fromStation: isFull ? selectedLine.s[0]?.[0] || '' : fromSt,
          toStation: isFull ? selectedLine.s[selectedLine.s.length - 1]?.[0] || '' : toSt,
          fullLine: isFull,
          km: res?.km || resolvedKm,
          roundTrip: isRoundTrip,
          trainName: host.querySelector('#rail-train-name').value.trim(),
          date: host.querySelector('#rail-date').value,
          tripId: host.querySelector('#rail-trip').value,
          notes: host.querySelector('#rail-notes').value.trim()
        });
      }
      toast(editing ? '铁路记录已更新' : '已添加铁路线到地图', 'success');
      this.close();
      this.onAfterChange?.();
    });
  }

  // --- Tab 2: Flight Form ---
  _renderFlightForm(host, editing = null) {
    let fromAp = editing ? this.airports.find((a) => a.code === editing.fromCode) || {
      code: editing.fromCode, zh: editing.fromName, lng: editing.fromCoord[0], lat: editing.fromCoord[1], r: 'OTHER'
    } : null;
    let toAp = editing ? this.airports.find((a) => a.code === editing.toCode) || {
      code: editing.toCode, zh: editing.toName, lng: editing.toCoord[0], lat: editing.toCoord[1], r: 'OTHER'
    } : null;

    host.innerHTML = `
      <form id="flight-form" class="form-stack">
        <div class="form-group">
          <label>出发机场（支持代码/中/日/英文，如 HKG / SFO / 羽田）</label>
          <input id="flt-from-search" type="text" class="text-input" placeholder="输入出发机场..." value="${fromAp ? `${fromAp.code} · ${fromAp.zh}` : ''}" />
          <div id="flt-from-list" class="picker-list hidden"></div>
        </div>

        <div class="form-group">
          <label>到达机场</label>
          <input id="flt-to-search" type="text" class="text-input" placeholder="输入到达机场（如 KIX / HND / CTS）..." value="${toAp ? `${toAp.code} · ${toAp.zh}` : ''}" />
          <div id="flt-to-list" class="picker-list hidden"></div>
        </div>

        <div id="flt-preview-card" class="route-preview-card hidden">
          <div class="route-preview-title mono" id="flt-preview-title"></div>
          <div class="route-preview-meta" id="flt-preview-meta"></div>
        </div>

        <div class="grid-2">
          <div class="form-group">
            <label>航空公司</label>
            <input id="flt-airline" type="text" class="text-input" placeholder="如：国泰 / ANA / JAL" value="${escapeHtml(editing?.airline || '')}" />
          </div>
          <div class="form-group">
            <label>航班号</label>
            <input id="flt-no" type="text" class="text-input mono" placeholder="如：CX506" value="${escapeHtml(editing?.flightNo || '')}" />
          </div>
        </div>

        <div class="grid-2">
          <div class="form-group">
            <label>飞行日期</label>
            <input id="flt-date" type="date" class="text-input" value="${escapeHtml(editing?.date || '')}" />
          </div>
          <div class="form-group" style="justify-content:flex-end;">
            <label style="display:flex;align-items:center;gap:7px;height:36px;cursor:pointer;">
              <input id="flt-roundtrip" type="checkbox" ${editing?.roundTrip ? 'checked' : ''} />
              <span>往返航线（计双倍里程）</span>
            </label>
          </div>
        </div>

        <div class="form-group">
          <label>所属行程</label>
          <select id="flt-trip" class="select-input">${this._tripOptionsHtml(editing?.tripId || '')}</select>
        </div>

        <div class="form-group">
          <label>备注</label>
          <textarea id="flt-notes" class="textarea-input" placeholder="机型、舱位、靠窗风景...">${escapeHtml(editing?.notes || '')}</textarea>
        </div>

        <div class="row-between">
          <button type="button" id="btn-flt-cancel" class="btn-md btn-outline">取消</button>
          <button type="submit" class="btn-md btn-primary">${editing ? '保存修改' : '添加航线'}</button>
        </div>
      </form>
    `;

    const searchAirports = (q) => {
      const nq = normalizeQuery(q);
      if (!nq) return this.airports.slice(0, 18);
      return this.airports
        .filter((a) =>
          a.code.toLowerCase().includes(nq) ||
          normalizeQuery(a.zh).includes(nq) ||
          normalizeQuery(a.ja).includes(nq) ||
          normalizeQuery(a.city).includes(nq) ||
          a.en.toLowerCase().includes(nq)
        )
        .slice(0, 20);
    };

    const updateFlightPreview = () => {
      const card = host.querySelector('#flt-preview-card');
      if (!fromAp || !toAp || fromAp.code === toAp.code) {
        card.classList.add('hidden');
        this.mapEngine.setPreviewGeometry(null);
        return;
      }
      const km = Math.round(haversineKm(fromAp.lng, fromAp.lat, toAp.lng, toAp.lat));
      const arc = greatCircleArc([fromAp.lng, fromAp.lat], [toAp.lng, toAp.lat], 64);
      this.mapEngine.setPreviewGeometry({ type: 'LineString', coordinates: arc });
      const isDomestic = fromAp.r === 'JP' && toAp.r === 'JP';
      card.classList.remove('hidden');
      host.querySelector('#flt-preview-title').textContent = `${fromAp.code} → ${toAp.code} · ${km.toLocaleString()} km`;
      host.querySelector('#flt-preview-meta').textContent = `${fromAp.zh} → ${toAp.zh} (${isDomestic ? '日本国内航线' : '国际航线'})`;
    };

    const bindAirportPicker = (inputId, listId, onPick) => {
      const inp = host.querySelector(inputId);
      const list = host.querySelector(listId);
      const show = () => {
        const res = searchAirports(inp.value);
        list.classList.remove('hidden');
        list.innerHTML = res.length
          ? res.map((a) => `
              <div class="picker-item" data-code="${a.code}">
                <span><strong class="mono">${a.code}</strong> · ${escapeHtml(a.zh)}</span>
                <span class="sr-badge">${escapeHtml(a.city)}</span>
              </div>`).join('')
          : `<div class="empty-state" style="padding:8px">未找到匹配机场</div>`;
        list.querySelectorAll('.picker-item').forEach((el) => {
          el.addEventListener('click', () => {
            const picked = this.airports.find((a) => a.code === el.dataset.code);
            if (picked) {
              inp.value = `${picked.code} · ${picked.zh}`;
              list.classList.add('hidden');
              onPick(picked);
              updateFlightPreview();
            }
          });
        });
      };
      inp.addEventListener('focus', show);
      inp.addEventListener('input', show);
    };

    bindAirportPicker('#flt-from-search', '#flt-from-list', (ap) => { fromAp = ap; });
    bindAirportPicker('#flt-to-search', '#flt-to-list', (ap) => { toAp = ap; });
    host.querySelector('#btn-flt-cancel').addEventListener('click', () => this.close());
    updateFlightPreview();

    host.querySelector('#flight-form').addEventListener('submit', (e) => {
      e.preventDefault();
      if (!fromAp || !toAp) return toast('请选择出发和到达机场', 'error');
      if (fromAp.code === toAp.code) return toast('出发与到达机场不能相同', 'error');
      const km = Math.round(haversineKm(fromAp.lng, fromAp.lat, toAp.lng, toAp.lat));
      const isDomestic = fromAp.r === 'JP' && toAp.r === 'JP';

      store.upsertFlight({
        id: editing?.id,
        fromCode: fromAp.code,
        toCode: toAp.code,
        fromName: fromAp.zh,
        toName: toAp.zh,
        fromCoord: [fromAp.lng, fromAp.lat],
        toCoord: [toAp.lng, toAp.lat],
        km,
        isDomestic,
        airline: host.querySelector('#flt-airline').value.trim(),
        flightNo: host.querySelector('#flt-no').value.trim().toUpperCase(),
        date: host.querySelector('#flt-date').value,
        roundTrip: host.querySelector('#flt-roundtrip').checked,
        tripId: host.querySelector('#flt-trip').value,
        notes: host.querySelector('#flt-notes').value.trim()
      });
      toast(editing ? '航线已更新' : `已添加航线 ${fromAp.code} → ${toAp.code}`, 'success');
      this.close();
      this.onAfterChange?.();
    });
  }

  // --- Tabs 3/4/5: Hotel / Restaurant / City-Countryside Place Form ---
  _renderPoiForm(host, poiType, editing = null, preset = null) {
    const labelMap = { hotel: '酒店 / 旅馆', restaurant: '餐馆 / 美食', place: '城镇 / 乡村打卡' };
    const subOpts = SUBTYPES[poiType] || SUBTYPES.place;

    let coords = editing
      ? { lng: editing.lng, lat: editing.lat }
      : preset?.lng != null
        ? { lng: preset.lng, lat: preset.lat }
        : null;
    let rating = editing?.rating ?? 5;
    let photos = Array.isArray(editing?.photos) ? editing.photos.map((p) => ({ ...p })) : [];

    host.innerHTML = `
      <form id="poi-form" class="form-stack">
        <div class="form-group">
          <div class="row-between">
            <label>${labelMap[poiType]}名称（支持输入英文一键转日文并定位）</label>
          </div>
          <div class="row-between" style="gap:6px">
            <input id="poi-name" type="text" class="text-input" placeholder="${poiType === 'hotel' ? '如：Gora Kadan / Park Hyatt Kyoto / 强罗花坛' : poiType === 'restaurant' ? '如：Ichiran Shibuya / 近江町市场 もりもり寿し' : '如：Shirakawa-go / Kiyomizu-dera / 白川乡'}" value="${escapeHtml(editing?.name || preset?.name || '')}" required />
            <button type="button" id="btn-poi-en2jp" class="btn-xs btn-primary" style="height:36px;padding:0 11px" title="根据输入的英文或中文名自动查找官方日文名与精确位置">英→日定位</button>
          </div>
          <div id="poi-name-results" class="picker-list hidden"></div>
        </div>

        <div class="grid-2">
          <div class="form-group">
            <label>细分类别</label>
            <select id="poi-subtype" class="select-input">
              ${subOpts.map((s) => `<option value="${escapeHtml(s)}" ${editing?.subType === s ? 'selected' : ''}>${escapeHtml(s)}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label>推荐评分</label>
            <div class="star-picker" id="poi-stars">
              ${[1, 2, 3, 4, 5].map((n) => `<button type="button" class="star-btn ${n <= rating ? 'active' : ''}" data-val="${n}">★</button>`).join('')}
            </div>
          </div>
        </div>

        <!-- 3-Way Location Picker -->
        <div class="locator-box">
          <div class="row-between">
            <label style="font-size:12px;font-weight:600;color:var(--ink-primary)">位置定位（三种方式任选其一）</label>
            <button type="button" id="btn-pick-on-map" class="btn-xs btn-primary">地图点击选点</button>
          </div>

          <div class="row-between" style="gap:6px">
            <input id="poi-gmaps-parse" type="text" class="text-input" style="font-size:12px" placeholder="粘贴 Google Maps 链接或 35.68,139.76..." />
            <button type="button" id="btn-parse-loc" class="btn-xs btn-outline" style="flex-shrink:0">解析</button>
          </div>

          <div class="row-between" style="gap:6px">
            <input id="poi-osm-query" type="text" class="text-input" style="font-size:12px" placeholder="搜日/英/中文地名或酒店名（自动带出日文名）..." />
            <button type="button" id="btn-osm-search" class="btn-xs btn-outline" style="flex-shrink:0">搜地名</button>
          </div>
          <div id="poi-osm-results" class="picker-list hidden"></div>

          <div id="poi-coord-readout" class="coord-readout ${coords ? '' : 'hidden'}">
            ${coords ? `已定位：${coords.lat.toFixed(5)}, ${coords.lng.toFixed(5)}` : ''}
          </div>
        </div>

        <div class="form-group">
          <label>地址 / 区域说明（选填）</label>
          <input id="poi-address" type="text" class="text-input" placeholder="如：京都府京都市东山区..." value="${escapeHtml(editing?.address || preset?.address || '')}" />
        </div>

        <div class="grid-2">
          <div class="form-group">
            <label>${poiType === 'hotel' ? '入住日期' : '到访日期'}</label>
            <input id="poi-date" type="date" class="text-input" value="${escapeHtml(editing?.date || '')}" />
          </div>
          ${poiType === 'hotel' ? `
            <div class="form-group">
              <label>入住晚数</label>
              <input id="poi-nights" type="number" min="1" max="90" class="text-input mono" value="${editing?.nights || 1}" />
            </div>
          ` : poiType === 'restaurant' ? `
            <div class="form-group">
              <label>人均价位</label>
              <select id="poi-price" class="select-input">
                ${['', '¥ (亲民)', '¥¥ (适中)', '¥¥¥ (精致)', '¥¥¥¥ (高端)'].map((v) => {
                  const raw = v.split(' ')[0];
                  return `<option value="${raw}" ${(editing?.priceTier || '') === raw ? 'selected' : ''}>${v || '不记录'}</option>`;
                }).join('')}
              </select>
            </div>
          ` : `
            <div class="form-group">
              <label>所属行程</label>
              <select id="poi-trip" class="select-input">${this._tripOptionsHtml(editing?.tripId || '')}</select>
            </div>
          `}
        </div>

        ${poiType !== 'place' ? `
          <div class="form-group">
            <label>所属行程</label>
            <select id="poi-trip" class="select-input">${this._tripOptionsHtml(editing?.tripId || '')}</select>
          </div>
        ` : ''}

        <div class="form-group">
          <label>参考链接（Google Maps / 食べログ Tabelog / 官网）</label>
          <input id="poi-url" type="url" class="text-input" placeholder="https://..." value="${escapeHtml(editing?.url || '')}" />
        </div>

        <div class="form-group">
          <label>体验与游记</label>
          <textarea id="poi-notes" class="textarea-input" placeholder="难忘的瞬间、招牌菜、房型景观、周边小路...">${escapeHtml(editing?.notes || '')}</textarea>
        </div>

        <div class="form-group">
          <div class="row-between">
            <label>旅行照片（自动压缩为轻量 WebP）</label>
            <label class="btn-xs btn-outline file-btn">
              + 选择照片
              <input id="poi-photo-input" type="file" accept="image/*" multiple hidden />
            </label>
          </div>
          <div id="poi-photo-grid" class="photo-grid"></div>
        </div>

        <div class="row-between">
          <button type="button" id="btn-poi-cancel" class="btn-md btn-outline">取消</button>
          <button type="submit" class="btn-md btn-primary">${editing ? '保存修改' : '保存到地图'}</button>
        </div>
      </form>
    `;

    const readout = host.querySelector('#poi-coord-readout');
    const setCoords = (lng, lat, fly = false) => {
      coords = { lng: Number(lng.toFixed(5)), lat: Number(lat.toFixed(5)) };
      readout.classList.remove('hidden');
      readout.textContent = `已定位：${coords.lat.toFixed(5)}, ${coords.lng.toFixed(5)}`;
      this.mapEngine.setTempPin(coords.lng, coords.lat);
      if (fly) this.mapEngine.flyTo(coords.lng, coords.lat, 13.5);
    };

    if (coords) this.mapEngine.setTempPin(coords.lng, coords.lat);

    // Star rating
    host.querySelectorAll('.star-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        rating = parseInt(btn.dataset.val, 10);
        host.querySelectorAll('.star-btn').forEach((b) => {
          b.classList.toggle('active', parseInt(b.dataset.val, 10) <= rating);
        });
      });
    });

    // Map click picker
    host.querySelector('#btn-pick-on-map').addEventListener('click', () => {
      const banner = document.getElementById('pick-banner');
      document.getElementById('pick-banner-text').textContent = '请在地图上点击精确位置...';
      banner.classList.remove('hidden');
      this.mapEngine.startPickMode(({ lng, lat }) => {
        banner.classList.add('hidden');
        setCoords(lng, lat, false);
        toast('已拾取地图坐标', 'success');
      });
    });

    // Google Maps URL / coordinate parser
    host.querySelector('#btn-parse-loc').addEventListener('click', () => {
      const raw = host.querySelector('#poi-gmaps-parse').value;
      const parsed = parseLocationInput(raw);
      if (!parsed) {
        return toast('未识别出坐标，请粘贴包含 @纬度,经度 的 Google Maps 链接或直接输入 35.68,139.76', 'error');
      }
      setCoords(parsed.lng, parsed.lat, true);
      if (raw.trim().startsWith('http') && !host.querySelector('#poi-url').value) {
        host.querySelector('#poi-url').value = raw.trim();
      }
      toast('坐标解析成功！', 'success');
    });

    // Multilingual Japan Place / Hotel Lookup (English -> Official Japanese Name + Address + GPS)
    const nameInput = host.querySelector('#poi-name');
    const nameResults = host.querySelector('#poi-name-results');
    const osmInput = host.querySelector('#poi-osm-query');
    const osmList = host.querySelector('#poi-osm-results');

    const runPlaceLookup = async (rawQuery, targetList, replaceName = true) => {
      const q = String(rawQuery || '').trim();
      if (!q) return toast('请先输入英文、中文或日文名称', 'info');
      targetList.classList.remove('hidden');
      targetList.innerHTML = `<div class="empty-state" style="padding:8px">正在查找对应的日本地名与位置...</div>`;

      const offlineJp = !hasJapaneseChars(q) ? convertEnglishNameToJapanese(q) : '';
      const hasOfflineConv = Boolean(offlineJp && offlineJp !== q && hasJapaneseChars(offlineJp));

      try {
        const items = await searchJapanPlacesOnline(q, 6);
        const cards = [];

        items.forEach((it, idx) => {
          const subParts = [it.enName && it.enName !== it.jpName ? it.enName : '', it.jpAddress].filter(Boolean);
          cards.push(`
            <div class="picker-item" data-pidx="${idx}">
              <div style="display:flex;flex-direction:column;min-width:0">
                <span style="font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escapeHtml(it.jpName)}${it.zhName && it.zhName !== it.jpName ? ` <small style="color:var(--ink-muted)">(${escapeHtml(it.zhName)})</small>` : ''}</span>
                <span style="font-size:11px;color:var(--ink-muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escapeHtml(subParts.join(' · '))}</span>
              </div>
              <span class="sr-badge">采用日文+定位</span>
            </div>`);
        });

        if (hasOfflineConv) {
          cards.push(`
            <div class="picker-item" data-offline="1">
              <div style="display:flex;flex-direction:column;min-width:0">
                <span style="font-weight:600">${escapeHtml(offlineJp)}</span>
                <span style="font-size:11px;color:var(--ink-muted)">仅转换品牌/地名为日文（保留当前定位方式）</span>
              </div>
              <span class="sr-badge">仅转日文名</span>
            </div>`);
        }

        if (!cards.length) {
          targetList.innerHTML = `<div class="empty-state" style="padding:8px">未搜到匹配地点，可尝试加上城市名（如 "${escapeHtml(q)} Kyoto"）、粘贴 Google Maps 链接或在地图直接点选。</div>`;
          return;
        }

        targetList.innerHTML = cards.join('');
        targetList.querySelectorAll('.picker-item').forEach((el) => {
          el.addEventListener('click', () => {
            if (el.dataset.offline === '1') {
              nameInput.value = offlineJp;
              targetList.classList.add('hidden');
              toast(`已转为日文名：${offlineJp}`, 'success', 2000);
              return;
            }
            const it = items[parseInt(el.dataset.pidx, 10)];
            if (!it) return;
            setCoords(it.lng, it.lat, true);
            if (replaceName || !nameInput.value.trim() || !hasJapaneseChars(nameInput.value)) {
              nameInput.value = it.jpName;
            }
            if (it.jpAddress) {
              host.querySelector('#poi-address').value = it.jpAddress;
            }
            targetList.classList.add('hidden');
            toast(`已匹配：${it.jpName}`, 'success', 2200);
          });
        });
      } catch (err) {
        if (hasOfflineConv) {
          targetList.innerHTML = `
            <div class="picker-item" data-offline="1">
              <div style="display:flex;flex-direction:column;min-width:0">
                <span style="font-weight:600">${escapeHtml(offlineJp)}</span>
                <span style="font-size:11px;color:var(--ink-muted)">在线搜索暂不可用，可先一键转为日文名</span>
              </div>
              <span class="sr-badge">仅转日文名</span>
            </div>`;
          targetList.querySelector('[data-offline="1"]').addEventListener('click', () => {
            nameInput.value = offlineJp;
            targetList.classList.add('hidden');
          });
        } else {
          targetList.innerHTML = `<div class="empty-state" style="padding:8px">在线搜索暂时失败，请改用 Google Maps 链接解析或地图点选。</div>`;
        }
      }
    };

    host.querySelector('#btn-poi-en2jp').addEventListener('click', () => runPlaceLookup(nameInput.value, nameResults, true));
    host.querySelector('#btn-osm-search').addEventListener('click', () => runPlaceLookup(osmInput.value, osmList, false));
    osmInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        runPlaceLookup(osmInput.value, osmList, false);
      }
    });

    // Photos rendering & WebP compression
    const photoGrid = host.querySelector('#poi-photo-grid');
    const renderPhotos = async () => {
      photoGrid.innerHTML = '';
      for (let i = 0; i < photos.length; i++) {
        const ph = photos[i];
        const src = ph._preview || (await resolvePhotoUrl(ph));
        const box = document.createElement('div');
        box.className = 'photo-thumb';
        box.innerHTML = `
          ${src ? `<img src="${src}" alt="旅行照片" />` : `<div class="empty-state" style="padding:18px 4px;font-size:10px">载入中</div>`}
          <button type="button" class="photo-remove" title="移除">&times;</button>
        `;
        box.querySelector('.photo-remove').addEventListener('click', () => {
          photos.splice(i, 1);
          renderPhotos();
        });
        photoGrid.appendChild(box);
      }
    };
    renderPhotos();

    host.querySelector('#poi-photo-input').addEventListener('change', async (e) => {
      const files = Array.from(e.target.files || []);
      for (const file of files) {
        try {
          const dataUrl = await compressImageToWebP(file);
          const id = uid('ph');
          await savePhotoLocal(id, dataUrl);
          photos.push({ id, _preview: dataUrl });
        } catch (err) {
          toast(`照片处理失败：${err.message}`, 'error');
        }
      }
      renderPhotos();
      e.target.value = '';
    });

    host.querySelector('#btn-poi-cancel').addEventListener('click', () => this.close());

    host.querySelector('#poi-form').addEventListener('submit', (e) => {
      e.preventDefault();
      if (!coords) return toast('请先通过地图点选、粘贴坐标或地名搜索确定位置', 'error');
      const cleanPhotos = photos.map((p) => ({ id: p.id, ...(p.ghPath ? { ghPath: p.ghPath } : {}) }));
      store.upsertPoi({
        id: editing?.id,
        type: poiType,
        subType: host.querySelector('#poi-subtype').value,
        name: host.querySelector('#poi-name').value.trim(),
        lng: coords.lng,
        lat: coords.lat,
        address: host.querySelector('#poi-address').value.trim(),
        rating,
        nights: poiType === 'hotel' ? parseInt(host.querySelector('#poi-nights')?.value || '1', 10) : undefined,
        priceTier: poiType === 'restaurant' ? host.querySelector('#poi-price')?.value || '' : undefined,
        date: host.querySelector('#poi-date').value,
        tripId: host.querySelector('#poi-trip').value,
        url: host.querySelector('#poi-url').value.trim(),
        notes: host.querySelector('#poi-notes').value.trim(),
        photos: cleanPhotos
      });
      toast(editing ? '记录已更新' : '已添加到地图', 'success');
      this.close();
      this.onAfterChange?.();
    });
  }

  // =========================================================================
  // 2. DETAIL INSPECTORS
  // =========================================================================
  openMunicipalityInspector(code) {
    const info = this.mapEngine.muniIndex.get(code);
    if (!info) return;
    const saved = store.data.municipalities[code] || null;
    let currentLevel = saved?.level || 'none';

    this.open('市区町村足迹');
    this.bodyEl.innerHTML = `
      <div class="detail-hero">
        <div class="detail-badges">
          <span class="chip ${info.kind === 'rural' ? 'chip-rural' : 'chip-city'}">${escapeHtml(info.kindLabel)}</span>
          <span class="sr-badge mono">JIS ${escapeHtml(code)}</span>
        </div>
        <h3 class="detail-title">${escapeHtml(info.shortName)}</h3>
        <div class="detail-sub">${escapeHtml(info.fullName)}</div>
      </div>

      <div class="form-stack">
        <div class="form-group">
          <label>到访状态（点击即时生效）</label>
          <div class="level-selector" id="muni-level-selector">
            <button type="button" class="level-opt ${currentLevel === 'stayed' ? 'active' : ''}" data-lv="stayed"><i class="lg-box lg-stayed"></i>住宿过夜</button>
            <button type="button" class="level-opt ${currentLevel === 'visited' ? 'active' : ''}" data-lv="visited"><i class="lg-box lg-visited"></i>游玩停留</button>
            <button type="button" class="level-opt ${currentLevel === 'passed' ? 'active' : ''}" data-lv="passed"><i class="lg-box lg-passed"></i>乘车经过</button>
            <button type="button" class="level-opt ${currentLevel === 'none' ? 'active' : ''}" data-lv="none"><i class="lg-box lg-erase"></i>未到访</button>
          </div>
        </div>

        <div class="grid-2">
          <div class="form-group">
            <label>最近到访日期</label>
            <input id="muni-date" type="date" class="text-input" value="${escapeHtml(saved?.date || '')}" />
          </div>
          <div class="form-group">
            <label>所属行程</label>
            <select id="muni-trip" class="select-input">${this._tripOptionsHtml(saved?.tripId || '')}</select>
          </div>
        </div>

        <div class="form-group">
          <label>城镇 / 乡村印象笔记</label>
          <textarea id="muni-notes" class="textarea-input" placeholder="记录这里的季节色彩、小巷风貌、温泉或人情味...">${escapeHtml(saved?.notes || '')}</textarea>
        </div>

        <button type="button" id="btn-save-muni" class="btn-md btn-primary">保存备注与行程</button>
      </div>

      <hr class="divider" />
      <div class="form-stack">
        <div class="section-title">在此区域快速添加</div>
        <div class="btn-group" style="flex-wrap:wrap">
          <button type="button" class="btn-xs btn-outline" data-quick-poi="hotel">+ 入住酒店</button>
          <button type="button" class="btn-xs btn-outline" data-quick-poi="restaurant">+ 去过餐馆</button>
          <button type="button" class="btn-xs btn-outline" data-quick-poi="place">+ 乡村/景点图钉</button>
        </div>
      </div>
    `;

    const persistMuni = (lv) => {
      currentLevel = lv;
      store.setMunicipality(code, {
        pref: info.pref,
        name: info.shortName,
        kind: info.kind,
        level: lv,
        date: this.bodyEl.querySelector('#muni-date').value,
        tripId: this.bodyEl.querySelector('#muni-trip').value,
        notes: this.bodyEl.querySelector('#muni-notes').value.trim()
      });
      this.onAfterChange?.();
    };

    this.bodyEl.querySelectorAll('.level-opt').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.bodyEl.querySelectorAll('.level-opt').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        persistMuni(btn.dataset.lv);
        toast(`${info.shortName} · ${LEVEL_META[btn.dataset.lv].label}`, 'success', 1600);
      });
    });

    this.bodyEl.querySelector('#btn-save-muni').addEventListener('click', () => {
      if (currentLevel === 'none') currentLevel = 'visited';
      persistMuni(currentLevel);
      toast('市区町村笔记已保存', 'success');
    });

    this.bodyEl.querySelectorAll('[data-quick-poi]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.openAddDrawer(btn.dataset.quickPoi, null, {
          lng: info.center[0],
          lat: info.center[1],
          address: info.fullName
        });
      });
    });
  }

  openRailwayInspector(id) {
    const r = store.data.railways.find((x) => x.id === id);
    if (!r) return;
    this.open('铁路乘车记录');

    const arrow = r.roundTrip ? ' ⇄ ' : ' → ';
    const segText = r.customCoords?.length
      ? `自定义手绘路线${r.roundTrip ? '（当日往返）' : ''}`
      : r.stops?.length >= 2
        ? r.stops.join(arrow)
        : r.fullLine
          ? `${r.roundTrip ? '全线当日往返' : '全线'} (${r.fromStation || ''} ↔ ${r.toStation || ''})`
          : `${r.fromStation}${arrow}${r.toStation}`;

    const totalKm = r.km ? (r.roundTrip ? Number((r.km * 2).toFixed(1)) : r.km) : 0;
    const kmDisplay = totalKm
      ? (r.roundTrip ? `${totalKm} km (单程 ${r.km}×2)` : `${totalKm} km`)
      : '-';

    const traversedHtml = Array.isArray(r.traversedLines) && r.traversedLines.length
      ? `<div class="detail-kv" style="grid-column:1 / -1">
           <div class="detail-k">跨线途径线路</div>
           <div class="detail-v" style="font-size:12px;line-height:1.5">${escapeHtml(r.traversedLines.join(' → '))}</div>
         </div>`
      : '';

    this.bodyEl.innerHTML = `
      <div class="detail-hero">
        <div class="detail-badges">
          <span class="sr-badge">${escapeHtml(RAIL_CAT_LABEL[r.category] || '铁路')}</span>
          <span class="sr-badge">${escapeHtml(r.operator || '')}</span>
          ${r.roundTrip ? `<span class="sr-badge" style="background:var(--accent-matcha-soft);color:var(--accent-matcha)">当日往返</span>` : ''}
        </div>
        <h3 class="detail-title">${escapeHtml(r.lineName)}</h3>
        <div class="detail-sub">${escapeHtml(segText)}</div>
      </div>

      <div class="detail-meta-grid">
        <div class="detail-kv">
          <div class="detail-k">轨道里程</div>
          <div class="detail-v mono">${escapeHtml(kmDisplay)}</div>
        </div>
        <div class="detail-kv">
          <div class="detail-k">乘坐日期</div>
          <div class="detail-v mono">${escapeHtml(r.date || '未记录')}</div>
        </div>
        <div class="detail-kv">
          <div class="detail-k">列车 / 车次</div>
          <div class="detail-v">${escapeHtml(r.trainName || '未记录')}</div>
        </div>
        <div class="detail-kv">
          <div class="detail-k">所属行程</div>
          <div class="detail-v">${escapeHtml(this._tripName(r.tripId))}</div>
        </div>
        ${traversedHtml}
      </div>

      ${r.notes ? `<div class="detail-notes">${escapeHtml(r.notes)}</div>` : ''}

      <div class="row-between" style="margin-top:auto;padding-top:10px">
        <button type="button" id="btn-del-rail" class="btn-md btn-danger-ghost">删除记录</button>
        <button type="button" id="btn-edit-rail" class="btn-md btn-primary">编辑铁路</button>
      </div>
    `;

    this.bodyEl.querySelector('#btn-edit-rail').addEventListener('click', () => {
      this.openAddDrawer('railway', r);
    });
    this.bodyEl.querySelector('#btn-del-rail').addEventListener('click', () => {
      if (!confirm(`确定删除「${r.lineName}」记录吗？`)) return;
      store.deleteRailway(r.id);
      toast('已删除铁路记录', 'info');
      this.close();
      this.onAfterChange?.();
    });
  }

  openFlightInspector(id) {
    const f = store.data.flights.find((x) => x.id === id);
    if (!f) return;
    this.open('航线飞行记录');

    const totalKm = f.roundTrip ? (f.km || 0) * 2 : (f.km || 0);
    this.bodyEl.innerHTML = `
      <div class="detail-hero">
        <div class="detail-badges">
          <span class="sr-badge">${f.isDomestic ? '日本国内航线' : '国际航线'}</span>
          ${f.roundTrip ? `<span class="sr-badge">往返</span>` : ''}
        </div>
        <h3 class="detail-title mono">${escapeHtml(f.fromCode)} ${f.roundTrip ? '⇄' : '→'} ${escapeHtml(f.toCode)}</h3>
        <div class="detail-sub">${escapeHtml(f.fromName)} → ${escapeHtml(f.toName)}</div>
      </div>

      <div class="detail-meta-grid">
        <div class="detail-kv">
          <div class="detail-k">大圆航距</div>
          <div class="detail-v mono">${totalKm.toLocaleString()} km</div>
        </div>
        <div class="detail-kv">
          <div class="detail-k">飞行日期</div>
          <div class="detail-v mono">${escapeHtml(f.date || '未记录')}</div>
        </div>
        <div class="detail-kv">
          <div class="detail-k">航司 / 航班号</div>
          <div class="detail-v">${escapeHtml([f.airline, f.flightNo].filter(Boolean).join(' ') || '未记录')}</div>
        </div>
        <div class="detail-kv">
          <div class="detail-k">所属行程</div>
          <div class="detail-v">${escapeHtml(this._tripName(f.tripId))}</div>
        </div>
      </div>

      ${f.notes ? `<div class="detail-notes">${escapeHtml(f.notes)}</div>` : ''}

      <div class="row-between" style="margin-top:auto;padding-top:10px">
        <button type="button" id="btn-del-flt" class="btn-md btn-danger-ghost">删除航线</button>
        <button type="button" id="btn-edit-flt" class="btn-md btn-primary">编辑航线</button>
      </div>
    `;

    this.bodyEl.querySelector('#btn-edit-flt').addEventListener('click', () => {
      this.openAddDrawer('flight', f);
    });
    this.bodyEl.querySelector('#btn-del-flt').addEventListener('click', () => {
      if (!confirm(`确定删除航线 ${f.fromCode} → ${f.toCode} 吗？`)) return;
      store.deleteFlight(f.id);
      toast('已删除航线', 'info');
      this.close();
      this.onAfterChange?.();
    });
  }

  async openPoiInspector(id) {
    const p = store.data.pois.find((x) => x.id === id);
    if (!p) return;
    const typeName = p.type === 'hotel' ? '入住酒店' : p.type === 'restaurant' ? '去过餐馆' : '城镇与乡村打卡';
    this.open(typeName);

    const stars = '★'.repeat(p.rating || 0) + '☆'.repeat(Math.max(0, 5 - (p.rating || 0)));

    this.bodyEl.innerHTML = `
      <div class="detail-hero">
        <div class="detail-badges">
          <span class="sr-badge">${escapeHtml(p.subType || typeName)}</span>
          ${p.priceTier ? `<span class="sr-badge mono">${escapeHtml(p.priceTier)}</span>` : ''}
          ${p.nights ? `<span class="sr-badge mono">${p.nights} 晚</span>` : ''}
        </div>
        <h3 class="detail-title">${escapeHtml(p.name)}</h3>
        <div class="detail-sub">${escapeHtml(p.address || `${p.lat.toFixed(4)}, ${p.lng.toFixed(4)}`)}</div>
        ${p.rating ? `<div style="color:#EAB308;font-size:15px;letter-spacing:2px">${stars}</div>` : ''}
      </div>

      <div class="detail-meta-grid">
        <div class="detail-kv">
          <div class="detail-k">日期</div>
          <div class="detail-v mono">${escapeHtml(p.date || '未记录')}</div>
        </div>
        <div class="detail-kv">
          <div class="detail-k">所属行程</div>
          <div class="detail-v">${escapeHtml(this._tripName(p.tripId))}</div>
        </div>
      </div>

      ${p.notes ? `<div class="detail-notes">${escapeHtml(p.notes)}</div>` : ''}

      <div id="insp-photos" class="photo-grid"></div>

      ${p.url ? `
        <a href="${escapeHtml(p.url)}" target="_blank" rel="noopener noreferrer" class="btn-md btn-outline" style="text-decoration:none">
          打开参考链接 (Google Maps / Tabelog) ↗
        </a>
      ` : ''}

      <div class="row-between" style="margin-top:auto;padding-top:10px">
        <button type="button" id="btn-del-poi" class="btn-md btn-danger-ghost">删除记录</button>
        <button type="button" id="btn-edit-poi" class="btn-md btn-primary">编辑详情</button>
      </div>
    `;

    // Async load photos from IndexedDB / private GitHub repo
    const photoHost = this.bodyEl.querySelector('#insp-photos');
    if (Array.isArray(p.photos) && p.photos.length) {
      for (const ph of p.photos) {
        const src = await resolvePhotoUrl(ph);
        if (!src) continue;
        const wrap = document.createElement('div');
        wrap.className = 'photo-thumb';
        wrap.style.cursor = 'zoom-in';
        wrap.innerHTML = `<img src="${src}" alt="${escapeHtml(p.name)}" />`;
        wrap.addEventListener('click', () => {
          const w = window.open();
          if (w) w.document.write(`<img src="${src}" style="max-width:100%;height:auto;display:block;margin:0 auto" />`);
        });
        photoHost.appendChild(wrap);
      }
    }

    this.bodyEl.querySelector('#btn-edit-poi').addEventListener('click', () => {
      this.openAddDrawer(p.type, p);
    });
    this.bodyEl.querySelector('#btn-del-poi').addEventListener('click', () => {
      if (!confirm(`确定删除「${p.name}」吗？`)) return;
      store.deletePoi(p.id);
      toast('已删除地点记录', 'info');
      this.close();
      this.onAfterChange?.();
    });
  }
}
