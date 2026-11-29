#!/usr/bin/env node
/**
 * 產生 2026 九合一（縣市長＋議員）的快照：`public/data/election-2026.json`。
 *
 * 資料來源是中央選舉委員會的計票結果（透過 kaivote.com 的機器可讀轉存，與本站其他選舉資料同一套來源血統）：
 * - 今年：https://kaivote.com/api/results（stage=final 之後即為全部開票完成的數字）
 * - 上屆：https://kaivote.com/data/mayor-2022.json（各縣市長完整結果，用來算同黨增減與翻轉）
 *
 * 用法：
 *   node scripts/election-2026.mjs          # 抓線上最新結果並寫檔
 *   node scripts/election-2026.mjs --check  # 只印摘要，不寫檔
 *
 * 設計原則（與 county-stats.mjs 相同）：
 * - 抓不到、或結果不是 final 階段，**不要覆寫舊檔**（寧可畫面停在舊資料，也不要寫一份殘缺的）。
 * - 檔案裡保留 meta.generated_at / fetched_at，讓前端的資料新鮮度元件可以判斷。
 */
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, '..', 'public', 'data', 'election-2026.json');
const RESULTS = process.env.RESULTS_URL ?? 'https://kaivote.com/api/results';
const PREVIOUS = process.env.PREVIOUS_URL ?? 'https://kaivote.com/data/mayor-2022.json';
/** 上一屆（2022）各縣市議員：用來算席次與得票的增減 */
const COUNCIL_2022 = process.env.COUNCIL_2022_URL ?? 'https://kaivote.com/data/council-2022';
const CHECK_ONLY = process.argv.includes('--check');

/** 中選會原文的無黨籍寫法很長，站上（parties.ts）用的是「無黨籍」 */
const UNALIGNED = '無黨籍及未經政黨推薦';
const partyName = (p) => (p === UNALIGNED ? '無黨籍' : p);

