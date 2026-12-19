// 3D Tiles の建物ファイル（b3dm）を読み、建物ごとの三角形（緯度・経度・高さ）に直します。
// PLATEAU の建物は、この形で配信されています（js/api/plateau.js が使う）。
//
//   parseB3dm(arrayBuffer, { transform, draco })
//     → Promise<{ buildings: [{ batchId, props, tri: Float64Array }], batchLength }>
//       tri … 三角形の頂点を [経度, 緯度, 高さ(m、楕円体高)] × 3 の順に並べたもの（1つの三角形で 9 個）
//       props … 建物の属性（ファイルに入っていれば）：{ id（gml_id）, name, height（計測高さ m）, usage }
//       transform … タイルの transform（tileset.json の。4×4 の行列を列の順に16個）。無ければ null
//       draco … Draco で圧縮されているときに呼ぶ () => Promise<Module>（js/api/plateau.js が用意する）
//
// b3dm の中身（3D Tiles 1.0 の仕様）：
//   [ヘッダ 28バイト][フィーチャーテーブル JSON・バイナリ][バッチテーブル JSON・バイナリ][glTF（glb）]
//   - フィーチャーテーブルの RTC_CENTER：頂点の座標に足す中心（地球の中心からの xyz、m）
//   - バッチテーブル：建物ごとの属性（配列で建物の数だけ並ぶ）
//   - glTF の頂点には _BATCHID（何番目の建物か）が付いている
// glTF は「上が y」なので、「上が z」の地球の座標に直してから使う（3D Tiles の決まり）。
//
// ここはファイルの形式を読むだけで、影などの計算はしません（js/calc/buildings.js）。

export class B3dmError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ApiError'; // 画面にそのまま出せる日本語
  }
}

const COMPONENT = {
  5120: Int8Array,
  5121: Uint8Array,
  5122: Int16Array,
  5123: Uint16Array,
  5125: Uint32Array,
  5126: Float32Array,
};
const COUNT = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const utf8 = new TextDecoder('utf-8');

function readJson(bytes) {
  if (!bytes.byteLength) return {};
  // 終わりの空白（4バイトにそろえるための詰め物）や \0 を取ってから読む
  const text = utf8.decode(bytes).replace(/[\0\s]+$/, '');
  return text ? JSON.parse(text) : {};
}

// ===== b3dm =====
export async function parseB3dm(buffer, { transform = null, draco = null } = {}) {
  const dv = new DataView(buffer);
  const magic = utf8.decode(new Uint8Array(buffer, 0, 4));
  if (magic === 'glTF') {
    // 3D Tiles 1.1 では glb をそのまま置くこともある
    return parseContentGlb(buffer, { rtc: null, batchTable: {}, batchLength: 0, transform, draco });
  }
  if (magic !== 'b3dm') throw new B3dmError('建物のデータの形式が読めませんでした（b3dm ではありません）。');
  const byteLength = dv.getUint32(8, true);
  let ftJson = dv.getUint32(12, true);
  let ftBin = dv.getUint32(16, true);
  let btJson = dv.getUint32(20, true);
  let btBin = dv.getUint32(24, true);
  let header = 28;
  let batchLength = null;
  // 古い形のヘッダ（Cesium と同じ見分け方。大きすぎる値は glb の 'glTF' を読んでしまった印）
  if (btJson >= 570425344) {
    header = 20;
    batchLength = ftJson;
    btJson = ftBin;
    btBin = 0;
    ftJson = 0;
    ftBin = 0;
  } else if (btBin >= 570425344) {
    header = 24;
    btJson = ftJson;
    btBin = ftBin;
    batchLength = dv.getUint32(20, true);
    ftJson = 0;
    ftBin = 0;
  }
  let off = header;
  const ft = readJson(new Uint8Array(buffer, off, ftJson));
  off += ftJson;
  const ftBinary = new Uint8Array(buffer, off, ftBin);
  off += ftBin;
  const bt = readJson(new Uint8Array(buffer, off, btJson));
  off += btJson + btBin;
  const glb = buffer.slice(off, Math.min(byteLength || buffer.byteLength, buffer.byteLength));

  let rtc = null;
  if (Array.isArray(ft.RTC_CENTER)) rtc = ft.RTC_CENTER.map(Number);
  else if (ft.RTC_CENTER && Number.isFinite(ft.RTC_CENTER.byteOffset)) {
    const o = ftBinary.byteOffset + ft.RTC_CENTER.byteOffset;
    const f = new Float32Array(buffer.slice(o, o + 12));
    rtc = [f[0], f[1], f[2]];
  }
  if (batchLength == null) batchLength = Number(ft.BATCH_LENGTH) || 0;
  return parseContentGlb(glb, { rtc, batchTable: bt, batchLength, transform, draco });
}

