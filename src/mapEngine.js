/**
 * MapLibre GL JS High-Granularity Japan Travel Map Engine
 * - 3 crisp light basemaps (Carto Positron, Carto Voyager, GSI Japan Pale)
 * - 1,906 Japanese municipalities & wards (interactive feature-state coloring + hover)
 * - 47 Prefectures crisp borders
 * - Real Japanese railway network & ridden segments (double-cased tracks)
 * - Antimeridian-safe Great-Circle flight arcs (HK / US <-> Japan + domestic)
 * - Crisp SVG teardrop pins for Hotels, Restaurants, and Town/Countryside POIs
 */

import {
  classifyMuniKind,
  formatMuniName,
  greatCircleArc,
  escapeHtml
} from './utils.js?v=10';

const LEVEL_CODE = { none: 0, passed: 1, visited: 2, stayed: 3 };

const POI_ICONS = {
  hotel: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 4v16"/><path d="M2 8h18a2 2 0 0 1 2 2v10"/><path d="M2 17h20"/><path d="M6 8v9"/></svg>`,
  restaurant: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2"/><path d="M7 2v20"/><path d="M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7"/></svg>`,
  place: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3 4 8l5 5 5-5-4-5z"/><path d="m14 8 6 6-4 5-6-6"/></svg>`
};

export class JapanMapEngine {
  constructor(containerId, railEngine, callbacks) {
    this.containerId = containerId;
    this.railEngine = railEngine;
    this.cb = callbacks;
    this.map = null;

    this.muniGeoJSON = null;
    this.prefGeoJSON = null;
    this.muniIndex = new Map(); // jisCode -> { code, pref, shortName, fullName, kind, kindLabel, center, bbox }
    this.muniFeatureIdMap = new Map(); // jisCode -> numeric feature id

    this.poiMarkers = [];
    this.airportMarkers = [];
    this.tempMarker = null;
    this.manualPointMarkers = [];

    this.hoveredMuniId = null;
    this.paintMode = false;
    this.paintLevel = 'stayed';
    this.pickCallback = null;
    this.manualDrawCallback = null;
    this.currentBasemap = 'positron';
    this.layerVis = {
      municipalities: true,
      prefectures: true,
      railBase: false,
      railways: true,
      flights: true,
      hotels: true,
      restaurants: true,
      places: true
    };
  }

