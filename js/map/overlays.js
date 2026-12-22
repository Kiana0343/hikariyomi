// パネルが地図に線や点を描くための窓口です（ctx.overlays としてパネルに渡ります）。
// パネルは MapLibre のことを知らなくても、次の形で「何を描くか」を渡すだけで地図に出せます。
//
//   ctx.overlays.set('sun', {
//     origin: { lat, lon },               // 中心にする地点
//     items: [
//       { type: 'ray', role: 'sun-now', azimuth: 231.5, dashed: false },
//           // 中心から方位 azimuth へ、画面の端まで届く方向線
//       { type: 'ray', role: 'sun-riseset', azimuth: 117.9, label: '日の出 6:41', tone: 'sun', labelGapPx: 26, labelShiftPx: -12 },
//           // label を付けると、地平線の円から labelGapPx だけ外側に札を出す（labelShiftPx で線の左右へずらす）
//       { type: 'sky-path', role: 'sun-path', points: [{ azimuth, altitude }, ...] },
//           // 1日の軌道。地平線より上の部分だけを「空を真上から見た図」として描く
//       { type: 'sky-dots', role: 'sun-hour', points: [{ azimuth, altitude, label: '9' }], tone: 'sun' },
//           // 軌道の上の点（1時間ごとなど）。label は点の横に出す小さな文字
//       { type: 'sky-icon', azimuth, altitude, html: '<svg…>', key: 'sun', tone: 'sun' },
//           // 空の位置に置く印（太陽・月の絵）。地平線の下にあるときは円のふちに薄く置く
//       { type: 'line', role: '…', coords: [[lon, lat], ...], dashed: false },
//           // 地図上の座標をそのまま結ぶ線（山の稜線、撮影地と被写体を結ぶ線など）
//       { type: 'marker', coords: [lon, lat], html: '<svg…>', tone: 'target', key: 'target' },
//           // 地図上の座標に置く印（被写体の旗など）。html の代わりに label（文字）でもよい
//       { type: 'extrusion', role: 'building', features: [GeoJSON の Feature（properties.height＝高さ m）] },
//           // 立体（建物）。地図を傾けると立体に見える。features の並びが前回と同じもの（===）なら描き直さない
//       { type: 'ground-shade', role: 'building-shadow', reachM: 700, sizePx: 2048, triangles: Float32Array },
//           // 地面に塗る影。triangles は origin を原点にした平面の座標（東へ x・北へ y m）の三角形 [x, y × 3] の並び。
//           // 重なっても濃くならないよう、一枚の絵（canvas）に塗ってから半透明で地図に重ねる。triangles が前回と同じなら描き直さない
//     ],
//   });
//   ctx.overlays.clear('sun');
//
// 線の色・太さは js/config.js の mapOverlay.styles に role の名前で書きます（新しい role はそこに足す）。
// 地図を暗くしているときの色は mapOverlay.themeStyles で上書きします（ctx.overlays.setAppearance('dark') で切り替え。main.js が呼ぶ）。
// 空の図の大きさは画面の大きさで決まり、ズームしても同じ見た目になるように描き直します。

import { destination, greatCircle, metersPerPixel } from '../calc/geo.js';
import { escapeHtml } from '../ui/format.js';

const SOURCE = 'overlays';
const SHADE_SOURCE = 'overlays-shade'; // 地面の影（canvas の絵）
const EXT_SOURCE = 'overlays-extrusion'; // 立体（建物）
const RAY_STEPS = 24; // 長い方向線を、地球の丸みに沿って曲げるための分割数