// ===== glb（glTF 2.0 のバイナリ） =====
async function parseContentGlb(buffer, { rtc, batchTable, batchLength, transform, draco }) {
  const dv = new DataView(buffer);
  if (buffer.byteLength < 20 || utf8.decode(new Uint8Array(buffer, 0, 4)) !== 'glTF') {
    throw new B3dmError('建物のデータの形式が読めませんでした（glTF がありません）。');
  }
  const version = dv.getUint32(4, true);
  if (version !== 2) throw new B3dmError(`建物のデータが古い形式（glTF ${version}）のため読めません。`);
  let off = 12;
  let json = null;
  let bin = null;
  while (off + 8 <= buffer.byteLength) {
    const len = dv.getUint32(off, true);
    const type = dv.getUint32(off + 4, true);
    const start = off + 8;
    if (type === 0x4e4f534a) json = readJson(new Uint8Array(buffer, start, len));
    else if (type === 0x004e4942) bin = buffer.slice(start, start + len);
    off = start + len;
  }
  if (!json) throw new B3dmError('建物のデータの形式が読めませんでした（glTF の中身がありません）。');

  const required = json.extensionsRequired ?? [];
  const known = new Set(['KHR_draco_mesh_compression', 'KHR_mesh_quantization', 'CESIUM_RTC', 'KHR_materials_unlit', 'KHR_texture_transform']);
  const unknown = required.filter((e) => !known.has(e));
  if (unknown.length) throw new B3dmError(`建物のデータの圧縮形式（${unknown.join('・')}）に対応していません。`);

  // 古い glTF の中心（CESIUM_RTC）
  if (!rtc && Array.isArray(json.extensions?.CESIUM_RTC?.center)) rtc = json.extensions.CESIUM_RTC.center.map(Number);

  const usesDraco = (json.meshes ?? []).some((m) => m.primitives?.some((p) => p.extensions?.KHR_draco_mesh_compression));
  const dracoModule = usesDraco ? await loadDraco(draco) : null;

  // 頂点・三角形を集める（ノードの木をたどり、行列をかけていく）
  const groups = new Map(); // batchId → number[]（地球の中心からの xyz の三角形）
  const scene = json.scenes?.[json.scene ?? 0];
  const roots = scene?.nodes ?? (json.nodes ? json.nodes.map((_, i) => i) : []);
  const visit = (index, parent) => {
    const node = json.nodes?.[index];
    if (!node) return;
    const m = mul(parent, nodeMatrix(node));
    if (node.mesh != null) {
      for (const prim of json.meshes?.[node.mesh]?.primitives ?? []) {
        collectPrimitive(json, bin, prim, m, dracoModule, groups);
      }
    }
    for (const c of node.children ?? []) visit(c, m);
  };
  for (const r of roots) visit(r, IDENTITY);

  // 地球の中心からの xyz → 経度・緯度・高さ
  //   glTF の座標（上が y）→ 上が z へ：(x, y, z) → (x, −z, y)。そのあと RTC の中心を足し、タイルの transform をかける
  const buildings = [];
  const props = batchProps(batchTable, batchLength);
  for (const [batchId, pts] of groups) {
    const n = pts.length / 3;
    const tri = new Float64Array(n * 3);
    for (let i = 0; i < n; i++) {
      let x = pts[i * 3];
      let y = -pts[i * 3 + 2];
      let z = pts[i * 3 + 1];
      if (rtc) {
        x += rtc[0];
        y += rtc[1];
        z += rtc[2];
      }
      if (transform) {
        const t = transform;
        const tx = t[0] * x + t[4] * y + t[8] * z + t[12];
        const ty = t[1] * x + t[5] * y + t[9] * z + t[13];
        const tz = t[2] * x + t[6] * y + t[10] * z + t[14];
        x = tx;
        y = ty;
        z = tz;
      }
      const g = ecefToGeodetic(x, y, z);
      tri[i * 3] = g.lon;
      tri[i * 3 + 1] = g.lat;
      tri[i * 3 + 2] = g.h;
    }
    buildings.push({ batchId, props: props[batchId] ?? null, tri });
  }
  return { buildings, batchLength };
}

