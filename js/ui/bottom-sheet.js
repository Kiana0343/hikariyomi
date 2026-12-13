// 下から引き出すシート（スマホ用）。
// 高さは「小（peek）・中（half）・全画面（full）」の3段階。
//   - 取っ手を上下にドラッグすると動き、指を離すと近い段階に止まる
//   - 取っ手をタップすると 小→中、中→小、全画面→中 と切り替わる
// PC（config.sheet.desktopMinWidth 以上の幅）では CSS で右側に固定され、この動きは止まります。

export function createBottomSheet({ sheet, grip, config, onResize }) {
  const opts = config.sheet;
  const desktop = window.matchMedia(`(min-width: ${opts.desktopMinWidth}px)`);
  const root = document.documentElement;
  let snap = 'peek';
  let visible = opts.peekPx;

  sheet.style.setProperty('--sheet-top-gap', `${opts.topGapPx}px`);

  // iPhone の画面下のホームバー分の余白（ない端末では 0）
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;bottom:0;height:0;padding-bottom:env(safe-area-inset-bottom);visibility:hidden;pointer-events:none';
  document.body.appendChild(probe);
  const safeBottom = () => parseFloat(getComputedStyle(probe).paddingBottom) || 0;

  // 各段階の高さ（px）
  function heights() {
    const full = sheet.getBoundingClientRect().height || window.innerHeight - opts.topGapPx;
    const peek = Math.min(opts.peekPx + safeBottom(), full);
    root.style.setProperty('--sheet-peek', `${peek}px`);
    return {
      peek,
      half: Math.max(opts.peekPx, Math.round(window.innerHeight * opts.halfRatio)),
      full,
    };
  }

  function setVisible(px) {
    visible = px;
    sheet.style.setProperty('--sheet-visible', `${px}px`);
  }

  function snapTo(name) {
    snap = name;
    setVisible(heights()[name]);
    grip.setAttribute('aria-expanded', String(name !== 'peek'));
    onResize?.(desktop.matches ? 0 : heights()[name]);
  }

  // ===== ドラッグ =====
  let drag = null;
  let suppressClick = false;

  grip.addEventListener('pointerdown', (e) => {
    if (desktop.matches) return;
    drag = { startY: e.clientY, startVisible: visible, lastY: e.clientY, lastT: e.timeStamp, v: 0, moved: false };
    grip.setPointerCapture(e.pointerId);
  });

  grip.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dy = e.clientY - drag.startY;
    if (!drag.moved && Math.abs(dy) < 6) return;
    if (!drag.moved) {
      drag.moved = true;
      sheet.classList.add('is-dragging');
    }
    const h = heights();
    setVisible(Math.min(h.full, Math.max(h.peek, drag.startVisible - dy)));
    const dt = e.timeStamp - drag.lastT;
    if (dt > 0) drag.v = (e.clientY - drag.lastY) / dt; // 下向きが＋（px/ms）
    drag.lastY = e.clientY;
    drag.lastT = e.timeStamp;
  });

  function endDrag() {
    if (!drag) return;
    const { moved, v } = drag;
    drag = null;
    sheet.classList.remove('is-dragging');
    if (!moved) return;
    suppressClick = true;

    const h = heights();
    const order = ['peek', 'half', 'full'];
    let target;
    if (Math.abs(v) > 0.5) {
      // 勢いよく動かしたら、その向きの次の段階へ
      const dir = v > 0 ? -1 : 1;
      const candidates = order.filter((n) => (dir > 0 ? h[n] > visible : h[n] < visible));
      target = dir > 0 ? candidates[0] : candidates[candidates.length - 1];
    }
    if (!target) {
      target = order.reduce((a, b) => (Math.abs(h[b] - visible) < Math.abs(h[a] - visible) ? b : a));
    }
    snapTo(target);
  }
  grip.addEventListener('pointerup', endDrag);
  grip.addEventListener('pointercancel', endDrag);

  // ===== タップ・キーボード =====
  grip.addEventListener('click', () => {
    if (suppressClick) {
      suppressClick = false;
      return;
    }
    snapTo(snap === 'peek' ? 'half' : snap === 'half' ? 'peek' : 'half');
  });

  // 画面の向きや大きさが変わったら、今の段階の高さを測り直す
  window.addEventListener('resize', () => snapTo(snap));
  desktop.addEventListener('change', () => snapTo(snap));

  snapTo('peek');

  return {
    snapTo,
    get snap() {
      return snap;
    },
    // 地図が下に隠れている高さ（PC では 0）
    coveredHeight() {
      return desktop.matches ? 0 : visible;
    },
  };
}
