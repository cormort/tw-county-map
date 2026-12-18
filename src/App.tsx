import { useEffect, useMemo, useState } from 'react';
import { Building2, GitCompareArrows, LayoutDashboard, MapIcon, MapPin, Moon, Star, Sun, Users, Vote } from 'lucide-react';
import { buildUrl } from './api/client';
import type { CountiesResponse, CountyStatsResponse, Election2026Response } from './api/types';
import { CountyOptions, NATIONAL, REGIONS } from './components/CountyOptions';
import { EmptyState, ErrorState, LoadingState } from './components/DataStates';
import { useApi } from './hooks/useApi';
import { useParam } from './hooks/useParam';
import { mergeStats } from './lib/customData';
import { withElection2026 } from './lib/election2026Data';
import { buildMetrics, resolveCounty } from './lib/metrics';
import { DataFreshness } from './components/DataFreshness';
import { Sources } from './components/Sources';
import { MapView } from './views/MapView';
import { OverviewView } from './views/OverviewView';
import { CompareView } from './views/CompareView';
import { ElectionsView } from './views/ElectionsView';
import { PopulationView } from './views/PopulationView';
import type { View, ViewContext } from './views/shared';
import { RegionContext, RegionFirstContext } from './lib/regionZoom';
import { MINISTRIES, MinistryContext, ministryOf } from './lib/ministries';

/** 「我的縣市」存在瀏覽器裡：縣市首長每次進來直接看到自己的縣市，不用再選一次 */
const HOME_KEY = 'tw-county-map:home';
const THEME_KEY = 'tw-county-map:theme';
const ALL_COUNTIES = REGIONS.flatMap((r) => r.counties);

