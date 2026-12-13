// 背景地図（地理院タイル・OSM）の切り替え。
// すべての背景地図を最初から地図に読み込んでおき、選んだものだけを表示します。
// こうすると、あとで地図に描く太陽・月の線などが、切り替えで消えません。

const layerId = (id) => `basemap-${id}`;

// MapLibre に渡す「スタイル」（地図の見た目の設計図）を作る
export function buildStyle(config, activeId, appearance = 'light') {
  const sources = {};
  const layers = [];
  for (const b of config.basemaps) {
    sources[layerId(b.id)] = {
      type: 'raster',
      tiles: b.tiles,
      tileSize: 256,
      minzoom: b.minzoom,
      maxzoom: b.maxzoom,
      attribution: b.attribution,
    };
    layers.push({
      id: layerId(b.id),
      type: 'raster',
      source: layerId(b.id),
      layout: { visibility: b.id === activeId ? 'visible' : 'none' },
      paint: rasterPaint(config, b.id, appearance),
    });
  }
  return { version: 8, sources, layers };
}

// 表示する背景地図を切り替える
export function setBasemap(map, config, activeId) {
  for (const b of config.basemaps) {
    map.setLayoutProperty(layerId(b.id), 'visibility', b.id === activeId ? 'visible' : 'none');
  }
}

export function isBasemap(config, id) {
  return config.basemaps.some((b) => b.id === id);
}

// 地図の見た目（light / dark）に合わせた背景地図の色の調整（config.mapTheme）
function rasterPaint(config, basemapId, appearance) {
  const t = config.mapTheme[appearance] ?? config.mapTheme.light;
  const p = t[basemapId] ?? t.default ?? t;
  return {
    'raster-brightness-min': p.brightnessMin,
    'raster-brightness-max': p.brightnessMax,
    'raster-saturation': p.saturation,
    'raster-contrast': p.contrast,
    'raster-hue-rotate': p.hueRotate,
  };
}

// 地図の見た目が変わったとき、背景地図の色を変える（地図に描いた太陽・月の線には効かない）
export function setBasemapAppearance(map, config, appearance) {
  for (const b of config.basemaps) {
    for (const [name, value] of Object.entries(rasterPaint(config, b.id, appearance))) {
      map.setPaintProperty(layerId(b.id), name, value);
    }
  }
}