  async init() {
    // Load Japan TopoJSON datasets in parallel
    const [muniRes, prefRes] = await Promise.all([
      fetch('./data/japan-municipalities.topojson'),
      fetch('./data/japan-prefectures.topojson')
    ]);
    const muniTopo = await muniRes.json();
    const prefTopo = await prefRes.json();

    const muniKey = Object.keys(muniTopo.objects)[0];
    const prefKey = Object.keys(prefTopo.objects)[0];
    this.muniGeoJSON = window.topojson.feature(muniTopo, muniTopo.objects[muniKey]);
    this.prefGeoJSON = window.topojson.feature(prefTopo, prefTopo.objects[prefKey]);

    // Index all 1,906 municipalities with numeric IDs & centroids for instant search & flyTo
    this.muniGeoJSON.features.forEach((f, idx) => {
      const fid = idx + 1;
      f.id = fid;
      const info = formatMuniName(f.properties || {});
      const { kind, label } = classifyMuniKind(f.properties?.N03_003, f.properties?.N03_004);
      const bbox = this._computeFeatureBbox(f.geometry);
      const center = bbox ? [(bbox[0] + bbox[2]) / 2, (bbox[1] + bbox[3]) / 2] : [139.7, 35.7];

      f.properties._code = info.code;
      f.properties._pref = info.pref;
      f.properties._shortName = info.shortName;
      f.properties._fullName = info.fullName;
      f.properties._kind = kind;
      f.properties._kindLabel = label;

      this.muniFeatureIdMap.set(info.code, fid);
      if (!this.muniIndex.has(info.code)) {
        this.muniIndex.set(info.code, {
          fid,
          code: info.code,
          pref: info.pref,
          shortName: info.shortName,
          fullName: info.fullName,
          kind,
          kindLabel: label,
          center,
          bbox
        });
      }
    });

    // Initialize MapLibre GL with clean light raster stack (no API key required)
    this.map = new window.maplibregl.Map({
      container: this.containerId,
      center: [137.4, 36.4],
      zoom: 5.3,
      minZoom: 2.0,
      maxZoom: 18,
      attributionControl: true,
      style: {
        version: 8,
        sources: {
          'esri-gray-base': {
            type: 'raster',
            tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}'],
            tileSize: 256,
            maxzoom: 16,
            attribution: '© Esri · © OpenStreetMap · 国土数値情報(N02/N03)'
          },
          'esri-gray-ref': {
            type: 'raster',
            tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}'],
            tileSize: 256,
            maxzoom: 16
          },
          'esri-topo': {
            type: 'raster',
            tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}'],
            tileSize: 256,
            maxzoom: 18,
            attribution: '© Esri · 国土数値情報(N02/N03)'
          },
          'gsi-pale': {
            type: 'raster',
            tiles: ['https://cyberjapandata.gsi.go.jp/xyz/pale/{z}/{x}/{y}.png'],
            tileSize: 256,
            minzoom: 5,
            maxzoom: 18,
            bounds: [122, 20, 154, 46],
            attribution: '© 国土地理院 淡色地図 · 国土数値情報(N02/N03)'
          }
        },
        layers: [
          { id: 'basemap-positron', type: 'raster', source: 'esri-gray-base', layout: { visibility: 'visible' } },
          { id: 'basemap-positron-ref', type: 'raster', source: 'esri-gray-ref', layout: { visibility: 'visible' }, paint: { 'raster-opacity': 0.82 } },
          { id: 'basemap-voyager', type: 'raster', source: 'esri-topo', layout: { visibility: 'none' }, paint: { 'raster-saturation': -0.22, 'raster-brightness-min': 0.06 } },
          { id: 'basemap-gsi', type: 'raster', source: 'gsi-pale', layout: { visibility: 'none' } }
        ]
      }
    });

    await new Promise((resolve) => this.map.on('load', resolve));
    this._setupVectorLayers();
    this._bindInteractions();
  }

  _computeFeatureBbox(geom) {
    if (!geom) return null;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    const visit = (arr) => {
      if (typeof arr[0] === 'number') {
        if (arr[0] < minX) minX = arr[0];
        if (arr[0] > maxX) maxX = arr[0];
        if (arr[1] < minY) minY = arr[1];
        if (arr[1] > maxY) maxY = arr[1];
      } else {
        for (const sub of arr) visit(sub);
      }
    };
    visit(geom.coordinates);
    return minX === Infinity ? null : [minX, minY, maxX, maxY];
  }

  _setupVectorLayers() {
    const m = this.map;

    // 1. Japan 1,906 Municipalities
    m.addSource('municipalities', { type: 'geojson', data: this.muniGeoJSON });
    m.addLayer({
      id: 'muni-fill',
      type: 'fill',
      source: 'municipalities',
      paint: {
        'fill-color': [
          'match',
          ['coalesce', ['feature-state', 'level'], 0],
          3, '#25806E', // stayed (Matcha)
          2, '#D67432', // visited (Apricot)
          1, '#6487A5', // passed (Mist Slate)
          '#2B59C3'     // hover tint when unvisited
        ],
        'fill-opacity': [
          'case',
          ['boolean', ['feature-state', 'hover'], false],
          [
            'match',
            ['coalesce', ['feature-state', 'level'], 0],
            3, 0.54,
            2, 0.48,
            1, 0.36,
            0.12
          ],
          [
            'match',
            ['coalesce', ['feature-state', 'level'], 0],
            3, 0.36,
            2, 0.30,
            1, 0.21,
            0.0
          ]
        ]
      }
    });

    m.addLayer({
      id: 'muni-outline',
      type: 'line',
      source: 'municipalities',
      paint: {
        'line-color': [
          'case',
          ['boolean', ['feature-state', 'hover'], false],
          '#18202C',
          [
            'match',
            ['coalesce', ['feature-state', 'level'], 0],
            3, '#1B6657',
            2, '#B55B20',
            1, '#4C6F8C',
            'rgba(100, 116, 139, 0.22)'
          ]
        ],
        'line-width': [
          'interpolate', ['linear'], ['zoom'],
          5, ['case', ['boolean', ['feature-state', 'hover'], false], 1.4, ['>', ['coalesce', ['feature-state', 'level'], 0], 0], 0.9, 0],
          7.5, ['case', ['boolean', ['feature-state', 'hover'], false], 1.5, ['>', ['coalesce', ['feature-state', 'level'], 0], 0], 1.0, 0.42],
          11, ['case', ['boolean', ['feature-state', 'hover'], false], 1.8, ['>', ['coalesce', ['feature-state', 'level'], 0], 0], 1.25, 0.8]
        ]
      }
    });

    // 2. Japan 47 Prefectures Outline
    m.addSource('prefectures', { type: 'geojson', data: this.prefGeoJSON });
    m.addLayer({
      id: 'pref-outline',
      type: 'line',
      source: 'prefectures',
      paint: {
        'line-color': '#526071',
        'line-opacity': ['interpolate', ['linear'], ['zoom'], 4, 0.38, 8, 0.55, 12, 0.32],
        'line-width': ['interpolate', ['linear'], ['zoom'], 4, 0.7, 7, 1.15, 12, 1.6]
      }
    });

    // 3. Full Japan Rail Reference Network (Optional subtle base)
    m.addSource('rail-base', { type: 'geojson', data: this.railEngine.buildAllTracksGeoJSON() });
    m.addLayer({
      id: 'rail-base-line',
      type: 'line',
      source: 'rail-base',
      layout: { visibility: 'none', 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': [
          'match', ['get', 'category'],
          'shinkansen', '#64748B',
          '#94A3B8'
        ],
        'line-opacity': 0.48,
        'line-width': ['match', ['get', 'category'], 'shinkansen', 1.5, 0.85]
      }
    });

    // 4. User Ridden Railways (Double-cased crisp cartographic lines)
    m.addSource('user-railways', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    m.addLayer({
      id: 'user-railways-casing',
      type: 'line',
      source: 'user-railways',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': '#FFFFFF',
        'line-opacity': 0.92,
        'line-width': [
          'interpolate', ['linear'], ['zoom'],
          4, ['match', ['get', 'category'], 'shinkansen', 5.2, 'limited_express', 4.8, 4.2],
          10, ['match', ['get', 'category'], 'shinkansen', 7.4, 'limited_express', 6.8, 5.8]
        ]
      }
    });
    m.addLayer({
      id: 'user-railways-line',
      type: 'line',
      source: 'user-railways',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': [
          'coalesce',
          ['get', 'customColor'],
          [
            'match', ['get', 'category'],
            'shinkansen', '#1D4ED8',
            'limited_express', '#B45309',
            'jr', '#059669',
            'metro', '#D97706',
            'custom', '#7C3AED',
            '#D9483B'
          ]
        ],
        'line-width': [
          'interpolate', ['linear'], ['zoom'],
          4, ['match', ['get', 'category'], 'shinkansen', 3.0, 'limited_express', 2.8, 2.3],
          10, ['match', ['get', 'category'], 'shinkansen', 4.6, 'limited_express', 4.2, 3.5]
        ]
      }
    });

    // 5. Railway / Flight Live Preview Layer
    m.addSource('preview-route', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    m.addLayer({
      id: 'preview-route-line',
      type: 'line',
      source: 'preview-route',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': '#2B59C3',
        'line-width': 4,
        'line-dasharray': [2, 1.5],
        'line-opacity': 0.9
      }
    });

    // 6. User Flights (Curved Great-Circle Arcs)
    m.addSource('user-flights', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    m.addLayer({
      id: 'user-flights-halo',
      type: 'line',
      source: 'user-flights',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': '#FFFFFF',
        'line-opacity': 0.72,
        'line-width': 4.5
      }
    });
    m.addLayer({
      id: 'user-flights-line',
      type: 'line',
      source: 'user-flights',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': ['case', ['get', 'isDomestic'], '#0284C7', '#C8285A'],
        'line-width': 2.2,
        'line-dasharray': [3, 2],
        'line-opacity': 0.88
      }
    });
  }

  _bindInteractions() {
    const m = this.map;

    // Hover municipality
    m.on('mousemove', 'muni-fill', (e) => {
      if (!e.features || !e.features.length) return;
      const f = e.features[0];
      if (this.hoveredMuniId !== null && this.hoveredMuniId !== f.id) {
        m.setFeatureState({ source: 'municipalities', id: this.hoveredMuniId }, { hover: false });
      }
      this.hoveredMuniId = f.id;
      m.setFeatureState({ source: 'municipalities', id: f.id }, { hover: true });

      if (this.paintMode || this.pickCallback || this.manualDrawCallback) {
        m.getCanvas().style.cursor = 'crosshair';
      } else {
        m.getCanvas().style.cursor = 'pointer';
      }
      this.cb.onHoverMunicipality?.(f.properties);
    });

    m.on('mouseleave', 'muni-fill', () => {
      if (this.hoveredMuniId !== null) {
        m.setFeatureState({ source: 'municipalities', id: this.hoveredMuniId }, { hover: false });
        this.hoveredMuniId = null;
      }
      if (!this.pickCallback && !this.manualDrawCallback) {
        m.getCanvas().style.cursor = '';
      }
      this.cb.onHoverMunicipality?.(null);
    });

    // Cursor cues for clickable railways & flights
    for (const lid of ['user-railways-line', 'user-flights-line']) {
      m.on('mouseenter', lid, () => {
        if (!this.paintMode && !this.pickCallback && !this.manualDrawCallback) {
          m.getCanvas().style.cursor = 'pointer';
        }
      });
      m.on('mouseleave', lid, () => {
        if (!this.paintMode && !this.pickCallback && !this.manualDrawCallback) {
          m.getCanvas().style.cursor = '';
        }
      });
    }

    // Unified map click handler with priority: Pick/Draw > Paint Mode > Railway/Flight > Municipality
    m.on('click', (e) => {
      if (this.pickCallback) {
        const { lng, lat } = e.lngLat;
        const cb = this.pickCallback;
        this.cancelPickMode();
        cb({ lng: Number(lng.toFixed(5)), lat: Number(lat.toFixed(5)) });
        return;
      }

      if (this.manualDrawCallback) {
        const { lng, lat } = e.lngLat;
        this.manualDrawCallback([Number(lng.toFixed(4)), Number(lat.toFixed(4))]);
        return;
      }

      if (this.paintMode) {
        const muniFeats = m.queryRenderedFeatures(e.point, { layers: ['muni-fill'] });
        if (muniFeats.length) {
          const p = muniFeats[0].properties;
          this.cb.onPaintMunicipality?.(p._code, p, this.paintLevel);
        }
        return;
      }

      // Check Railway click first (with comfortable hit tolerance)
      const bbox = [
        [e.point.x - 6, e.point.y - 6],
        [e.point.x + 6, e.point.y + 6]
      ];
      const railHits = m.queryRenderedFeatures(bbox, { layers: ['user-railways-line'] });
      if (railHits.length) {
        this.cb.onSelectRailway?.(railHits[0].properties.id);
        return;
      }

      // Check Flight click
      const fltHits = m.queryRenderedFeatures(bbox, { layers: ['user-flights-line'] });
      if (fltHits.length) {
        this.cb.onSelectFlight?.(fltHits[0].properties.id);
        return;
      }

      // Otherwise inspect municipality
      const muniHits = m.queryRenderedFeatures(e.point, { layers: ['muni-fill'] });
      if (muniHits.length) {
        this.cb.onSelectMunicipality?.(muniHits[0].properties._code);
      }
    });
  }

  // --- Basemap & Layer Controls ---
  setBasemap(name) {
    this.currentBasemap = name;
    const m = this.map;
    if (!m) return;
    // Keep Esri light gray base underneath GSI so international flight corridors (HK/US) stay crisp
    m.setLayoutProperty('basemap-positron', 'visibility', name === 'positron' || name === 'gsi' ? 'visible' : 'none');
    m.setLayoutProperty('basemap-positron-ref', 'visibility', name === 'positron' ? 'visible' : 'none');
    m.setLayoutProperty('basemap-voyager', 'visibility', name === 'voyager' ? 'visible' : 'none');
    m.setLayoutProperty('basemap-gsi', 'visibility', name === 'gsi' ? 'visible' : 'none');
  }

  setLayerVisibility(key, visible) {
    this.layerVis[key] = visible;
    const m = this.map;
    if (!m) return;
    const vis = visible ? 'visible' : 'none';
    if (key === 'municipalities') {
      m.setLayoutProperty('muni-fill', 'visibility', vis);
      m.setLayoutProperty('muni-outline', 'visibility', vis);
    } else if (key === 'prefectures') {
      m.setLayoutProperty('pref-outline', 'visibility', vis);
    } else if (key === 'railBase') {
      m.setLayoutProperty('rail-base-line', 'visibility', vis);
    } else if (key === 'railways') {
      m.setLayoutProperty('user-railways-casing', 'visibility', vis);
      m.setLayoutProperty('user-railways-line', 'visibility', vis);
    } else if (key === 'flights') {
      m.setLayoutProperty('user-flights-halo', 'visibility', vis);
      m.setLayoutProperty('user-flights-line', 'visibility', vis);
      for (const mk of this.airportMarkers) {
        mk.getElement().style.display = visible ? '' : 'none';
      }
    } else if (key === 'hotels' || key === 'restaurants' || key === 'places') {
      const singular = key === 'hotels' ? 'hotel' : key === 'restaurants' ? 'restaurant' : 'place';
      for (const { marker, type } of this.poiMarkers) {
        if (type === singular) marker.getElement().style.display = visible ? '' : 'none';
      }
    }
  }

  // --- Render Full Travelogue State onto Map ---
  renderData(data, tripFilter = 'all') {
    if (!this.map) return;

    const matchTrip = (item) => tripFilter === 'all' || item.tripId === tripFilter;

    // 1. Update Municipality Feature States (all 1,906 polygons)
    for (const [code, fid] of this.muniFeatureIdMap.entries()) {
      const rec = data.municipalities[code];
      const active = rec && matchTrip(rec);
      const lv = active ? (LEVEL_CODE[rec.level] || 0) : 0;
      this.map.setFeatureState({ source: 'municipalities', id: fid }, { level: lv });
    }

    // 2. Update Ridden Railways GeoJSON
    const railFeatures = [];
    for (const r of data.railways || []) {
      if (!matchTrip(r)) continue;
      const resolved = this.railEngine.resolveRailwayGeometry(r);
      if (!resolved) continue;
      railFeatures.push({
        type: 'Feature',
        properties: {
          id: r.id,
          lineName: r.lineName,
          category: r.category || 'private',
          customColor: r.color || null
        },
        geometry: resolved.geometry
      });
    }
    this.map.getSource('user-railways')?.setData({ type: 'FeatureCollection', features: railFeatures });

    // 3. Update Flight Arcs GeoJSON + Visited Airport Badges
    const flightFeatures = [];
    const airportsShown = new Map();
    for (const f of data.flights || []) {
      if (!matchTrip(f)) continue;
      if (!f.fromCoord || !f.toCoord) continue;
      const arc = greatCircleArc(f.fromCoord, f.toCoord, 64);
      const isDomestic = Boolean(f.isDomestic);
      flightFeatures.push({
        type: 'Feature',
        properties: {
          id: f.id,
          label: `${f.fromCode} → ${f.toCode}`,
          isDomestic
        },
        geometry: { type: 'LineString', coordinates: arc }
      });
      airportsShown.set(f.fromCode, { code: f.fromCode, name: f.fromName, coord: f.fromCoord, flightId: f.id });
      airportsShown.set(f.toCode, { code: f.toCode, name: f.toName, coord: f.toCoord, flightId: f.id });
    }
    this.map.getSource('user-flights')?.setData({ type: 'FeatureCollection', features: flightFeatures });

    // Rebuild Airport Badges
    for (const mk of this.airportMarkers) mk.remove();
    this.airportMarkers = [];
    for (const ap of airportsShown.values()) {
      const el = document.createElement('div');
      el.className = 'airport-marker';
      el.textContent = ap.code;
      el.title = `${ap.code} · ${ap.name || ''}`;
      if (!this.layerVis.flights) el.style.display = 'none';
      el.addEventListener('click', (ev) => {
        ev.stopPropagation();
        this.cb.onSelectFlight?.(ap.flightId);
      });
      const mk = new window.maplibregl.Marker({ element: el, anchor: 'center' })
        .setLngLat(ap.coord)
        .addTo(this.map);
      this.airportMarkers.push(mk);
    }

    // 4. Rebuild POI Pins (Hotels / Restaurants / Places)
    for (const { marker } of this.poiMarkers) marker.remove();
    this.poiMarkers = [];

    for (const poi of data.pois || []) {
      if (!matchTrip(poi)) continue;
      if (typeof poi.lng !== 'number' || typeof poi.lat !== 'number') continue;

      const wrap = document.createElement('div');
      wrap.className = 'poi-marker';
      const visKey = poi.type === 'hotel' ? 'hotels' : poi.type === 'restaurant' ? 'restaurants' : 'places';
      if (!this.layerVis[visKey]) wrap.style.display = 'none';

      wrap.innerHTML = `
        <div class="poi-pin ${escapeHtml(poi.type)}">${POI_ICONS[poi.type] || POI_ICONS.place}</div>
        <div class="poi-label">${escapeHtml(poi.name)}</div>
      `;
      wrap.addEventListener('click', (ev) => {
        ev.stopPropagation();
        this.cb.onSelectPoi?.(poi.id);
      });

      const marker = new window.maplibregl.Marker({ element: wrap, anchor: 'bottom' })
        .setLngLat([poi.lng, poi.lat])
        .addTo(this.map);
      this.poiMarkers.push({ marker, type: poi.type, id: poi.id });
    }
  }

  // --- Preview & Interactive Pickers ---
  setPreviewGeometry(geometry) {
    const src = this.map?.getSource('preview-route');
    if (!src) return;
    if (!geometry) {
      src.setData({ type: 'FeatureCollection', features: [] });
      return;
    }
    src.setData({
      type: 'FeatureCollection',
      features: [{ type: 'Feature', properties: {}, geometry }]
    });
  }

  setTempPin(lng, lat) {
    if (this.tempMarker) {
      this.tempMarker.remove();
      this.tempMarker = null;
    }
    if (lng == null || lat == null) return;
    this.tempMarker = new window.maplibregl.Marker({ color: '#2B59C3' })
      .setLngLat([lng, lat])
      .addTo(this.map);
  }

  setManualPoints(coords) {
    for (const mk of this.manualPointMarkers) mk.remove();
    this.manualPointMarkers = [];
    for (const c of coords || []) {
      const el = document.createElement('div');
      el.style.cssText = 'width:10px;height:10px;border-radius:50%;background:#7C3AED;border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,0.3);';
      const mk = new window.maplibregl.Marker({ element: el, anchor: 'center' })
        .setLngLat(c)
        .addTo(this.map);
      this.manualPointMarkers.push(mk);
    }
    if (coords && coords.length >= 2) {
      this.setPreviewGeometry({ type: 'LineString', coordinates: coords });
    } else {
      this.setPreviewGeometry(null);
    }
  }

  setPaintMode(enabled, level = 'stayed') {
    this.paintMode = enabled;
    this.paintLevel = level;
    if (this.map) {
      this.map.getCanvas().style.cursor = enabled ? 'crosshair' : '';
    }
  }

  startPickMode(callback) {
    this.pickCallback = callback;
    if (this.map) this.map.getCanvas().style.cursor = 'crosshair';
  }

  cancelPickMode() {
    this.pickCallback = null;
    if (this.map && !this.paintMode && !this.manualDrawCallback) {
      this.map.getCanvas().style.cursor = '';
    }
  }

  startManualDraw(callback) {
    this.manualDrawCallback = callback;
    if (this.map) this.map.getCanvas().style.cursor = 'crosshair';
  }

  stopManualDraw() {
    this.manualDrawCallback = null;
    this.setManualPoints([]);
    if (this.map && !this.paintMode) this.map.getCanvas().style.cursor = '';
  }

  // --- Camera Helpers ---
  flyTo(lng, lat, zoom = 11.5) {
    this.map?.flyTo({ center: [lng, lat], zoom, speed: 1.4, curve: 1.3 });
  }

  fitBounds(bbox, padding = 70) {
    if (!bbox || !this.map) return;
    this.map.fitBounds([[bbox[0], bbox[1]], [bbox[2], bbox[3]]], {
      padding: { top: 88, bottom: 56, left: 370, right: 80 },
      maxZoom: 12.5,
      duration: 850
    });
  }

  resetJapan() {
    this.map?.flyTo({ center: [137.4, 36.4], zoom: 5.3, duration: 850 });
  }

  fitAllFootprints(data, tripFilter = 'all') {
    const matchTrip = (item) => tripFilter === 'all' || item.tripId === tripFilter;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    const addPt = (lng, lat) => {
      // Keep focus within Japan bounds if footprints exist in Japan
      if (lng < 120 || lng > 155 || lat < 20 || lat > 48) return;
      if (lng < minX) minX = lng;
      if (lng > maxX) maxX = lng;
      if (lat < minY) minY = lat;
      if (lat > maxY) maxY = lat;
    };

    for (const poi of data.pois || []) {
      if (matchTrip(poi)) addPt(poi.lng, poi.lat);
    }
    for (const code of Object.keys(data.municipalities || {})) {
      if (matchTrip(data.municipalities[code])) {
        const info = this.muniIndex.get(code);
        if (info?.center) addPt(info.center[0], info.center[1]);
      }
    }
    for (const r of data.railways || []) {
      if (!matchTrip(r)) continue;
      const g = this.railEngine.resolveRailwayGeometry(r);
      if (!g) continue;
      const visit = (arr) => {
        if (typeof arr[0] === 'number') addPt(arr[0], arr[1]);
        else for (const s of arr) visit(s);
      };
      visit(g.geometry.coordinates);
    }

    if (minX === Infinity) {
      this.resetJapan();
      return;
    }
    this.fitBounds([minX - 0.3, minY - 0.3, maxX + 0.3, maxY + 0.3]);
  }
}
