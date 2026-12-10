/**
 * 道路交通事故 A1 類（當場或 24 小時內死亡），警政署「即時交通事故資料」，今年 1 月到最新月。
 *
 * 一列是一位當事者，同一事故有好幾列；只取「當事者順位＝1」那列，一事故一列。
 * 縣市依「發生地點」前 3 字（國道事故歸到所在縣市，不是處理的國道警察局）。
 * ponytail: 只有今年累計（逐年完整檔每年換一個 data.gov.tw 編號，無法自動抓），
 * 所以只出年化的每十萬人死亡率 —— 累計人數每年 1 月會歸零、觸發數值異常偵測。
 * 1、2 月只有一兩個月資料，小縣市的比率會跳；要穩就補上一年完整檔做滾動 12 個月。
 * 24 小時死亡比交通部 30 日死亡少約四成，跨縣市比較沒問題，但不要拿來跟 30 日死亡的新聞數字比。
 */
import { COUNTIES, csvLine, normCounty, round } from '../lib/county.mjs';
import { fetchRetry } from '../lib/fetch-cache.mjs';

export const id = 'traffic';
export const name = '交通事故（警政署 A1 類）';
export const provides = ['traffic_death_rate', 'pedestrian_death_rate'];
export const dependsOn = ['population'];

const URL = 'https://opdadm.moi.gov.tw/api/v1/no-auth/resource/api/dataset/02D40248-7CAA-4354-82EA-E27AB8DCAB39/resource/23164DFA-9349-474E-AFFA-14A1567F5028/download';

/** CSV 列陣列 → { year, months, deaths: {縣市: 人}, pedestrian: {縣市: 人} } */
export function parseA1Rows(rows) {
  const [header, ...body] = rows;
  const col = (name) => {
    const i = header.indexOf(name);
    if (i < 0) throw new Error(`A1 CSV 缺欄位：${name}`);
    return i;
  };
  const [Y, M, PLACE, KIND, HURT, SEQ] = ['發生年度', '發生月份', '發生地點', '事故類型及型態大類別名稱', '死亡受傷人數', '當事者順位'].map(col);
  const data = body.filter((r) => /^\d{4}$/.test(r[Y] ?? '') && r[SEQ] === '1');
  const year = data.reduce((y, r) => (r[Y] > y ? r[Y] : y), '');
  const deaths = Object.fromEntries(COUNTIES.map((c) => [c, 0]));
  const pedestrian = Object.fromEntries(COUNTIES.map((c) => [c, 0]));
  let months = 0;
  for (const r of data) {
    if (r[Y] !== year) continue;
    const county = normCounty(r[PLACE].slice(0, 3));
    if (!(county in deaths)) continue;
    const n = Number(r[HURT].match(/死亡(\d+)/)?.[1] ?? 0);
    deaths[county] += n;
    if (r[KIND] === '人與車') pedestrian[county] += n;
    months = Math.max(months, Number(r[M]));
  }
  return { year, months, deaths, pedestrian };
}

export async function collect({ items, fields, shared }) {
  const { total, sumAll } = shared.population;
  const text = await (await fetchRetry(URL, { requireOk: true })).text();
  const { year, months, deaths, pedestrian } = parseA1Rows(text.replace(/^\uFEFF/, '').split(/\r?\n/).filter(Boolean).map(csvLine));
  if (!months) throw new Error('A1 CSV 沒有可用的資料列');
  // 年化：今年 N 個月的死亡數 × 12 ÷ N
  const rate = (n, pop) => round(((n * 12) / months / pop) * 1e5, 2);
  const meta = { category: '交通', period: `${year} 年 1–${months} 月（年化）`, source: '警政署即時交通事故資料（A1 類：當場或 24 小時內死亡）', url: 'https://data.gov.tw/dataset/12818' };
  const pop = sumAll(total);
  fields.push(
    { key: 'traffic_death_rate', label: '交通事故死亡率（每十萬人，A1 年化）', unit: '人／十萬人', digits: 2, ...meta, national: rate(sumAll((c) => deaths[c]), pop) },
    { key: 'pedestrian_death_rate', label: '行人事故死亡率（每十萬人，A1 年化）', unit: '人／十萬人', digits: 2, ...meta, national: rate(sumAll((c) => pedestrian[c]), pop) },
  );
  for (const c of COUNTIES) {
    items[c].traffic_death_rate = rate(deaths[c], total(c));
    items[c].pedestrian_death_rate = rate(pedestrian[c], total(c));
  }
}

