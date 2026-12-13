// 月の形のイラスト（SVG）。輝面比と、明るい縁の向きから描きます。
//
// moonSvg({
//   fraction: 0.62,            // 輝面比（0=新月、1=満月）
//   brightLimbAngle: 250,      // 明るい縁の向き：真上から反時計回りの角度（度）
//   size: 96,
//   title: '月の形',
// })
//
// brightLimbAngle に 270 を渡すと「右側が光る」いつもの絵になります（北半球で見る満ちていく月）。

const R = 40;

export function moonSvg({ fraction, brightLimbAngle = 270, size = 96, title = '月の形' }) {
  const k = Math.min(1, Math.max(0, fraction));
  // 基本の形：右側が光る。明暗の境目（明暗境界線）は楕円で、横の半径は |1 - 2k| × R
  const rx = Math.abs(1 - 2 * k) * R;
  const sweep = k > 0.5 ? 1 : 0;
  const lit = k < 0.005 ? '' : `<path class="moon-lit" d="M0 ${-R}A${R} ${R} 0 0 1 0 ${R}A${rx.toFixed(2)} ${R} 0 0 ${sweep} 0 ${-R}Z"/>`;
  // 右（時計回り90°）にある明るい縁を、指定の向き（反時計回り brightLimbAngle）へ回す
  const rotate = -brightLimbAngle - 90;
  return `<svg class="fig-moon" width="${size}" height="${size}" viewBox="-50 -50 100 100" role="img" aria-label="${title}">
    <circle class="moon-dark" r="${R}"/>
    <g transform="rotate(${rotate.toFixed(1)})">${lit}</g>
    <circle class="moon-edge" r="${R}"/>
  </svg>`;
}
