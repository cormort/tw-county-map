import type { CountiesResponse, Election2026Response, TrendPoint } from '../api/types';

/**
 * 把 2026 縣市長結果接進 `counties.json` 的歷屆趨勢（只補 `trends.mayor`）。
 *
 * 為什麼不在資料層補：`counties.json` 是立委觀測站 `/counties` 的快照，趨勢只到 2022；
 * 2026 的結果在 `election-2026.json`（中選會計票結果）。與其在 snapshot 裡改寫別人的回應，
 * 不如在讀取時接起來——單一來源、也不會因為上游哪天補了 2026 而重複一筆。
 *
 * 規則：
 * - 該縣市已經有 2026 這一筆就不動（上游之後自己補上時不會變成兩筆）。
 * - 政黨票以 `election-2026.json` 的政黨名稱加總（無黨籍已正規化成「無黨籍」，與趨勢資料一致）。
 * - `valid` 用該縣市縣市長選舉的有效票，得票率才跟歷屆同一個分母。
 */
export function withMayor2026(data: CountiesResponse, election: Election2026Response | null): CountiesResponse {
  if (!election) return data;
  const byCounty = new Map(election.mayor.counties.map((c) => [c.county, c]));
  // 全有或全無：`nationalPoints()` 是以「各縣市陣列索引相同」在加總，只要有任一縣市少一筆，
  // 全國那條線就會對到 undefined。寧可整份不補，也不要做出長度不齊的趨勢。
  if (!data.items.every((item) => byCounty.has(item.county) && item.trends?.mayor?.length)) return data;
  let patched = false;

  const items = data.items.map((item) => {
    const detail = byCounty.get(item.county);
    const points = item.trends?.mayor;
    if (!detail || !points?.length) return item;
    if (points.some((p) => p.year === 2026)) return item;

    const votes: Record<string, number> = {};
    for (const candidate of detail.candidates) {
      votes[candidate.party] = (votes[candidate.party] ?? 0) + candidate.votes;
    }
    const point: TrendPoint = {
      year: 2026,
      label: '2026',
      valid: detail.valid ?? 0,
      turnout: detail.turnout,
      votes,
    };
    patched = true;
    return { ...item, trends: { ...item.trends, mayor: [...points, point] } };
  });

  return patched ? { ...data, items } : data;
}
