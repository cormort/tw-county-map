import { DUAL_COLORS, isDual, median, stopsOf, type ScaleName } from './colorScales';

/**
 * 地圖圖例的資料模型：畫面（ChoroplethMap）與匯出圖檔（lib/exportMap）都吃同一份，
 * 兩邊各自算門檻一定會出現「圖例寫 21.36%、圖檔切成 21.4%」的落差。
 */
export type LegendSpec =
  | { kind: 'classes'; items: { label: string; color: string }[] }
  | { kind: 'ramp'; colors: string[]; min: string; max: string };

/** 二分色階的門檻：中位數（diverging 不適用，時間差異有自己的 0 為中心邏輯） */
export function dualSplitOf(values: Iterable<number | null>): number | null {
  const nums = [...values].filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  return median(nums);
}

export function legendSpec(
  values: Iterable<number | null>,
  scale: ScaleName,
  format: (value: number | null) => string,
  partyItems?: { label: string; color: string }[],
): LegendSpec | null {
  if (partyItems?.length) return { kind: 'classes', items: partyItems };
  const nums = [...values].filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  if (!nums.length) return null;
  if (isDual(scale)) {
    const split = median(nums);
    if (split === null) return null;
    return {
      kind: 'classes',
      items: [
        { label: `≤ ${format(split)}`, color: DUAL_COLORS[0] },
        { label: `> ${format(split)}`, color: DUAL_COLORS[1] },
      ],
    };
  }
  return { kind: 'ramp', colors: stopsOf(scale), min: format(Math.min(...nums)), max: format(Math.max(...nums)) };
}