async function getJson(url, attempts = 3) {
  let lastError;
  for (let i = 0; i < attempts; i += 1) {
    try {
      const response = await fetch(url, { headers: { 'user-agent': 'tw-county-map/1.0 (+https://cormort.github.io/tw-county-map/)' } });
      if (!response.ok) throw new Error(`${url} → HTTP ${response.status}`);
      return await response.json();
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError;
}

const pct = (votes, valid) => (valid > 0 ? Number(((votes / valid) * 100).toFixed(2)) : 0);
const countyName = (title) => title.split(' ')[0];
const sum = (record) => Object.values(record).reduce((a, b) => a + b, 0);

function addTo(record, key, value) {
  if (!value) return;
  record[key] = (record[key] ?? 0) + value;
}

function sortSeats(record) {
  return Object.fromEntries(Object.entries(record).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh-Hant')));
}

const now = new Date();
const [current, previousRaw] = await Promise.all([getJson(RESULTS), getJson(PREVIOUS)]);

if (current.stage !== 'final') {
  throw new Error(`計票還沒完成（stage=${current.stage}），不覆寫既有資料`);
}
if (!current.mayors || !current.council) throw new Error('回應缺少 mayors / council');

/* ---------- 上屆（2022）對照 ---------- */
const prevByCode = new Map();
for (const county of previousRaw.counties ?? []) {
  const candidates = (county.candidates ?? [])
    .map((c) => ({ name: c.name, party: partyName(c.party), votes: c.votes, pct: c.pct, elected: Boolean(c.elected) }))
    .sort((a, b) => b.votes - a.votes);
  const [first, second] = candidates;
  prevByCode.set(county.code, {
    year: Number(previousRaw.voteDate?.slice(0, 4)) || 2022,
    winner: first?.name ?? null,
    winner_party: first?.party ?? null,
    margin: first && second ? first.votes - second.votes : null,
    margin_pct: first && second ? Number((first.pct - second.pct).toFixed(2)) : null,
    candidates,
  });
}

/* ---------- 議員：以選區為單位加總（當選註記由中選會給，含婦女保障名額的結果） ---------- */
const councilByCode = new Map();
const councilNationalSeats = {};
const councilNationalVotes = {};
const councilNationalSeats2022 = {};
const councilNationalVotes2022 = {};
let councilSeatsTotal = 0;
let councilSeats2022Total = 0;

/** 2022 各縣市議員（抓不到就 null，那一縣市就不做增減比較） */
const council2022 = new Map();
await Promise.all(
  Object.keys(current.council).map(async (code) => {
    try {
      council2022.set(code, await getJson(`${COUNCIL_2022}/${code}.json`, 2));
    } catch {
      council2022.set(code, null);
    }
  }),
);

for (const [code, districts] of Object.entries(current.council)) {
  const seats = {};
  const votes = {};
  const seats2022 = {};
  const votes2022 = {};
  let total = 0;
  let womenSeats = 0;
  for (const district of Object.values(districts)) {
    total += district.seats ?? 0;
    womenSeats += district.womenSeats ?? 0;
    for (const c of district.candidates ?? []) {
      addTo(votes, partyName(c.party), c.votes ?? 0);
      if (c.elected) addTo(seats, partyName(c.party), 1);
    }
  }
  const prev = council2022.get(code);
  let prevTotal = 0;
  if (prev) {
    prevTotal = prev.seats ?? 0;
    for (const district of prev.districts ?? []) {
      for (const c of district.candidates ?? []) {
        addTo(votes2022, partyName(c.party), c.votes ?? 0);
        if (c.elected) addTo(seats2022, partyName(c.party), 1);
      }
    }
  }
  councilSeatsTotal += total;
  councilSeats2022Total += prevTotal;
  for (const [party, n] of Object.entries(seats)) addTo(councilNationalSeats, party, n);
  for (const [party, n] of Object.entries(votes)) addTo(councilNationalVotes, party, n);
  for (const [party, n] of Object.entries(seats2022)) addTo(councilNationalSeats2022, party, n);
  for (const [party, n] of Object.entries(votes2022)) addTo(councilNationalVotes2022, party, n);
  councilByCode.set(code, {
    total_seats: total,
    districts: Object.keys(districts).length,
    women_seats: womenSeats,
    seats,
    votes,
    previous: prev ? { year: prev.year ?? 2022, total_seats: prevTotal, seats: seats2022, votes: votes2022 } : null,
  });
}

/* ---------- 縣市長 ---------- */
const mayorSeats = {};
const counties = [];
let mayorValid = 0;
let mayorCast = 0;
let mayorElectorate = 0;

for (const [code, entry] of Object.entries(current.mayors)) {
  const candidates = (entry.candidates ?? [])
    .map((c) => ({ name: c.name, party: partyName(c.party), votes: c.votes ?? 0, pct: pct(c.votes ?? 0, entry.turnout?.valid ?? 0), elected: Boolean(c.elected) }))
    .sort((a, b) => b.votes - a.votes);
  const turnout = entry.turnout ?? {};
  const [first, second] = candidates;
  const previous = prevByCode.get(code) ?? null;
  const council = councilByCode.get(code) ?? null;

  mayorValid += turnout.valid ?? 0;
  mayorCast += turnout.cast ?? 0;
  mayorElectorate += turnout.electors ?? 0;
  if (first) addTo(mayorSeats, first.party, 1);

  counties.push({
    county: countyName(entry.title),
    code,
    winner: first ? { name: first.name, party: first.party, votes: first.votes, pct: first.pct } : null,
    runner_up: second ? { name: second.name, party: second.party, votes: second.votes, pct: second.pct } : null,
    margin: first && second ? first.votes - second.votes : null,
    margin_pct: first && second ? Number((first.pct - second.pct).toFixed(2)) : null,
    electorate: turnout.electors ?? null,
    cast: turnout.cast ?? null,
    valid: turnout.valid ?? null,
    invalid: turnout.invalid ?? null,
    turnout: turnout.electors ? Number(((turnout.cast / turnout.electors) * 100).toFixed(2)) : null,
    candidates,
    previous,
    // 只看「換人又換黨」才算翻轉；同一個人換黨籍登記（苗栗鍾東錦、新竹市高虹安）另記，
    // 否則會把「無黨籍→國民黨」誤算成政黨輪替。
    flipped: Boolean(first && previous?.winner && first.name !== previous.winner && first.party !== previous.winner_party),
    party_switch: Boolean(first && previous?.winner && first.name === previous.winner && first.party !== previous.winner_party),
    council,
  });
}

counties.sort((a, b) => a.county.localeCompare(b.county, 'zh-Hant'));

/* ---------- 公投第 22 案 ---------- */
const ref = current.referendums?.['22'];
const referendum = ref
  ? {
      case_no: 22,
      title: '你是否支持政府使用「核電」振興經濟，以廢除「非核家園」的能源政策？',
      agree: ref.agree ?? 0,
      disagree: ref.disagree ?? 0,
      valid: ref.valid ?? 0,
      electorate: ref.electors ?? null,
      turnout: ref.electors ? Number(((ref.cast / ref.electors) * 100).toFixed(2)) : null,
      // 公投法第 29 條：同意 > 不同意，且同意達投票權人總數 1/4
      threshold: ref.electors ? Math.ceil(ref.electors / 4) : null,
      passed: (ref.agree ?? 0) > (ref.disagree ?? 0) && ref.electors ? (ref.agree ?? 0) >= ref.electors / 4 : false,
    }
  : null;

/**
 * 無黨籍候選人的實質歸屬。
 *
 * 中選會的登記黨籍只有「無黨籍」一個桶，但 2026 這 55 萬票裡有三種完全不同的東西：
 * 民眾黨籍以無黨籍登記（高虹安）、國民黨禮讓或藍營出身（吳品叡、魏嘉賢、張峻、李文良、葉竹林）、
 * 民進黨退黨參選（邱建富）。把它們當成同一個「中立陣營」會把藍綠占比算錯。
 * 判定依據逐筆寫在 basis，方便日後被追問時回查新聞；票數與席次仍以登記黨籍為準。
 */
const INDEPENDENT_ALIGNMENT = {
  高虹安: ['白營', '民眾黨籍，本屆以無黨籍登記競選連任（聯合報 11/28）'],
  邱建富: ['綠營分裂', '前民進黨彰化市長，6/9 退黨後以無黨籍參選（中央社 6/9）'],
  吳品叡: ['泛藍', '國民黨不提名、以「在野大聯盟」禮讓，藍白主席站台輔選（中央社 5/26、自由 11/29）'],
  魏嘉賢: ['泛藍', '花蓮泛藍三強之一（中時 11/28）'],
  張峻: ['泛藍', '花蓮泛藍三強之一，反傅崐萁（中時 11/28）'],
  李文良: ['泛藍', '前金門副縣長、藍營出身（自由時報）'],
  葉竹林: ['泛藍', '退出國民黨的深藍人士（中時 11/29）'],
};
const independents = mayor.counties
  .flatMap((c) =>
    c.candidates
      .filter((x) => x.party === '無黨籍' && x.votes >= 5000)
      .map((x) => {
        const [alignment, basis] = INDEPENDENT_ALIGNMENT[x.name] ?? ['未判定', ''];
        return { county: c.county, name: x.name, votes: x.votes, pct: round(x.pct, 2), elected: Boolean(x.elected), alignment, basis };
      }),
  )
  .sort((a, b) => b.votes - a.votes);

const body = {
  meta: {
    generated_at: now.toISOString(),
    fetched_at: current.generatedAt ?? now.toISOString(),
    stale: false,
    source: {
      name: '中央選舉委員會計票結果（kaivote.com 機器可讀轉存）',
      url: 'https://vote.cec.gov.tw/2026-local/zh-TW/',
      license: '政府資料開放授權條款第 1 版',
    },
  },
  info: {
    name: '115 年地方公職人員選舉（九合一）',
    vote_date: current.voteDate ?? '2026-11-28',
    counted_at: current.generatedAt ?? null,
    note: '票數為中選會計票結果（2026-11-29 00:10 完成全部開票）；當選人名單依中選會 2026-12-02 審定公告。雲林縣、花蓮縣已聲請重新計票。',
    council_note: '議員席次取自中選會各選舉區當選註記（已含婦女保障名額）；全台 919 席，與中選會公布之藍 344／綠 309／民眾黨 34 一致。',
  },
  mayor: {
    independents,
    alignment_note: '無黨籍候選人的實質歸屬是媒體報導與候選人背景的判定，不是中選會登記資料；票數與席次仍以登記黨籍為準。',
    national: {
      seats: sortSeats(mayorSeats),
      seat_total: sum(mayorSeats),
      electorate: mayorElectorate,
      cast: mayorCast,
      valid: mayorValid,
      turnout: mayorElectorate ? Number(((mayorCast / mayorElectorate) * 100).toFixed(2)) : null,
      flipped: counties.filter((c) => c.flipped).map((c) => c.county),
      flipped_to: counties
        .filter((c) => c.flipped && c.winner)
        .reduce((acc, c) => {
          (acc[c.winner.party] ??= []).push(c.county);
          return acc;
        }, {}),
      party_switch: counties.filter((c) => c.party_switch).map((c) => c.county),
    },
    counties,
  },
  council: {
    national: {
      total_seats: councilSeatsTotal,
      seats: sortSeats(councilNationalSeats),
      votes: sortSeats(councilNationalVotes),
      previous: councilSeats2022Total
        ? { year: 2022, total_seats: councilSeats2022Total, seats: sortSeats(councilNationalSeats2022), votes: sortSeats(councilNationalVotes2022) }
        : null,
    },
    counties: [...councilByCode.entries()].map(([code, v]) => ({ code, ...v })),
  },
  referendum,
};

const json = JSON.stringify(body);
if (CHECK_ONLY) {
  console.log(`縣市長 ${body.mayor.national.seat_total} 席：${JSON.stringify(body.mayor.national.seats)}`);
  console.log(`翻轉：${body.mayor.national.flipped.join('、') || '無'}｜${JSON.stringify(body.mayor.national.flipped_to)}`);
  console.log(`同人換黨籍登記：${body.mayor.national.party_switch.join('、') || '無'}`);
  console.log(`議員 ${councilSeatsTotal} 席：${JSON.stringify(body.council.national.seats)}`);
  console.log(`議員 2022 對照：${JSON.stringify(body.council.national.previous?.seats ?? null)}（總 ${body.council.national.previous?.total_seats ?? '—'} 席）`);
  console.log(`無黨籍≥5,000 票 ${body.mayor.independents.length} 筆：${JSON.stringify(body.mayor.independents.reduce((a, r) => (a[r.alignment] = (a[r.alignment] ?? 0) + r.votes, a), {}))}`);
  console.log(`婦女保障名額合計：${body.council.counties.reduce((a, c) => a + (c.women_seats ?? 0), 0)} 席`);
  console.log(`公投：同意 ${body.referendum?.agree?.toLocaleString()} / 不同意 ${body.referendum?.disagree?.toLocaleString()}，通過=${body.referendum?.passed}`);
  console.log(`（${(json.length / 1024).toFixed(1)} KB，未寫檔）`);
} else {
  await writeFile(OUT, json);
  console.log(`寫出 ${OUT}（${(json.length / 1024).toFixed(1)} KB）`);
  console.log(`縣市長 ${body.mayor.national.seat_total} 席：${JSON.stringify(body.mayor.national.seats)}`);
  console.log(`議員 ${councilSeatsTotal} 席：${JSON.stringify(body.council.national.seats)}`);
}
