import type { LegendSpec } from './mapLegend';

/**
 * 把畫面上的地圖存成一張「可以直接貼簡報」的圖：
 * 標題（指標名）＋地圖＋圖例，PNG（點陣，2 倍）或 SVG（向量）。
 *
 * 為什麼要在程式裡重組一份 SVG：
 * - 地圖的填色、線寬全放在 `styles.css`（class），直接把 `<svg>` 序列化出去會是沒有顏色的一張圖，
 *   所以匯出時把「當下的 computed style」逐一寫成 inline style。
 * - 畫面上的圖例是 HTML（在 svg 外面），序列化帶不走；兩邊的門檻又要一致，
 *   所以圖例由 `lib/mapLegend.ts` 產生一份資料，這裡用它畫（畫面與圖檔同一份來源）。
 * - 地圖的 viewBox 為了放金門、連江的插圖框留了左邊空白，直接照抄會一張圖偏一半，
 *   所以依實際縣市外框（getBBox）裁切後等比縮進版面。
 *
 * 只匯出地圖內容：滑過／選取的光暈是互動提示，一律拿掉。
 */
export type ExportFormat = 'png' | 'svg';

/** 需要內嵌的樣式；少一個就會在圖檔裡變成黑色或透明 */
const STYLE_PROPS = [
  'fill', 'fill-opacity', 'fill-rule',
  'stroke', 'stroke-width', 'stroke-opacity', 'stroke-dasharray', 'stroke-linejoin', 'stroke-linecap',
  'opacity', 'display', 'visibility',
  'font-family', 'font-size', 'font-weight', 'letter-spacing', 'text-anchor', 'dominant-baseline', 'paint-order',
];

const INTERACTION_CLASSES = ['.map-hover', '.map-selected'];

const SVG_NS = 'http://www.w3.org/2000/svg';

/** 版面（設計單位，最後整體乘上 scale） */
const PAD = 16;
const INNER = 528;
const TITLE_H = 38;
const LEG_H = 44;
const TITLE_SIZE = 20;
const LEGEND_SIZE = 13;

export interface ExportOptions {
  format: ExportFormat;
  filename: string;
  background: string;
  title: string;
  legend: LegendSpec | null;
  /** 黑底白字（簡報底） */
  deck: boolean;
  /** 點陣倍率，預設 2 倍 */
  scale?: number;
}

function inlineStyles(from: Element, to: Element) {
  const cs = getComputedStyle(from);
  to.setAttribute('style', STYLE_PROPS.map((p) => `${p}:${cs.getPropertyValue(p)}`).join(';'));
  const a = from.children;
  const b = to.children;
  for (let i = 0; i < a.length && i < b.length; i += 1) inlineStyles(a[i], b[i]);
}

/** 背景色：簡報底固定黑；否則用畫面上實際的海面底色，透明就補白 */
export function backgroundOf(svg: SVGSVGElement, deck: boolean): string {
  if (deck) return '#000000';
  const bg = getComputedStyle(svg).backgroundColor;
  return !bg || bg === 'transparent' || bg === 'rgba(0, 0, 0, 0)' ? '#ffffff' : bg;
}

/** 所有縣市外框的聯集（金門、連江的插圖位置也算在內，裁切後不會被切掉） */
function shapesBox(svg: SVGSVGElement) {
  let x1 = Infinity;
  let y1 = Infinity;
  let x2 = -Infinity;
  let y2 = -Infinity;
  svg.querySelectorAll<SVGGraphicsElement>('.county-shape').forEach((p) => {
    let b: DOMRect;
    try {
      b = p.getBBox();
    } catch {
      return;
    }
    if (!b.width || !b.height) return;
    x1 = Math.min(x1, b.x);
    y1 = Math.min(y1, b.y);
    x2 = Math.max(x2, b.x + b.width);
    y2 = Math.max(y2, b.y + b.height);
  });
  if (!Number.isFinite(x1)) {
    const [x, y, w, h] = (svg.getAttribute('viewBox') ?? '0 0 530 735').split(' ').map(Number);
    return { x: x ?? 0, y: y ?? 0, w: w || 530, h: h || 735 };
  }
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
}

/** 文字寬度估算（CJK 一字＝1em，其餘約 0.55em）：只用來排版，不需要精確 */
function textWidth(text: string, size: number): number {
  let w = 0;
  for (const ch of text) w += ch.codePointAt(0)! > 0x2e80 ? size : size * 0.55;
  return w;
}

function el<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>): SVGElementTagNameMap[K] {
  const node = document.createElementNS(SVG_NS, tag);
  Object.entries(attrs).forEach(([k, v]) => node.setAttribute(k, String(v)));
  return node;
}

/**
 * 組出「標題＋地圖＋圖例」的獨立 SVG（不含頁面上的其他東西）。
 * 座標系是自己的一套設計單位（560 寬），縮放交給 width/height。
 */
