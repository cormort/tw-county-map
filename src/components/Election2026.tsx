import { buildUrl } from '../api/client';
import type { CountiesResponse, Election2026County, Election2026Response } from '../api/types';
import { ChoroplethMap } from './ChoroplethMap';
import { ErrorState, LoadingState } from './DataStates';
import { PartyTag } from './PartyTag';
import { useApi } from '../hooks/useApi';
import { num, numOrDash, signed } from '../lib/format';
import { partyStyle, sortParties } from '../lib/parties';

/**
 * 2026 九合一（縣市長、議員、公投第 22 案）。
 *
 * 資料是 `public/data/election-2026.json`，由 `scripts/election-2026.mjs` 產生；
 * 票數來自中選會計票結果（經 kaivote 的機器可讀轉存），當選註記已含婦女保障名額。
 * 與其他選舉分頁的差別：這裡是**單一場選舉的完整結果**，不是歷屆趨勢，
 * 所以刻意獨立成一塊，不去動 /counties 的 elections 結構。
 */

const countyShare = (council: Election2026County['council']) => {
  if (!council) return 0;
  return Object.values(council.votes).reduce((a, b) => a + b, 0);
};

const pctOf = (part: number, whole: number) => (whole > 0 ? (part / whole) * 100 : null);

/** 政黨席次／得票表：只列有席次或有 1% 以上得票的政黨，其餘併成一行說明 */
function PartyTable({ seats, votes, seatLabel = '席次' }: { seats: Record<string, number>; votes: Record<string, number>; seatLabel?: string }) {
  const totalSeats = Object.values(seats).reduce((a, b) => a + b, 0);
  const totalVotes = Object.values(votes).reduce((a, b) => a + b, 0);
  // 席次多→少排（同席次比得票），比依政黨色序排更符合「看誰是最大黨」的直覺
  const names = sortParties(new Set([...Object.keys(seats), ...Object.keys(votes)])).sort(
    (a, b) => (seats[b] ?? 0) - (seats[a] ?? 0) || (votes[b] ?? 0) - (votes[a] ?? 0),
  );
  const shown = names.filter((p) => (seats[p] ?? 0) > 0 || (pctOf(votes[p] ?? 0, totalVotes) ?? 0) >= 1);
  const hidden = names.length - shown.length;
  const max = Math.max(1, ...Object.values(seats));
  return (
    <>
      <div className="table-scroll">
        <table className="county-table">
          <thead>
            <tr>
              <th scope="col">政黨</th>
              <th scope="col" className="num">{seatLabel}</th>
              <th scope="col" className="num">得票數</th>
              <th scope="col" className="num">得票率</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((p) => (
              <tr key={p}>
                <th scope="row">
                  <span className="seat-bar" style={{ width: `${((seats[p] ?? 0) / max) * 100}%` }} aria-hidden="true" />
                  {partyStyle(p).short}
                </th>
                <td className="num">{num(seats[p] ?? 0)}</td>
                <td className="num">{numOrDash(votes[p] ?? null)}</td>
                <td className="num">{numOrDash(pctOf(votes[p] ?? 0, totalVotes), 2)}%</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">合計</th>
              <td className="num">{num(totalSeats)}</td>
              <td className="num">{num(totalVotes)}</td>
              <td className="num">100.00%</td>
            </tr>
          </tfoot>
        </table>
      </div>
      {hidden > 0 ? <p className="muted small">另有 {num(hidden)} 個政黨席次為 0、得票率未達 1%，未列出。</p> : null}
    </>
  );
}

export function Election2026({ data, county, onSelect }: { data: CountiesResponse; county: string | null; onSelect: (county: string) => void }) {
  const res = useApi<Election2026Response>(buildUrl('/election-2026'));

  if (res.phase === 'loading') return <LoadingState label="讀取 2026 九合一結果…" />;
  if (res.phase === 'error') return <ErrorState error={res.error} onRetry={res.reload} title="2026 九合一" />;
  if (!res.data) return null;

  const election = res.data;
  const detail = county ? election.mayor.counties.find((c) => c.county === county) ?? null : null;

  if (county && !detail) {
    return (
      <section className="panel">
        <h2>{county}：沒有 2026 選舉資料</h2>
        <p className="muted">這份資料涵蓋 22 個縣市；若剛更新過仍看不到，請重新整理。</p>
      </section>
    );
  }

  return detail ? (
    <County2026 detail={detail} info={election.info} />
  ) : (
    <National2026 election={election} data={data} onSelect={onSelect} />
  );
}

function National2026({ election, data, onSelect }: { election: Election2026Response; data: CountiesResponse; onSelect: (county: string) => void }) {
  const { mayor, council, referendum, info } = election;
  const byCounty = new Map(mayor.counties.map((c) => [c.county, c]));
  const winnerOf = (county: string) => byCounty.get(county)?.winner ?? null;
  const flipEntries = Object.entries(mayor.national.flipped_to).sort((a, b) => b[1].length - a[1].length);

  return (
    <div className="view-stack">
      <section className="panel">
        <ChoroplethMap
          items={data.items}
          values={new Map(data.items.map((c) => [c.county, winnerOf(c.county)?.pct ?? null]))}
          scale="Blues"
          title={`${info.name}・縣市長當選人（${info.vote_date}）`}
          format={(v) => (v === null ? '—' : `${num(v, 2)}%`)}
          onSelect={onSelect}
          colorOf={(county) => {
            const w = winnerOf(county);
            return w ? partyStyle(w.party).color : null;
          }}
          formatCounty={(county) => {
            const w = winnerOf(county);
            if (!w) return `${county}：無資料`;
            const c = byCounty.get(county);
            return `${county}：${w.name}（${partyStyle(w.party).short} ${w.pct.toFixed(2)}%）${c?.flipped ? '・翻轉' : ''}`;
          }}
          legendItems={Object.entries(mayor.national.seats)
            .sort((a, b) => b[1] - a[1])
            .map(([p, n]) => ({ label: `${partyStyle(p).short} ${n}`, color: partyStyle(p).color }))}
        />
        <p className="muted small">{info.note}</p>
      </section>

      <div className="stat-row">
        <div className="stat-tile">
          <b className="stat-value">{num(mayor.national.seat_total)}</b>
          <span className="stat-label">
            縣市長席次（
            {Object.entries(mayor.national.seats)
              .map(([p, n]) => `${partyStyle(p).short} ${n}`)
              .join('、')}
            ）
          </span>
        </div>
        <div className="stat-tile">
          <b className="stat-value">{num(council.national.total_seats)}</b>
          <span className="stat-label">
            議員席次（
            {Object.entries(council.national.seats)
              .filter(([, n]) => n >= 10)
              .map(([p, n]) => `${partyStyle(p).short} ${n}`)
              .join('、')}
            ）
          </span>
        </div>
        <div className="stat-tile">
          <b className="stat-value">{numOrDash(mayor.national.turnout, 2)}%</b>
          <span className="stat-label">縣市長投票率（已投 {num(mayor.national.cast)} 票）</span>
        </div>
        <div className="stat-tile">
          <b className="stat-value">{referendum ? (referendum.passed ? '通過' : '不通過') : '—'}</b>
          <span className="stat-label">
            公投第 {referendum?.case_no ?? 22} 案
            {referendum ? `（同意 ${num(referendum.agree)}／不同意 ${num(referendum.disagree)}）` : ''}
          </span>
        </div>
      </div>

      <section className="panel">
        <h2>與 2022 相比：翻轉 {num(mayor.national.flipped.length)} 個縣市</h2>
        <div className="table-scroll">
          <table className="county-table">
            <thead>
              <tr>
                <th scope="col">政黨</th>
                <th scope="col" className="num">拿下席次</th>
                <th scope="col">縣市</th>
              </tr>
            </thead>
            <tbody>
              {flipEntries.map(([party, counties]) => (
                <tr key={party}>
                  <th scope="row">
                    <PartyTag party={party} />
                  </th>
                  <td className="num">{num(counties.length)}</td>
                  <td>{counties.join('、')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {mayor.national.party_switch.length ? (
          <p className="muted small">
            另有 {mayor.national.party_switch.join('、')}：同一位當選人這次以不同黨籍登記（不是政黨輪替），所以不計入翻轉。
          </p>
        ) : null}
        <p className="muted small">翻轉＝當選人與政黨都換人。點地圖任一縣市可看該縣市完整得票與議員席次。</p>
      </section>

      <section className="panel">
        <h2>議員選舉（全台 {num(council.national.total_seats)} 席）</h2>
        <PartyTable seats={council.national.seats} votes={council.national.votes} />
        <p className="muted small">{info.council_note}</p>
      </section>

      {referendum ? (
        <section className="panel">
          <h2>全國性公民投票第 {referendum.case_no} 案</h2>
          <p>
            <b>{referendum.title}</b>
          </p>
          <p className="county-margin">
            同意 <b>{num(referendum.agree)}</b> 票 ／ 不同意 <b>{num(referendum.disagree)}</b> 票
            {referendum.threshold !== null ? `｜通過門檻 ${num(referendum.threshold)} 票（同意票需多於不同意，且達投票權人 1/4）` : ''}
          </p>
          <p className="muted small">
            投票率 {numOrDash(referendum.turnout, 2)}%、有效票 {num(referendum.valid)} 票
            {referendum.threshold !== null ? `，同意票超出門檻 ${num(referendum.agree - referendum.threshold)} 票` : ''}。
          </p>
        </section>
      ) : null}
    </div>
  );
}

function County2026({ detail, info }: { detail: Election2026County; info: Election2026Response['info'] }) {
  const { winner, runner_up: runner, previous, council } = detail;
  const councilVotes = countyShare(council);
  return (
    <div className="election-results">
      <section className="panel county-election">
        <h2>
          {detail.county.replace(/[市縣]$/, '')}
          {detail.county.endsWith('市') ? '市長' : '縣長'}（{info.vote_date}）
          {detail.flipped ? '・翻轉' : ''}
          {detail.party_switch ? '・同人換黨籍登記' : ''}
        </h2>
        <p className="muted">
          {detail.turnout !== null ? `投票率 ${num(detail.turnout, 2)}%・` : ''}
          有效票 {num(detail.valid ?? 0)}
          {detail.electorate !== null ? `・選舉人 ${num(detail.electorate)}` : ''}
          {detail.invalid !== null ? `・無效票 ${num(detail.invalid)}` : ''}
        </p>
        {winner && runner ? (
          <p className="county-margin">
            <b>{winner.name}</b> 領先 <b>{runner.name}</b> {num(detail.margin ?? 0)} 票（{num(detail.margin_pct ?? 0, 2)} 個百分點）
          </p>
        ) : null}
        <div className="table-scroll">
          <table className="county-table">
            <thead>
              <tr>
                <th scope="col">候選人</th>
                <th scope="col">政黨</th>
                <th scope="col" className="num">得票數</th>
                <th scope="col" className="num">得票率</th>
                <th scope="col" className="num">{previous ? `${previous.year} 同黨得票` : '上屆'}</th>
                <th scope="col" className="num">增減</th>
              </tr>
            </thead>
            <tbody>
              {detail.candidates.map((c) => {
                const prevVotes = previous?.candidates.filter((p) => p.party === c.party && c.party !== '無黨籍').reduce((a, b) => a + b.votes, 0) ?? null;
                const samePerson = previous?.candidates.find((p) => p.name === c.name);
                const baseline = samePerson?.votes ?? prevVotes;
                return (
                  <tr key={c.name}>
                    <td>
                      {c.name}
                      {c.elected ? ' ◎' : ''}
                    </td>
                    <td>
                      <PartyTag party={c.party} />
                    </td>
                    <td className="num">{num(c.votes)}</td>
                    <td className="num">{num(c.pct, 2)}%</td>
                    <td className="num">{baseline === null || baseline === 0 ? '—' : num(baseline)}</td>
                    <td className="num">{baseline ? signed(c.votes - baseline) : '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {previous ? (
          <details className="county-previous">
            <summary>{previous.year} 完整結果（{previous.winner ?? '—'} 當選）</summary>
            <ul>
              {previous.candidates.map((c) => (
                <li key={c.name}>
                  {c.name} <PartyTag party={c.party} /> {num(c.votes)} 票（{num(c.pct, 2)}%）
                </li>
              ))}
            </ul>
          </details>
        ) : null}
      </section>

      {council ? (
        <section className="panel">
          <h2>
            {detail.county}議員（{num(council.total_seats)} 席・{num(council.districts)} 個選舉區）
          </h2>
          <PartyTable seats={council.seats} votes={council.votes} />
          <p className="muted small">
            席次取自中選會各選舉區當選註記（含婦女保障名額）；得票率分母是該縣市議員選舉有效票合計 {num(councilVotes)} 票。
            議員選舉與縣市長選舉同日舉行，兩者分母不同，得票率不可直接互相比較。
          </p>
        </section>
      ) : (
        <section className="panel">
          <h2>議員</h2>
          <p className="muted">這份資料沒有 {detail.county} 的議員結果。</p>
        </section>
      )}
    </div>
  );
}