export function createOverlays({ config }) {
  const opts = config.mapOverlay;
  const owners = new Map(); // パネルの id → { origin, items }
  let map = null;
  let ml = null;
  let ready = false;
  let frame = 0;
  const markers = new Map(); // 札・印（HTML）の使い回し：key → { marker, el, html }
  let appearance = 'light';
  // 影の絵（必要になるまで 1px。描くときに大きくする）と、最後に描いた影・立体
  const shadeCanvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;
  if (shadeCanvas) {
    shadeCanvas.width = 1;
    shadeCanvas.height = 1;
  }
  let lastShade = null; // { triangles, lat, lon, reachM, sizePx, color }
  let lastExt = null;

  // 表示モードに合わせた role ごとの見た目（styles に themeStyles を重ねる）
  function stylesFor(mode) {
    let over = opts.themeStyles?.[mode];
    const out = {};
    for (const [role, s] of Object.entries(opts.styles)) out[role] = { ...s, ...(over?.[role] ?? {}) };
    return out;
  }

  // ===== パネルから呼ぶ =====
  function set(owner, data) {
    if (data?.origin && Array.isArray(data.items)) owners.set(owner, data);
    else owners.delete(owner);
    schedule();
  }
  function clear(owner) {
    owners.delete(owner);
    schedule();
  }

  // ===== 地図の準備ができたら js/map/map-view.js から呼ぶ =====
  function attach(mapInstance, maplibre) {
    map = mapInstance;
    ml = maplibre;
    const init = () => {
      addLayers();
      ready = true;
      map.on('zoom', schedule);
      map.on('resize', schedule);
      schedule();
    };
    if (map.isStyleLoaded()) init();
    else map.once('load', init);
  }

  function addLayers() {
    map.addSource(SOURCE, { type: 'geojson', data: empty() });
    const roles = Object.entries(stylesFor(appearance));
    const below = opts.belowOpacity;
    const opacity = (s) => ['*', s.opacity ?? 1, ['case', ['get', 'below'], below, 1]];
    // いちばん下：地面の影（canvas の絵）→ 立体（建物）。線や点はその上に重ねる（建物の上でも太陽の線が見えるように）
    for (const [role, s] of roles) {
      if (s.type === 'shade' && shadeCanvas && !map.getSource(SHADE_SOURCE)) {
        map.addSource(SHADE_SOURCE, { type: 'canvas', canvas: shadeCanvas, coordinates: [[0, 0.001], [0.001, 0.001], [0.001, 0], [0, 0]], animate: false });
        map.addLayer({
          id: `ov-${role}`,
          type: 'raster',
          source: SHADE_SOURCE,
          layout: { visibility: 'none' },
          paint: { 'raster-opacity': s.opacity ?? 0.4, 'raster-fade-duration': 0 },
        });
      }
    }
    for (const [role, s] of roles) {
      if (s.type !== 'fill-extrusion') continue;
      if (!map.getSource(EXT_SOURCE)) map.addSource(EXT_SOURCE, { type: 'geojson', data: empty() });
      map.addLayer({
        id: `ov-${role}`,
        type: 'fill-extrusion',
        source: EXT_SOURCE,
        paint: {
          'fill-extrusion-color': s.color,
          'fill-extrusion-height': ['get', 'height'],
          'fill-extrusion-base': 0,
          'fill-extrusion-opacity': s.opacity ?? 0.9,
          'fill-extrusion-vertical-gradient': true,
        },
      });
    }
    // ふち取り → 線 → 点 の順に重ねる
    for (const [role, s] of roles) {
      if (s.type !== 'line' || !s.casing) continue;
      map.addLayer({
        id: `ov-${role}-casing`,
        type: 'line',
        source: SOURCE,
        filter: ['all', ['==', ['get', 'role'], role], ['!', ['get', 'dashed']]],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': s.casing, 'line-width': s.width + 2.5, 'line-opacity': opacity(s) },
      });
    }
    for (const [role, s] of roles) {
      if (s.type !== 'line') continue;
      // 実線と点線は、模様（dasharray）を変えるため別の層にする
      for (const dashed of [false, true]) {
        map.addLayer({
          id: `ov-${role}-${dashed ? 'dashed' : 'solid'}`,
          type: 'line',
          source: SOURCE,
          filter: ['all', ['==', ['get', 'role'], role], dashed ? ['get', 'dashed'] : ['!', ['get', 'dashed']]],
          layout: { 'line-cap': dashed ? 'butt' : 'round', 'line-join': 'round' },
          paint: {
            'line-color': s.color,
            'line-width': s.width,
            'line-opacity': opacity(s),
            ...(dashed || s.dash ? { 'line-dasharray': s.dash ?? opts.dash } : {}),
          },
        });
      }
    }
    for (const [role, s] of roles) {
      if (s.type !== 'circle') continue;
      map.addLayer({
        id: `ov-${role}`,
        type: 'circle',
        source: SOURCE,
        filter: ['==', ['get', 'role'], role],
        paint: {
          'circle-color': s.color,
          'circle-radius': s.radius ?? 3,
          'circle-stroke-color': s.stroke ?? s.color,
          'circle-stroke-width': s.strokeWidth ?? 1.5,
          'circle-opacity': opacity(s),
          'circle-stroke-opacity': opacity(s),
        },
      });
    }
  }

  // 表示モードが変わったら、線の色だけを塗り替える
  function setAppearance(mode) {
    appearance = mode;
    if (!ready) return;
    for (const [role, s] of Object.entries(stylesFor(mode))) {
      const paint = (id, name, value) => {
        if (value != null && map.getLayer(id)) map.setPaintProperty(id, name, value);
      };
      if (s.type === 'line') {
        paint(`ov-${role}-casing`, 'line-color', s.casing);
        paint(`ov-${role}-solid`, 'line-color', s.color);
        paint(`ov-${role}-dashed`, 'line-color', s.color);
        const op = ['*', s.opacity ?? 1, ['case', ['get', 'below'], opts.belowOpacity, 1]];
        paint(`ov-${role}-solid`, 'line-opacity', op);
        paint(`ov-${role}-dashed`, 'line-opacity', op);
      } else if (s.type === 'circle') {
        paint(`ov-${role}`, 'circle-color', s.color);
        paint(`ov-${role}`, 'circle-stroke-color', s.stroke ?? s.color);
      } else if (s.type === 'fill-extrusion') {
        paint(`ov-${role}`, 'fill-extrusion-color', s.color);
        paint(`ov-${role}`, 'fill-extrusion-opacity', s.opacity);
      } else if (s.type === 'shade') {
        paint(`ov-${role}`, 'raster-opacity', s.opacity);
      }
    }
    lastShade = null; // 影の色も変わるので描き直す
    schedule();
  }

  // 描き直しは1コマ（約1/60秒）に1回にまとめる
  function schedule() {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      render();
    });
  }

  // ===== 描く =====
  function render() {
    if (!ready) return;
    const el = map.getContainer();
    const w = el.clientWidth;
    const h = el.clientHeight;
    const r = opts.skyRadius;
    const skyPx = Math.max(r.minPx, Math.min(r.maxPx, Math.min(w, h) * r.ratio));
    const rayPx = Math.max(w, h) * opts.rayLengthRatio;
    const zoom = map.getZoom();

    const features = [];
    const htmls = new Map(); // key → { lngLat, html, className, anchor }
    let ringOrigin = null;
    let shade = null; // { item, origin }
    let ext = null;

    for (const [owner, { origin, items }] of owners) {
      const mpp = metersPerPixel(origin.lat, zoom);
      // 空の位置（方位・高度）→ 地図の座標。中心からの距離 = 円の半径 ×（90° − 高度）/ 90°
      const sky = (azimuth, altitude, extraPx = 0, shiftPx = 0) => {
        const px = (skyPx * (90 - Math.max(0, Math.min(90, altitude)))) / 90 + extraPx;
        let p = destination(origin.lat, origin.lon, azimuth, px * mpp);
        // 線に対して直角の向きへ shiftPx ずらす（＋は線の進む向きの右側）
        if (shiftPx) p = destination(p.lat, p.lon, azimuth + 90, shiftPx * mpp);
        return [p.lon, p.lat];
      };

      items.forEach((item, i) => {
        const key = `${owner}:${item.key ?? i}`;
        switch (item.type) {
          case 'ray': {
            if (!Number.isFinite(item.azimuth)) return;
            const coords = greatCircle(origin.lat, origin.lon, item.azimuth, rayPx * mpp, RAY_STEPS);
            features.push(line(coords, item));
            if (item.label) {
              htmls.set(key, {
                lngLat: keepInside(origin, sky(item.azimuth, 0, item.labelGapPx ?? 26, item.labelShiftPx ?? 0), w, h),
                html: escapeHtml(item.label),
                className: `ov-label ov-label--${item.tone ?? 'plain'}`,
              });
            }
            break;
          }
          case 'sky-path': {
            for (const seg of aboveHorizon(item.points ?? [])) {
              features.push(line(seg.map((p) => sky(p.azimuth, p.altitude)), item));
            }
            ringOrigin = origin;
            break;
          }
          case 'sky-dots': {
            for (const [j, p] of (item.points ?? []).entries()) {
              if (!(p.altitude >= 0)) continue;
              const coords = sky(p.azimuth, p.altitude);
              features.push({ type: 'Feature', properties: { role: item.role, below: false, dashed: false }, geometry: { type: 'Point', coordinates: coords } });
              if (p.label != null) {
                htmls.set(`${key}:${j}`, { lngLat: coords, html: escapeHtml(p.label), className: `ov-hour ov-hour--${item.tone ?? 'plain'}` });
              }
            }
            break;
          }
          case 'sky-icon': {
            if (!Number.isFinite(item.azimuth)) return;
            const below = item.altitude < 0;
            htmls.set(key, {
              lngLat: sky(item.azimuth, item.altitude),
              html: item.html,
              className: `ov-icon ov-icon--${item.tone ?? 'plain'}${below ? ' is-below' : ''}`,
            });
            break;
          }
          case 'line': {
            if (Array.isArray(item.coords) && item.coords.length > 1) features.push(line(item.coords, item));
            break;
          }
          case 'marker': {
            if (!Array.isArray(item.coords)) return;
            htmls.set(key, {
              lngLat: item.coords,
              html: item.html ?? escapeHtml(item.label ?? ''),
              className: `ov-mark ov-mark--${item.tone ?? 'plain'}`,
            });
            break;
          }
          case 'ground-shade': {
            if (item.triangles) shade = { item, origin };
            break;
          }
          case 'extrusion': {
            if (Array.isArray(item.features)) ext = item;
            break;
          }
          default:
            console.warn(`[overlays] 知らない種類です: ${item.type}`);
        }
      });
    }

    // 地平線の円（軌道を描いているときだけ）。東西南北に短い目盛り
    if (ringOrigin) {
      const mpp = metersPerPixel(ringOrigin.lat, zoom);
      const ring = [];
      for (let a = 0; a <= 360; a += 5) {
        const p = destination(ringOrigin.lat, ringOrigin.lon, a, skyPx * mpp);
        ring.push([p.lon, p.lat]);
      }
      features.push(line(ring, { role: 'sky-ring' }));
      for (const a of [0, 90, 180, 270]) {
        const p1 = destination(ringOrigin.lat, ringOrigin.lon, a, skyPx * 0.9 * mpp);
        const p2 = destination(ringOrigin.lat, ringOrigin.lon, a, skyPx * 1.06 * mpp);
        features.push(line([[p1.lon, p1.lat], [p2.lon, p2.lat]], { role: 'sky-ring' }));
      }
    }

    map.getSource(SOURCE)?.setData({ type: 'FeatureCollection', features });
    syncMarkers(htmls);
    renderExtrusion(ext);
    renderShade(shade);
  }

  // 立体（建物）：中身が変わったときだけ渡し直す
  function renderExtrusion(ext) {
    const data = ext?.features ?? null;
    if (data === lastExt) return;
    lastExt = data;
    map.getSource(EXT_SOURCE)?.setData({ type: 'FeatureCollection', features: data ?? [] });
  }

  // 地面の影：三角形を一枚の絵にまとめて塗り、地図の四角（origin を中心に reachM 四方）に貼る
  function renderShade(shade) {
    const src = map.getSource(SHADE_SOURCE);
    const role = shade?.item.role ?? 'building-shadow';
    const layerId = `ov-${role}`;
    if (!src || !map.getLayer(layerId)) return;
    if (!shade) {
      if (lastShade) map.setLayoutProperty(layerId, 'visibility', 'none');
      lastShade = null;
      return;
    }
    const { item, origin } = shade;
    const style = stylesFor(appearance)[role] ?? {};
    const reach = item.reachM ?? 700;
    const size = item.sizePx ?? 2048;
    if (
      lastShade &&
      lastShade.triangles === item.triangles &&
      lastShade.lat === origin.lat &&
      lastShade.lon === origin.lon &&
      lastShade.reachM === reach &&
      lastShade.sizePx === size
    ) {
      return;
    }
    const kx = (Math.PI / 180) * 6371008.8 * Math.cos((origin.lat * Math.PI) / 180);
    const ky = (Math.PI / 180) * 6371008.8;
    const corner = (x, y) => [origin.lon + x / kx, origin.lat + y / ky];
    if (shadeCanvas.width !== size) {
      shadeCanvas.width = size;
      shadeCanvas.height = size;
    }
    const c2d = shadeCanvas.getContext('2d');
    c2d.clearRect(0, 0, size, size);
    c2d.fillStyle = style.color ?? '#000';
    const k = size / (2 * reach);
    const t = item.triangles;
    // 三角形を CHUNK 個ずつ1本の道にして塗る（0.20.1〜）。全部を1本の道にすると、建物の多い街では
    // 塗りの計算がとても重くなり、画面が止まっていた。色は不透明で、半透明はレイヤーの側で付けるので、
    // 何回かに分けて塗っても重なったところが濃くなることはない
    const CHUNK = 256;
    let n = 0;
    c2d.beginPath();
    for (let i = 0; i + 5 < t.length; i += 6) {
      const ax = (t[i] + reach) * k;
      const ay = (reach - t[i + 1]) * k;
      let bx = (t[i + 2] + reach) * k;
      let by = (reach - t[i + 3]) * k;
      let cx = (t[i + 4] + reach) * k;
      let cy = (reach - t[i + 5]) * k;
      // 向きをそろえる（向きが混ざると、重なったところが塗られずに抜けるため）
      if ((bx - ax) * (cy - ay) - (by - ay) * (cx - ax) < 0) {
        [bx, cx] = [cx, bx];
        [by, cy] = [cy, by];
      }
      c2d.moveTo(ax, ay);
      c2d.lineTo(bx, by);
      c2d.lineTo(cx, cy);
      c2d.closePath();
      if (++n === CHUNK) {
        c2d.fill('nonzero');
        c2d.beginPath();
        n = 0;
      }
    }
    if (n) c2d.fill('nonzero');
    src.setCoordinates([corner(-reach, reach), corner(reach, reach), corner(reach, -reach), corner(-reach, -reach)]);
    // canvas の中身を地図に送り直す（MapLibre の canvas の絵は、play → pause のときに読み直される）
    src.play?.();
    src.pause?.();
    map.setLayoutProperty(layerId, 'visibility', 'visible');
    map.triggerRepaint();
    lastShade = { triangles: item.triangles, lat: origin.lat, lon: origin.lon, reachM: reach, sizePx: size };
  }

  // 札が画面の外にはみ出すときは、線に沿って中心の方へ寄せる（札の幅を見込んだ余白をとる）
  function keepInside(origin, lngLat, w, h) {
    const LABEL_HALF_W = 52;
    const LABEL_HALF_H = 14;
    const o = map.project([origin.lon, origin.lat]);
    const p = map.project(lngLat);
    if (o.x < 0 || o.x > w || o.y < 0 || o.y > h) return lngLat; // 中心が画面の外なら、そのまま
    let k = 1;
    const fit = (from, to, min, max) => {
      if (to < min) k = Math.min(k, (from - min) / (from - to));
      if (to > max) k = Math.min(k, (max - from) / (to - from));
    };
    fit(o.x, p.x, LABEL_HALF_W, w - LABEL_HALF_W);
    fit(o.y, p.y, LABEL_HALF_H, h - LABEL_HALF_H);
    if (k >= 1) return lngLat;
    const q = map.unproject([o.x + (p.x - o.x) * Math.max(0, k), o.y + (p.y - o.y) * Math.max(0, k)]);
    return [q.lng, q.lat];
  }

  // HTML の札・印を、前回の分を使い回しながら置き直す
  function syncMarkers(htmls) {
    for (const [key, m] of markers) {
      if (!htmls.has(key)) {
        m.marker.remove();
        markers.delete(key);
      }
    }
    for (const [key, d] of htmls) {
      let m = markers.get(key);
      if (!m) {
        const el = document.createElement('div');
        el.style.pointerEvents = 'none'; // 札の上をタップしても、地図のタップ（地点選び）が効くように
        m = { el, marker: new ml.Marker({ element: el, anchor: 'center' }).setLngLat(d.lngLat).addTo(map), html: null, className: null };
        markers.set(key, m);
      }
      if (m.html !== d.html) {
        m.el.innerHTML = d.html;
        m.html = d.html;
      }
      if (m.className !== d.className) {
        // MapLibre が付けるクラス（maplibregl-marker など）は残す
        if (m.className) m.el.classList.remove(...m.className.split(' '));
        m.el.classList.add(...d.className.split(' '));
        m.className = d.className;
      }
      m.marker.setLngLat(d.lngLat);
    }
  }

  return { set, clear, attach, setAppearance };
}