function readTheme(): 'light' | 'dark' {
  try {
    const attr = document.documentElement.getAttribute('data-theme');
    if (attr === 'dark' || attr === 'light') return attr;
    const saved = window.localStorage.getItem(THEME_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    /* ignore */
  }
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function readHome(): string | null {
  try {
    const v = window.localStorage.getItem(HOME_KEY);
    return v && ALL_COUNTIES.includes(v) ? v : null;
  } catch {
    return null; // 隱私模式等環境下 localStorage 可能丟例外
  }
}

/** 依「要做的事」分頁：地圖探索指標、總覽看一個縣市（或全國）、比較、選舉、人口與鄉鎮 */
const VIEWS: { key: View; label: string; icon: typeof MapIcon }[] = [
  { key: 'map', label: '地圖', icon: MapIcon },
  { key: 'overview', label: '總覽', icon: LayoutDashboard },
  { key: 'compare', label: '比較', icon: GitCompareArrows },
  { key: 'elections', label: '選舉', icon: Vote },
  { key: 'population', label: '人口與鄉鎮', icon: Users },
];

/**
 * 只有一頁，分頁與所有檢視狀態都在網址上（可分享）。
 * 視角（全國／某縣市）是全站唯一的縣市狀態，放在 header，所有分頁共用。
 */
export function App() {
  const [snapshotAt, setSnapshotAt] = useState<string>('');
  const [theme, setTheme] = useState<'light' | 'dark'>(readTheme);
  const [home, setHome] = useState<string | null>(readHome);

  const toggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    document.documentElement.setAttribute('data-theme', next);
    try {
      window.localStorage.setItem(THEME_KEY, next);
    } catch {
      /* ignore */
    }
  };
  const [scope, setScope] = useParam<string>('county', home || NATIONAL);
  const [view, setView] = useParam<View>('view', 'map', VIEWS.map((v) => v.key));
  // 視角選北／中／南／東／外島＝看全國，但各地圖下方改放大那個分區；選了縣市就放大它所在的分區
  const [regionParam, setRegionParam] = useParam<string>('region', '', REGIONS.map((r) => r.name));
  const region = REGIONS.find((r) => r.counties.includes(scope))?.name ?? (scope === NATIONAL && regionParam ? regionParam : '北部');
  const scopeValue = scope === NATIONAL && regionParam ? regionParam : scope;
  const changeScope = (value: string) => {
    if (REGIONS.some((r) => r.name === value)) {
      setScope(NATIONAL);
      setRegionParam(value);
    } else {
      setRegionParam('');
      setScope(value);
    }
  };

  // 部會預設檢視：換部會時把地圖指標換成該部會的第一個，並重掛分頁讓它們重讀網址
  const [ministryName, setMinistryName] = useParam<string>('ministry', '', MINISTRIES.map((m) => m.name));
  const ministry = ministryOf(ministryName);
  const changeMinistry = (name: string) => {
    const next = ministryOf(name);
    const params = new URLSearchParams(window.location.search);
    if (next) params.set('metric', next.keys[0]);
    window.history.replaceState(null, '', `${window.location.pathname}?${params}`);
    setMinistryName(name);
  };

  const res = useApi<CountiesResponse>(buildUrl('/counties'));
  // 2026 縣市長：接成 elections.mayor_2026，指標選單、比較頁的「選舉前後變化」自動多一組
  const election2026 = useApi<Election2026Response>(buildUrl('/election-2026'));
  const counties = useMemo(() => (res.data ? withElection2026(res.data, election2026.data) : null), [res.data, election2026.data]);
  // 醫療、房價、農地：沒有這個檔就只是少幾個指標，不擋整頁
  const stats = useApi<CountyStatsResponse>(buildUrl('/county-stats'));
  // 使用者手動載入的資料（CustomData），跟 county-stats.json 合併成同一份
  const [custom, setCustom] = useState<CountyStatsResponse[]>([]);
  const allStats = useMemo(() => mergeStats([stats.data, ...custom]), [stats.data, custom]);
  const metrics = useMemo(() => (counties ? buildMetrics(counties, allStats) : []), [counties, allStats]);

  useEffect(() => {
    fetch(`${import.meta.env.BASE_URL}data/_snapshot.json`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setSnapshotAt(d?.generated_at ? new Date(d.generated_at).toLocaleString('zh-TW', { hour12: false }) : ''))
      .catch(() => setSnapshotAt(''));
  }, []);

  const isHome = scope !== NATIONAL && scope === home;
  const toggleHome = () => {
    const next = isHome ? null : scope;
    try {
      if (next) window.localStorage.setItem(HOME_KEY, next);
      else window.localStorage.removeItem(HOME_KEY);
    } catch {
      /* 存不了就只在這次瀏覽有效 */
    }
    setHome(next);
  };

  // 換分頁時清掉上一個分頁的子分頁，新分頁掛載時讀到的是乾淨的網址
  const goView = (next: View, sub?: string) => {
    const params = new URLSearchParams(window.location.search);
    params.delete('sub');
    if (sub) params.set('sub', sub);
    const qs = params.toString();
    window.history.replaceState(null, '', `${window.location.pathname}${qs ? `?${qs}` : ''}`);
    setView(next);
    window.scrollTo({ top: 0 });
  };

  const body = (() => {
    if (res.phase === 'error') return <ErrorState title="無法取得縣市資料（counties.json）" error={res.error} onRetry={res.reload} />;
    if (res.phase === 'loading' && !res.data) return <LoadingState label="載入縣市資料…" />;
    if (!counties || !counties.items.length) return <EmptyState message="目前沒有縣市資料" hint="資料是靜態快照（scripts/snapshot.mjs），請確認 public/data/ 有產生。" />;
    const current = scope === NATIONAL ? null : resolveCounty(counties.items, scope);
    if (scope !== NATIONAL && !current) {
      return <EmptyState message={`找不到縣市「${scope}」`} hint="網址上的 ?county= 可能不是縣市名稱（不分區與原住民沒有縣市頁）。可以從上方「視角」重新選擇。" />;
    }
    const ctx: ViewContext = { data: counties, metrics, scope, current, onSelect: setScope, goView };
    switch (view) {
      case 'overview': return <OverviewView {...ctx} />;
      case 'compare': return <CompareView {...ctx} />;
      case 'elections': return <ElectionsView {...ctx} />;
      case 'population': return <PopulationView {...ctx} />;
      default:
        return (
          <MapView
            {...ctx}
            custom={{
              loaded: custom.reduce((n, s) => n + s.fields.length, 0),
              // 同一個檔名再載一次＝取代
              onLoad: (s) => setCustom((list) => [...list.filter((x) => x.fields[0]?.source !== s.fields[0].source), s]),
              onClear: () => setCustom([]),
            }}
          />
        );
    }
  })();

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="app-header-inner">
          <div className="app-brand">
            <span className="brand-seal" aria-hidden="true">臺</span>
            <div className="brand-text">
              <div className="brand-title-row">
                <h1 className="app-title">台灣縣市地圖</h1>
                {snapshotAt ? <span className="app-snapshot">快照 {snapshotAt}</span> : null}
              </div>
              <span className="brand-subtitle">Taiwan Statistical Atlas · 22 Counties &amp; Cities</span>
            </div>
          </div>
          <div className="scope-bar" role="group" aria-label="視角與檢視設定">
            <label className={`scope-select${scopeValue !== NATIONAL ? ' is-active' : ''}`}>
              <MapPin aria-hidden="true" />
              <span>視角</span>
              <select id="scope-select" value={scopeValue} onChange={(event) => changeScope(event.target.value)}>
                <option value={NATIONAL}>{NATIONAL}</option>
                <optgroup label="分區">
                  {REGIONS.map((r) => <option key={r.name} value={r.name}>{r.name}</option>)}
                </optgroup>
                <CountyOptions counties={ALL_COUNTIES} />
              </select>
            </label>
            {scope !== NATIONAL ? (
              <button type="button" id="scope-home" className="scope-home" aria-pressed={isHome} onClick={toggleHome}
                title={isHome ? '取消「我的縣市」' : '下次打開直接看這個縣市'} aria-label={isHome ? '取消我的縣市' : '設為我的縣市'}>
                <Star aria-hidden="true" fill={isHome ? 'currentColor' : 'none'} />
                <span className="scope-home-text">{isHome ? '我的縣市' : '設為我的縣市'}</span>
              </button>
            ) : null}
            {home && scope !== home ? (
              <button type="button" id="scope-go-home" className="scope-quick-btn" onClick={() => setScope(home)}>回到{home}</button>
            ) : null}
            <label className={`scope-select${ministryName ? ' is-active' : ''}`}>
              <Building2 aria-hidden="true" />
              <span>部會</span>
              <select id="ministry-select" value={ministryName} onChange={(event) => changeMinistry(event.target.value)}>
                <option value="">不限</option>
                {MINISTRIES.map((m) => <option key={m.name} value={m.name}>{m.name}</option>)}
              </select>
            </label>
            {scopeValue !== NATIONAL ? (
              <button type="button" id="scope-national" className="scope-quick-btn" onClick={() => changeScope(NATIONAL)}>看全國</button>
            ) : null}
            <button
              type="button"
              className="theme-toggle"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? '切換至淺色圖誌模式' : '切換至深色觀測模式'}
              title={theme === 'dark' ? '切換淺色模式' : '切換深色模式'}
            >
              {theme === 'dark' ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" />}
            </button>
          </div>
        </div>
        <div className="view-nav-wrap">
          <nav className="view-nav" aria-label="分頁">
            {VIEWS.map(({ key, label, icon: Icon }) => (
              <button key={key} type="button" aria-current={view === key ? 'page' : undefined} onClick={() => goView(key)}>
                <Icon aria-hidden="true" />
                {label}
              </button>
            ))}
          </nav>
          <div className="view-nav-context">
            <span>視角 <b>{scopeValue}</b></span>
            {ministryName ? <span>· 部會 <b>{ministryName}</b></span> : null}
          </div>
        </div>
      </header>
      <DataFreshness stats={stats.data} />
      <main className="page" key={ministryName}><MinistryContext.Provider value={ministry}><RegionContext.Provider value={region}><RegionFirstContext.Provider value={Boolean(regionParam)}>{body}</RegionFirstContext.Provider></RegionContext.Provider></MinistryContext.Provider></main>
      {counties ? (
        <footer className="app-footer">
          <Sources data={counties} stats={stats.data} snapshotAt={snapshotAt} />
        </footer>
      ) : null}
    </div>
  );
}