export function buildFigureSvg(source: SVGSVGElement, opts: Omit<ExportOptions, 'format' | 'filename'>): SVGSVGElement {
  // 文字顏色跟著畫面上的 --ink 走：深色版面的「海面底色」是深海藍，用預設的深墨色會看不見
  const domInk = getComputedStyle(source).color;
  const ink = opts.deck ? '#ffffff' : domInk && domInk !== 'rgba(0, 0, 0, 0)' ? domInk : '#101828';
  const font = getComputedStyle(source).fontFamily || 'sans-serif';
  // 圖例文字比標題淡一級；用 fill-opacity 而不是另一個色碼，淺色／深色版面都不會消失
  const mutedText = { fill: ink, 'fill-opacity': 0.78 };

  const box = shapesBox(source);
  const pad = Math.max(box.w, box.h) * 0.015;
  const vb = { x: box.x - pad, y: box.y - pad, w: box.w + pad * 2, h: box.h + pad * 2 };
  const k = INNER / vb.w;
  const mapH = vb.h * k;
  const W = INNER + PAD * 2;
  const H = Math.round(TITLE_H + mapH + (opts.legend ? LEG_H : 0) + PAD);

  const root = el('svg', {
    xmlns: SVG_NS,
    viewBox: `0 0 ${W} ${H}`,
    width: W * 2,
    height: H * 2,
  });
  root.appendChild(el('rect', { x: 0, y: 0, width: W, height: H, fill: opts.background }));

  // 標題
  const title = el('text', {
    x: PAD,
    y: TITLE_H - 12,
    fill: ink,
    'font-family': font,
    'font-size': TITLE_SIZE,
    'font-weight': 700,
  });
  title.textContent = opts.title;
  root.appendChild(title);

  // 地圖：整組縣市 path 平移＋縮放到版面，viewBox 用實際外框裁切
  const g = el('g', { transform: `translate(${PAD},${TITLE_H}) scale(${k}) translate(${-vb.x},${-vb.y})` });
  const clone = source.cloneNode(true) as SVGSVGElement;
  inlineStyles(source, clone);
  INTERACTION_CLASSES.forEach((sel) => clone.querySelectorAll(sel).forEach((node) => node.remove()));
  while (clone.firstChild) g.appendChild(clone.firstChild);
  root.appendChild(g);

  // 圖例
  if (opts.legend) {
    const y = TITLE_H + mapH + 26;
    const legend = el('g', { 'font-family': font, 'font-size': LEGEND_SIZE });
    if (opts.legend.kind === 'classes') {
      let x = PAD;
      opts.legend.items.forEach((item) => {
        legend.appendChild(el('rect', { x, y: y - 10, width: 13, height: 13, rx: 2, fill: item.color }));
        const t = el('text', { x: x + 19, y, ...mutedText });
        t.textContent = item.label;
        legend.appendChild(t);
        x += 19 + textWidth(item.label, LEGEND_SIZE) + 22;
      });
    } else {
      const minW = textWidth(opts.legend.min, LEGEND_SIZE);
      const barX = PAD + minW + 10;
      const barW = Math.max(120, W - PAD * 2 - minW - textWidth(opts.legend.max, LEGEND_SIZE) - 30);
      const grad = el('linearGradient', { id: 'ramp', x1: '0', y1: '0', x2: '1', y2: '0' });
      const stops = opts.legend.colors;
      stops.forEach((c, i) => {
        grad.appendChild(el('stop', { offset: `${(i / Math.max(1, stops.length - 1)) * 100}%`, 'stop-color': c }));
      });
      const defs = el('defs', {});
      defs.appendChild(grad);
      root.appendChild(defs);
      const minT = el('text', { x: PAD, y, ...mutedText });
      minT.textContent = opts.legend.min;
      legend.appendChild(minT);
      legend.appendChild(el('rect', { x: barX, y: y - 11, width: barW, height: 12, rx: 2, fill: 'url(#ramp)', stroke: ink, 'stroke-opacity': 0.35 }));
      const maxT = el('text', { x: barX + barW + 10, y, ...mutedText });
      maxT.textContent = opts.legend.max;
      legend.appendChild(maxT);
    }
    root.appendChild(legend);
  }

  return root;
}

function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Safari 這類瀏覽器是非同步下載，立刻 revoke 會拿到空檔
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** 匯出一張圖：png（點陣，預設 2 倍）或 svg（向量） */
export async function exportMapImage(source: SVGSVGElement, opts: ExportOptions): Promise<void> {
  const scale = opts.scale ?? 2;
  const svg = buildFigureSvg(source, opts);
  svg.setAttribute('width', String(Number(svg.getAttribute('viewBox')!.split(' ')[2]) * scale));
  svg.setAttribute('height', String(Number(svg.getAttribute('viewBox')!.split(' ')[3]) * scale));
  const text = `<?xml version="1.0" encoding="UTF-8"?>\n${new XMLSerializer().serializeToString(svg)}`;

  if (opts.format === 'svg') {
    download(new Blob([text], { type: 'image/svg+xml;charset=utf-8' }), `${opts.filename}.svg`);
    return;
  }

  // 字型要先載入完再點陣化，否則標題與圖例會用替代字型畫上去
  if (document.fonts?.ready) await document.fonts.ready;

  const width = Number(svg.getAttribute('width'));
  const height = Number(svg.getAttribute('height'));
  const url = URL.createObjectURL(new Blob([text], { type: 'image/svg+xml;charset=utf-8' }));
  try {
    const img = new Image();
    img.decoding = 'sync';
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('地圖轉圖失敗'));
      img.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(width);
    canvas.height = Math.round(height);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('這個瀏覽器沒有 canvas');
    ctx.fillStyle = opts.background;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('PNG 產生失敗');
    download(blob, `${opts.filename}.png`);
  } finally {
    URL.revokeObjectURL(url);
  }
}