function empty() {
  return { type: 'FeatureCollection', features: [] };
}

function line(coords, item) {
  return {
    type: 'Feature',
    properties: { role: item.role, dashed: Boolean(item.dashed), below: Boolean(item.dashed) },
    geometry: { type: 'LineString', coordinates: coords },
  };
}

// 高度の並びのうち、地平線より上の部分だけを取り出す（地平線と交わる点は補って、線の端をそろえる）
function aboveHorizon(points) {
  const segs = [];
  let cur = null;
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    const prev = points[i - 1];
    const up = p.altitude >= 0;
    if (prev && (prev.altitude >= 0) !== up) {
      const k = prev.altitude / (prev.altitude - p.altitude);
      const da = ((((p.azimuth - prev.azimuth) % 360) + 540) % 360) - 180; // 北をまたぐときも近い向きで補う
      const cross = { azimuth: (prev.azimuth + da * k + 360) % 360, altitude: 0 };
      if (up) {
        cur = [cross];
      } else if (cur) {
        cur.push(cross);
        segs.push(cur);
        cur = null;
      }
    }
    if (up) {
      if (!cur) cur = [];
      cur.push(p);
    }
  }
  if (cur && cur.length > 1) segs.push(cur);
  return segs.filter((s) => s.length > 1);
}
