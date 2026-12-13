// 背景地図（地理院タイル・OSM）の切り替え。
// すべての背景地図を最初から地図に読み込んでおき、選んだものだけを表示します。
// こうすると、あとで地図に描く太陽・月の線などが、切り替えで消えません。

const layerId = (id) => `basemap-${id}`;

// MapLibre に渡す「スタイル」（地図の見た目の設計図）を作る
export function buildStyle(config, activeId) {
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