// 1つのプリミティブ（三角形の集まり）を、建物の番号ごとに groups へ入れる。座標は行列 m をかけた glTF の座標
function collectPrimitive(json, bin, prim, m, dracoModule, groups) {
  const mode = prim.mode ?? 4;
  if (mode !== 4 && mode !== 5 && mode !== 6) return; // 三角形でないもの（線・点）は使わない
  let pos;
  let ids = null;
  let index = null;
  const ext = prim.extensions?.KHR_draco_mesh_compression;
  if (ext) {
    const view = json.bufferViews[ext.bufferView];
    const bytes = new Int8Array(bin, view.byteOffset ?? 0, view.byteLength);
    const idName = ['_BATCHID', 'BATCHID', '_FEATURE_ID_0'].find((k) => ext.attributes?.[k] != null);
    const dec = decodeDraco(dracoModule, bytes, ext.attributes.POSITION, idName ? ext.attributes[idName] : null);
    pos = dec.position;
    ids = dec.ids;
    index = dec.index;
  } else {
    const attrs = prim.attributes ?? {};
    if (attrs.POSITION == null) return;
    pos = readAccessor(json, bin, attrs.POSITION);
    const idName = ['_BATCHID', 'BATCHID', '_FEATURE_ID_0'].find((k) => attrs[k] != null);
    if (idName) ids = readAccessor(json, bin, attrs[idName]);
    if (prim.indices != null) index = readAccessor(json, bin, prim.indices);
  }
  const count = pos.length / 3;
  let order = index ?? Array.from({ length: count }, (_, i) => i);
  if (mode !== 4) order = toTriangles(order, mode);
  const p = new Float64Array(count * 3);
  for (let i = 0; i < count; i++) {
    const x = pos[i * 3];
    const y = pos[i * 3 + 1];
    const z = pos[i * 3 + 2];
    p[i * 3] = m[0] * x + m[4] * y + m[8] * z + m[12];
    p[i * 3 + 1] = m[1] * x + m[5] * y + m[9] * z + m[13];
    p[i * 3 + 2] = m[2] * x + m[6] * y + m[10] * z + m[14];
  }
  for (let t = 0; t + 2 < order.length; t += 3) {
    const a = order[t];
    const b = order[t + 1];
    const c = order[t + 2];
    const id = ids ? Math.round(ids[a]) : 0;
    let g = groups.get(id);
    if (!g) {
      g = [];
      groups.set(id, g);
    }
    g.push(p[a * 3], p[a * 3 + 1], p[a * 3 + 2], p[b * 3], p[b * 3 + 1], p[b * 3 + 2], p[c * 3], p[c * 3 + 1], p[c * 3 + 2]);
  }
}

