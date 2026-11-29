import type { CountyElection, CountiesResponse, Election2026Response } from '../api/types';

/**
 * 把 2026 縣市長結果接成 `CountyItem.elections.mayor_2026`。
 *
 * `counties.json`（立委觀測站快照）只有 president_2024／2020、mayor_2022／2018 四場；
 * 2026 的票數在中選會計票結果（`election-2026.json`）。在 App 層接一次，下游就全部自動吃到：
 * 指標選單（`buildMetrics`）、地圖／排行／表格、比較頁的「選舉前後變化」（`buildPairs` 靠
 * `PREVIOUS` 把 mayor_2026 ← mayor_2022 配成一組），不必改上游快照、也不必在各頁各寫一次。
 *
 * 全有或全無：缺任何一個縣市就整份不接（地圖與排行會出現一堆 null，比沒有更糟）。
 */
export function withElection2026(data: CountiesResponse, election: Election2026Response | null): CountiesResponse {
  if (!election) return data;
  const byCounty = new Map(election.mayor.counties.map((c) => [c.county, c]));
  if (!data.items.every((item) => byCounty.has(item.county))) return data;
  if (data.elections.mayor_2026) return data;

  const toElection = (county: string): CountyElection => {
    const detail = byCounty.get(county)!;
    return {
      electorate: detail.electorate,
      turnout: detail.turnout,
      valid: detail.valid ?? 0,
      candidates: detail.candidates.map((c) => ({ name: c.name, party: c.party, votes: c.votes, pct: c.pct })),
      margin: detail.margin,
      margin_pct: detail.margin_pct,
    };
  };

  return {
    ...data,
    elections: {
      ...data.elections,
      mayor_2026: { label: '2026 縣市長', date: election.info.vote_date },
    },
    items: data.items.map((item) => ({
      ...item,
      elections: { ...item.elections, mayor_2026: toElection(item.county) },
    })),
  };
}
