import { useMemo, useState } from 'react';
import { buildUrl } from '../api/client';
import type { CountiesResponse, Election2026Response } from '../api/types';
import { useApi } from '../hooks/useApi';
import { num, signed } from '../lib/format';
import { partyStyle, sortParties } from '../lib/parties';
import { ChoroplethMap } from './ChoroplethMap';
import { ErrorState, LoadingState } from './DataStates';

/**
 * 縣市長 × 議員的分裂投票（2026）。
 *
 * 為什麼只做到縣市層級：縣市長是全縣市一個選區，議員是 2–6 席的小選區（SNTV），
 * 兩張票的「選區」對不起來，唯一共同的切法是同一個縣市、同一天、同一群人投票。
 * 所以這裡比較的是「同一政黨在縣市長票與議員票的得票率差」：
 * - 差為正＝議員票比縣市長票多（選民首長票投別人、議員票投它，或該黨議員候選人個人較強）
 * - 差為負＝縣市長票比議員票多（首長候選人個人票拉高、基層議員票跟不上）
 *
 * 兩張票的有效票分母不同（縣市長選舉 vs 議員選舉），得票率各自以本身的總有效票計算。
 */
export function MayorCouncilSplit({ data, county, onSelect }: { data: CountiesResponse; county: string | null; onSelect: (county: string) => void }) {
  const res = useApi<Election2026Response>(buildUrl('/election-2026'));
  const [party, setParty] = useState('民主進步黨');

  const rows = useMemo(() => {
    if (!res.data) return [];
    return res.data.mayor.counties
      .map((c) => {
        const mayorVotes = c.candidates.filter((x) => x.party === party).reduce((a, b) => a + b.votes, 0);
        const mayorPct = c.valid ? (mayorVotes / c.valid) * 100 : null;
        const council = c.council;
        const councilVotes = council ? Object.values(council.votes).reduce((a, b) => a + b, 0) : 0;
        const councilPartyVotes = council?.votes[party] ?? 0;
        const councilPct = councilVotes ? (councilPartyVotes / councilVotes) * 100 : null;
        return {
          county: c.county,
          mayorVotes,
          mayorPct,
          councilVotes: councilPartyVotes,
          councilPct,
          diff: mayorPct !== null && councilPct !== null ? councilPct - mayorPct : null,
        };
      })
      .filter((r) => r.diff !== null)
      .sort((a, b) => (b.diff ?? 0) - (a.diff ?? 0));
  }, [res.data, party]);

  if (res.phase === 'loading') return <LoadingState label="讀取縣市長與議員得票…" />;
  if (res.phase === 'error') return <ErrorState error={res.error} onRetry={res.reload} title="縣市長 × 議員" />;
  // 沒提名就沒有得票率可言：花蓮、金門、連江沒有民進黨縣長候選人，若照 0% 算，
  // 會變成「議員票比首長票多 15 個百分點」的假分裂投票。這種縣市整列排除並在下方說明。
  const missingMayor = rows.filter((r) => r.mayorVotes === 0).map((r) => r.county);
  const missingCouncil = rows.filter((r) => r.councilVotes === 0).map((r) => r.county);
  const valid = rows.filter((r) => r.mayorVotes > 0 && r.councilVotes > 0);
  if (!valid.length) return null;

  const parties = sortParties(
    new Set(
      (res.data?.mayor.counties ?? []).flatMap((c) => c.candidates.map((x) => x.party)).filter((p) => p !== '無黨籍'),
    ),
  );
  const short = partyStyle(party).short;
  // 地圖上沒提名的縣市留白（null），不要用 0 去畫
  const values = new Map(rows.map((r) => [r.county, r.mayorVotes > 0 && r.councilVotes > 0 ? r.diff : null]));
  const higher = valid.filter((r) => (r.diff ?? 0) > 0).length;
  const avg = valid.reduce((a, r) => a + (r.diff ?? 0), 0) / valid.length;
  const max = valid[0];
  const min = valid[valid.length - 1];

  return (
    <>
      <div className="stat-controls">
        <label className="stat-control">
          <span>政黨</span>
          <select value={party} onChange={(e) => setParty(e.target.value)}>
            {parties.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </label>
        <span className="muted small">
          議員票 − 縣市長票，正值＝該黨議員票比首長票多
        </span>
      </div>

      <div className="county-layout">
        <section className="panel county-map-panel">
          <ChoroplethMap
            items={data.items}
            values={values}
            scale="RdYlGn"
            diverging
            title={`2026 縣市長 × 議員・${short}得票率差（議員 − 縣市長）`}
            format={(v) => (v === null ? '無資料' : `${signed(v, 2)} 個百分點`)}
            selected={county ?? undefined}
            onSelect={onSelect}
          />
          <p className="muted small">
            平均 {signed(Number(avg.toFixed(2)), 2)} 個百分點；{num(higher)}／{num(valid.length)} 個縣市的議員票高於首長票。
            差距最大：{max.county} {signed(Number((max.diff ?? 0).toFixed(2)), 2)}、{min.county} {signed(Number((min.diff ?? 0).toFixed(2)), 2)}。
            {missingMayor.length ? `（${missingMayor.join('、')}沒有${short}縣市長候選人，未列入。）` : ''}
            {missingCouncil.length ? `（${missingCouncil.join('、')}沒有${short}議員候選人，未列入。）` : ''}
          </p>
        </section>

        <section className="panel">
          <h3>
            {short}：議員票與縣市長票的落差
          </h3>
          <div className="table-scroll">
            <table className="county-table">
              <thead>
                <tr>
                  <th scope="col">縣市</th>
                  <th scope="col" className="num">縣市長</th>
                  <th scope="col" className="num">議員</th>
                  <th scope="col" className="num">差（議員−首長）</th>
                  <th scope="col" className="num">首長票</th>
                  <th scope="col" className="num">議員票</th>
                </tr>
              </thead>
              <tbody>
                {valid.map((r) => (
                  <tr key={r.county} aria-current={county === r.county ? 'true' : undefined}>
                    <td>
                      <button type="button" className="link-button" onClick={() => onSelect(r.county)}>
                        {r.county}
                      </button>
                    </td>
                    <td className="num">{r.mayorPct === null ? '—' : `${num(r.mayorPct, 2)}%`}</td>
                    <td className="num">{r.councilPct === null ? '—' : `${num(r.councilPct, 2)}%`}</td>
                    <td className="num">{r.diff === null ? '—' : signed(Number(r.diff.toFixed(2)), 2)}</td>
                    <td className="num">{num(r.mayorVotes)}</td>
                    <td className="num">{num(r.councilVotes)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="muted small">
            縣市長是全縣市單一選區、議員是 2–6 席的小選區，兩張票的分母不同（各自的選舉有效票），
            所以這個差同時包含「分裂投票」與「選制效果」；要判斷個人票，還要對照同一縣市的候選人得票。
          </p>
        </section>
      </div>
    </>
  );
}