// 三角形の帯（5）・扇（6）を、ふつうの三角形の並び（4）に直す
function toTriangles(order, mode) {
  const out = [];
  for (let i = 2; i < order.length; i++) {
    if (mode === 5) out.push(...(i % 2 ? [order[i - 1], order[i - 2], order[i]] : [order[i - 2], order[i - 1], order[i]]));
    else out.push(order[0], order[i - 1], order[i]);
  }
  return out;
}

// アクセサー（glTF の「どこに何が何個並んでいるか」）から数の並びを読む。正規化された整数（量子化）は 0〜1・−1〜1 に直す
function readAccessor(json, bin, i) {
  const acc = json.accessors[i];
  const n = COUNT[acc.type] ?? 1;
  const Type = COMPONENT[acc.componentType];
  if (!Type) throw new B3dmError('建物のデータの形式が読めませんでした（数の種類）。');
  const out = new Float64Array(acc.count * n);
  if (acc.bufferView == null) return out; // 全部 0（sparse は使われていない前提）
  const view = json.bufferViews[acc.bufferView];
  const size = Type.BYTES_PER_ELEMENT;
  const stride = view.byteStride || size * n;
  const base = (view.byteOffset ?? 0) + (acc.byteOffset ?? 0);
  const dv = new DataView(bin);
  const get = {
    5120: (o) => dv.getInt8(o),
    5121: (o) => dv.getUint8(o),
    5122: (o) => dv.getInt16(o, true),
    5123: (o) => dv.getUint16(o, true),
    5125: (o) => dv.getUint32(o, true),
    5126: (o) => dv.getFloat32(o, true),
  }[acc.componentType];
  const norm = acc.normalized
    ? { 5120: (v) => Math.max(v / 127, -1), 5121: (v) => v / 255, 5122: (v) => Math.max(v / 32767, -1), 5123: (v) => v / 65535 }[acc.componentType]
    : null;
  for (let k = 0; k < acc.count; k++) {
    for (let j = 0; j < n; j++) {
      const v = get(base + k * stride + j * size);
      out[k * n + j] = norm ? norm(v) : v;
    }
  }
  return out;
}

// バッチテーブル → 建物ごとの属性（よく使う名前だけ拾う。無ければ null）
function batchProps(bt, batchLength) {
  const out = [];
  if (!bt || !batchLength) return out;
  const pick = (names) => {
    for (const k of names) if (Array.isArray(bt[k]) && bt[k].length >= batchLength) return bt[k];
    return null;
  };
  const id = pick(['gml_id', 'gmlId', '_gml_id']);
  const name = pick(['名称', 'gml:name', 'name', 'bldg:name']);
  const height = pick(['計測高さ', 'bldg:measuredHeight', 'measuredHeight', 'measured_height']);
  const usage = pick(['用途', 'bldg:usage', 'usage']);
  if (!id && !name && !height && !usage) return out;
  for (let i = 0; i < batchLength; i++) {
    const h = height ? Number(height[i]) : NaN;
    out.push({
      id: id?.[i] ?? null,
      name: name?.[i] ?? null,
      height: Number.isFinite(h) && h > 0 ? h : null,
      usage: usage?.[i] ?? null,
    });
  }
  return out;
}

// ===== 行列（4×4、列の順に16個。glTF と同じ並び） =====
const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

function mul(a, b) {
  const o = new Array(16);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    }
  }
  return o;
}

function nodeMatrix(node) {
  if (Array.isArray(node.matrix) && node.matrix.length === 16) return node.matrix;
  const [tx, ty, tz] = node.translation ?? [0, 0, 0];
  const [qx, qy, qz, qw] = node.rotation ?? [0, 0, 0, 1];
  const [sx, sy, sz] = node.scale ?? [1, 1, 1];
  const xx = qx * qx;
  const yy = qy * qy;
  const zz = qz * qz;
  const xy = qx * qy;
  const xz = qx * qz;
  const yz = qy * qz;
  const wx = qw * qx;
  const wy = qw * qy;
  const wz = qw * qz;
  return [
    (1 - 2 * (yy + zz)) * sx, 2 * (xy + wz) * sx, 2 * (xz - wy) * sx, 0,
    2 * (xy - wz) * sy, (1 - 2 * (xx + zz)) * sy, 2 * (yz + wx) * sy, 0,
    2 * (xz + wy) * sz, 2 * (yz - wx) * sz, (1 - 2 * (xx + yy)) * sz, 0,
    tx, ty, tz, 1,
  ];
}

// ===== 地球の中心からの xyz（ECEF）→ 緯度・経度・楕円体高（GRS80 ≒ WGS84） =====
const A = 6378137;
const F = 1 / 298.257222101;
const E2 = F * (2 - F);
const B = A * (1 - F);
const EP2 = (A * A - B * B) / (B * B);

export function ecefToGeodetic(x, y, z) {
  const p = Math.hypot(x, y);
  const th = Math.atan2(z * A, p * B);
  const st = Math.sin(th);
  const ct = Math.cos(th);
  const lat = Math.atan2(z + EP2 * B * st * st * st, p - E2 * A * ct * ct * ct);
  const lon = Math.atan2(y, x);
  const sl = Math.sin(lat);
  const n = A / Math.sqrt(1 - E2 * sl * sl);
  const h = p / Math.cos(lat) - n;
  return { lat: (lat * 180) / Math.PI, lon: (lon * 180) / Math.PI, h };
}

export function geodeticToEcef(lat, lon, h) {
  const p = (lat * Math.PI) / 180;
  const l = (lon * Math.PI) / 180;
  const n = A / Math.sqrt(1 - E2 * Math.sin(p) ** 2);
  return [(n + h) * Math.cos(p) * Math.cos(l), (n + h) * Math.cos(p) * Math.sin(l), (n * (1 - E2) + h) * Math.sin(p)];
}

// ===== Draco（圧縮された形を開く） =====
let dracoJob = null;
function loadDraco(loader) {
  if (!loader) throw new B3dmError('建物のデータが圧縮（Draco）されていて、開く部品がありません。');
  if (!dracoJob) dracoJob = loader().catch((e) => {
    dracoJob = null;
    throw e;
  });
  return dracoJob;
}

function decodeDraco(draco, bytes, posId, idId) {
  const decoder = new draco.Decoder();
  const mesh = new draco.Mesh();
  try {
    const status = decoder.DecodeArrayToMesh(bytes, bytes.byteLength, mesh);
    if (!status.ok() || mesh.ptr === 0) throw new B3dmError('建物のデータ（Draco の圧縮）を開けませんでした。');
    const nPoints = mesh.num_points();
    const readAttr = (uid) => {
      const attr = decoder.GetAttributeByUniqueId(mesh, uid);
      const comps = attr.num_components();
      const nValues = nPoints * comps;
      const byteLength = nValues * 4;
      const ptr = draco._malloc(byteLength);
      decoder.GetAttributeDataArrayForAllPoints(mesh, attr, draco.DT_FLOAT32, byteLength, ptr);
      const arr = new Float32Array(draco.HEAPF32.buffer, ptr, nValues).slice();
      draco._free(ptr);
      return arr;
    };
    const position = readAttr(posId);
    const ids = idId != null ? readAttr(idId) : null;
    const nIdx = mesh.num_faces() * 3;
    const ptr = draco._malloc(nIdx * 4);
    decoder.GetTrianglesUInt32Array(mesh, nIdx * 4, ptr);
    const index = new Uint32Array(draco.HEAPF32.buffer, ptr, nIdx).slice();
    draco._free(ptr);
    return { position, ids, index };
  } finally {
    draco.destroy(mesh);
    draco.destroy(decoder);
  }
}
