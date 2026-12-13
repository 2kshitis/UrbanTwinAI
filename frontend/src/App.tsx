import { Radar } from 'lucide-react'
import { TrafficCone } from 'lucide-react'
import { lazy, Suspense, useCallback, useEffect, useState, useRef } from 'react'
import { MapContainer, TileLayer, CircleMarker, Popup, useMap } from 'react-leaflet'
import {
  LayoutDashboard, Map, Layers, PanelLeftClose,
  PanelLeftOpen, MapPin, Activity, Building2,
  Database, Globe2, ChevronRight, CarFront,
  Leaf, Droplets, Zap, Satellite, Shield,
  Brain, Box, Sun, Moon, Search, X
} from 'lucide-react'
import 'leaflet/dist/leaflet.css'
import './App.css'

type City = {
  name: string
  state: string
  country: string
  latitude: number
  longitude: number
  timezone: string
}

type Module = {
  name: string
  status: string
}

const UrbanAnalytics = lazy(
  () => import('./components/UrbanAnalytics')
)

const TrafficIntelligence = lazy(
  () => import('./components/TrafficIntelligence')
)

const CityMap3D = lazy(() => import('./components/CityMap3D'))

const TrafficCommandCentre = lazy(
  () => import('./components/TrafficCommandCentre')
)

const UrbanScenario = lazy(() => import('./components/UrbanScenario'))

const ElevationMap = lazy(() => import('./components/ElevationMap'))

const FloodMap = lazy(() => import('./components/FloodMap'))

const EnvironmentalIntelligence = lazy(() => import('./components/EnvironmentalIntelligence'))

const EnergyIntelligence = lazy(() => import('./components/EnergyIntelligence'))

const SatelliteIntelligence = lazy(() => import('./components/SatelliteIntelligence'))

const EmergencyIntelligence = lazy(() => import('./components/EmergencyIntelligence'))

const AgenticIntelligence = lazy(() => import('./components/AgenticIntelligence'))

const TrafficExplainability = lazy(() => import('./components/TrafficExplainability'))

const navigation = [
  { id: 'overview', label: 'City overview', icon: LayoutDashboard },
  { id: 'city-map', label: 'Spatial explorer', icon: Map },
  { id: 'analytics', label: 'Urban analytics', icon: Database },
  { id: 'mobility', label: 'Mobility command centre', icon: Radar },
  { id: 'traffic', label: 'Traffic intelligence', icon: TrafficCone },
  { id: 'explainability', label: 'Model explainability', icon: Brain },
  { id: 'scenario', label: 'Urban scenario lab', icon: Droplets },
  { id: 'elevation', label: 'Elevation intelligence', icon: Satellite },
  { id: 'flood', label: 'Flood intelligence', icon: Droplets },
  { id: 'environment', label: 'Environmental intelligence', icon: Leaf },
  { id: 'energy', label: 'Energy intelligence', icon: Zap },
  { id: 'satellite', label: 'Satellite intelligence', icon: Satellite },
  { id: 'emergency', label: 'Emergency intelligence', icon: Shield },
  { id: 'agentic', label: 'Agentic intelligence', icon: Brain },
  { id: 'modules', label: 'Intelligence modules', icon: Layers }
]

const navigationGroups = [
  { label: 'City workspace', ids: ['overview', 'city-map', 'analytics'] },
  { label: 'Mobility & simulation', ids: ['mobility', 'traffic', 'explainability', 'scenario'] },
  { label: 'Land & environment', ids: ['elevation', 'flood', 'environment', 'energy', 'satellite'] },
  { label: 'Operations', ids: ['emergency', 'agentic', 'modules'] }
]

const workspaceDescriptions: Record<string, string> = {
  "overview": "Understand the city. Anticipate its future.",
  "city-map": "Explore building footprints, modeled heights and the pilot study area.",
  "analytics": "Inspect urban datasets and export research summaries.",
  "mobility": "Replay simulated road conditions and inspect congestion hotspots.",
  "traffic": "Compare traffic simulation scenarios and quality metrics.",
  "explainability": "Inspect the factors behind traffic model predictions.",
  "scenario": "Configure hypothetical urban scenarios and compare results.",
  "elevation": "Explore terrain and elevation evidence.",
  "flood": "Inspect modeled flood susceptibility and research limitations.",
  "environment": "Explore regional air quality and modeled pollution scenarios.",
  "energy": "Compare modeled energy demand and solar generation.",
  "satellite": "Inspect satellite-derived urban evidence.",
  "emergency": "Explore emergency response research scenarios.",
  "agentic": "Evaluate cross-module evidence and suggested experiments.",
  "modules": "Browse registered research capabilities."
}

const relatedWorkspaces: Record<string,string[]> = {
  mobility:['traffic','emergency','explainability'], traffic:['mobility','explainability','scenario'],
  explainability:['traffic','agentic'], scenario:['flood','environment','energy'],
  elevation:['flood','satellite'], flood:['elevation','emergency','scenario'],
  environment:['satellite','energy','scenario'], energy:['environment','satellite','scenario'],
  satellite:['environment','energy','elevation'], emergency:['mobility','flood','agentic'],
  agentic:['traffic','emergency','satellite']
}

const moduleIcons = [
  Box, CarFront, Leaf, Droplets,
  Zap, Satellite, Shield, Brain
]

function MapResize() {
  const map = useMap()

  useEffect(() => {
    const observer = new ResizeObserver(() => {
      map.invalidateSize({ pan: false })
    })

    observer.observe(map.getContainer())

    const timer = setTimeout(() => {
      map.invalidateSize()
    }, 300)

    return () => {
      observer.disconnect()
      clearTimeout(timer)
    }
  }, [map])

  return null
}

function loadRecentWorkspaceIds(): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem('urbantwin-recent-workspaces') ?? '[]')
    return Array.isArray(saved) ? saved.filter((id: unknown): id is string => typeof id === 'string' && navigation.some(item => item.id === id)).slice(0, 5) : []
  } catch { return [] }
}

function App() {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => { try { return localStorage.getItem('urbantwin-theme') === 'dark' ? 'dark' : 'light' } catch { return 'light' } })
  useEffect(() => { try { localStorage.setItem('urbantwin-theme', theme) } catch { /* storage unavailable */ } }, [theme])
  const [collapsed, setCollapsed] = useState(false)
  const [active, setActive] = useState(() => navigation.find(n => n.id === window.location.hash.slice(1))?.id ?? 'overview')
  const workspace = useRef<HTMLElement>(null)
  const switcher = useRef<HTMLDialogElement>(null)
  const [workspaceSearchOpen, setWorkspaceSearchOpen] = useState(false)
  const [workspaceQuery, setWorkspaceQuery] = useState('')
  const [workspaceSelection, setWorkspaceSelection] = useState(0)
  const [recentWorkspaceIds, setRecentWorkspaceIds] = useState<string[]>(() => {
    const current = navigation.find(item => item.id === window.location.hash.slice(1))?.id ?? 'overview'
    return [current, ...loadRecentWorkspaceIds().filter(id => id !== current)].slice(0, 5)
  })
  const activateWorkspace = useCallback((id: string) => {
    setActive(id)
    setRecentWorkspaceIds(previous => previous[0] === id ? previous : [id, ...previous.filter(item => item !== id)].slice(0, 5))
  }, [])
  useEffect(() => {
    const sync = () => activateWorkspace(navigation.find(n => n.id === window.location.hash.slice(1))?.id ?? 'overview')
    window.addEventListener('hashchange', sync)
    window.addEventListener('popstate', sync)
    return () => { window.removeEventListener('hashchange', sync); window.removeEventListener('popstate', sync) }
  }, [activateWorkspace])
  useEffect(() => { workspace.current?.scrollTo({top: 0, behavior: 'instant'}); window.scrollTo({top: 0, behavior: 'instant'}) }, [active])
  useEffect(() => {
    try { localStorage.setItem('urbantwin-recent-workspaces', JSON.stringify(recentWorkspaceIds)) } catch { /* storage unavailable */ }
  }, [recentWorkspaceIds])
  useEffect(() => {
    const dialog = switcher.current
    if (!dialog) return
    if (workspaceSearchOpen && !dialog.open) dialog.showModal()
    if (!workspaceSearchOpen && dialog.open) dialog.close()
  }, [workspaceSearchOpen])
  useEffect(() => {
    const openSwitcher = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setWorkspaceQuery('')
        setWorkspaceSelection(0)
        setWorkspaceSearchOpen(true)
      }
    }
    window.addEventListener('keydown', openSwitcher)
    return () => window.removeEventListener('keydown', openSwitcher)
  }, [])
  const [mapMode, setMapMode] = useState<'2D' | '3D'>('2D')
  const [city, setCity] = useState<City | null>(null)
  const [modules, setModules] = useState<Module[]>([])
  const [health, setHealth] = useState('Connecting')
  const [error, setError] = useState('')
  const [buildingCount, setBuildingCount] = useState<number | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    let pending = false
    async function loadData() {
      if (pending || controller.signal.aborted) return
      pending = true
      try {
        const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(15000)])
        const responses = await Promise.all([
          fetch('/api/v1/health',{signal}),
          fetch('/api/v1/city',{signal}),
          fetch('/api/v1/modules',{signal})
        ])

        if (responses.some(r => !r.ok)) {
          throw new Error('API request failed')
        }

        const [h, c, m] = await Promise.all(
          responses.map(r => r.json())
        )

        if (controller.signal.aborted) return
        if (typeof h?.status !== 'string' || typeof c?.name !== 'string' || !Number.isFinite(c.latitude) || Math.abs(c.latitude)>90 || !Number.isFinite(c.longitude) || Math.abs(c.longitude)>180 || !Array.isArray(m?.modules) || !m.modules.every((item:Module)=>typeof item?.name==='string'&&typeof item.status==='string')) throw new Error('Invalid workspace response')
        setHealth(h.status)
        setCity(c)
        setModules(m.modules)
        setError('')
      } catch {
        if (!controller.signal.aborted) {
          setHealth('Unavailable')
          setError('Unable to refresh backend data. Previously loaded values may be stale.')
        }
      } finally { pending = false }
    }

    loadData()
    const timer = setInterval(loadData, 30000)
    return () => { controller.abort(); clearInterval(timer) }
  }, [])

  useEffect(() => {
    fetch('/data/nagpur_buildings.geojson')
      .then(r => {
        if (!r.ok) throw new Error('Dataset unavailable')
        return r.json()
      })
      .then(data => setBuildingCount(data.features.length))
      .catch(() => setBuildingCount(null))
  }, [])

  const operational = health.toLowerCase() === 'healthy'
  const workspaceResults = navigation
    .filter(item => item.label.toLowerCase().includes(workspaceQuery.trim().toLowerCase()))
    .sort((left, right) => {
      const leftRecent = recentWorkspaceIds.indexOf(left.id)
      const rightRecent = recentWorkspaceIds.indexOf(right.id)
      return (leftRecent < 0 ? Number.MAX_SAFE_INTEGER : leftRecent) - (rightRecent < 0 ? Number.MAX_SAFE_INTEGER : rightRecent)
    })

  const selectedWorkspaceId = workspaceResults[workspaceSelection]?.id

  useEffect(() => {
    if (!workspaceSearchOpen || !selectedWorkspaceId) return
    document.getElementById(`workspace-option-${selectedWorkspaceId}`)?.scrollIntoView({ block: 'nearest' })
  }, [workspaceSearchOpen, selectedWorkspaceId])

  function openWorkspace(id: string) {
    if (window.location.hash !== `#${id}`) window.history.pushState(null, '', `#${id}`)
    activateWorkspace(id)
    setWorkspaceSearchOpen(false)
  }

  return (
    <div data-theme={theme} className={`dashboard ${collapsed ? 'collapsed' : ''}`}>

      <aside className="sidebar">
        <div className="brand">
          <img src="/urbantwin.svg" alt="" />
          {!collapsed && (
            <div>
              <h2>urbantwin<span>.</span></h2>
              <p>Urban intelligence</p>
            </div>
          )}
        </div>

        <button
          className="collapse-button"
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          aria-expanded={!collapsed}
          aria-controls="workspace-navigation"
          onClick={() => setCollapsed(!collapsed)}
        >
          {collapsed ? <PanelLeftOpen size={18}/> : <PanelLeftClose size={18}/>}
        </button>

        <nav id="workspace-navigation" aria-label="Urban intelligence workspaces">
          {navigationGroups.map(group => (
            <div className="nav-group" key={group.label}>
              {!collapsed && <small>{group.label}</small>}
              {navigation.filter(item => group.ids.includes(item.id)).map(item => (
            <a
              key={item.id}
              href={`#${item.id}`}
              title={item.label}
              aria-label={item.label}
              aria-current={active === item.id ? 'page' : undefined}
              className={active === item.id ? 'active' : ''}
              onClick={event => { event.preventDefault(); if (window.location.hash !== '#' + item.id) window.history.pushState(null, '', '#' + item.id); activateWorkspace(item.id) }}
            >
              <item.icon size={19}/>
              {!collapsed && <span>{item.label}</span>}
            </a>
              ))}
            </div>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <Globe2 size={20}/>
          {!collapsed && (
            <div>
              <strong>Research workspace</strong>
              <p>Nagpur · Research edition</p>
            </div>
          )}
        </div>
      </aside>

      <main ref={workspace} data-workspace={active}>
        <div className="topbar">
          <div className="breadcrumb">
            Workspace <ChevronRight size={14}/> 
            {navigation.find(n => n.id === active)?.label}
          </div>

          <div className="topbar-actions"><button type="button" className="workspace-search-trigger" aria-label="Find a workspace" aria-haspopup="dialog" aria-controls="workspace-switcher" aria-expanded={workspaceSearchOpen} onClick={() => { setWorkspaceQuery(''); setWorkspaceSelection(0); setWorkspaceSearchOpen(true) }}><Search size={16}/><span>Find a workspace</span><kbd>⌘ / Ctrl K</kbd></button><button type="button" className="theme-toggle" aria-label="Dark mode" aria-pressed={theme === 'dark'} onClick={() => setTheme(t => t === 'dark' ? 'light' : 'dark')}>{theme === 'dark' ? <Sun size={18}/> : <Moon size={18}/>}<span>{theme === 'dark' ? 'Light mode' : 'Dark mode'}</span></button><div className="location">
            <MapPin size={15}/>
            {city?.name ?? 'Nagpur'}, India
          </div></div>
        </div>

        <header id="overview">
          <div>
            <div className="eyebrow">URBAN RESEARCH PLATFORM</div>
            <h1>{navigation.find(n => n.id === active)?.label}</h1>
            <p>{workspaceDescriptions[active]}</p>
          </div>

          <div className={`status ${operational ? 'online' : 'offline'}`}>
            <span className="status-dot"/>
            {operational ? 'System operational' : health}
          </div>
        </header>

        {error && <div className="error-message" role="alert">{error}</div>}

        {active === 'overview' && <><section className="metrics">
          <article>
            <div className="metric-label">
              Core OSM footprints <Building2 size={19}/>
            </div>
            <h2>{buildingCount?.toLocaleString('en-IN') ?? '—'}</h2>
            <p>Base dataset · expanded coverage in 3D explorer</p>
          </article>

          <article>
            <div className="metric-label">
              Study area <MapPin size={19}/>
            </div>
            <h2>Central Nagpur</h2>
            <p>Limited pilot coverage</p>
          </article>

          <article>
            <div className="metric-label">
              System health <Activity size={19}/>
            </div>
            <h2>{operational ? 'Operational' : health}</h2>
            <p>Checked every 30 seconds</p>
          </article>

          <article>
            <div className="metric-label">
              Registered modules <Database size={19}/>
            </div>
            <h2>{modules.length}</h2>
            <p>Research and development</p>
          </article>
        </section>

        <section className="city-atlas" aria-label="Nagpur spatial overview">
          <div className="city-atlas-copy"><div className="eyebrow">01 / CITY ATLAS</div><h2>Explore Nagpur in context.</h2><p>Inspect mapped buildings, urban infrastructure and the pilot study area through the spatial explorer.</p><button onClick={() => {setMapMode('3D'); window.history.pushState(null, '', '#city-map'); activateWorkspace('city-map')}}>Open 3D digital twin <ChevronRight size={18}/></button></div>
          {!city && <div className="loading" role="status">Waiting for city data…</div>}
          {city && <MapContainer center={[city.latitude, city.longitude]} zoom={12} scrollWheelZoom={false} style={{height: '340px', width: '100%'}}><MapResize/><TileLayer attribution="&copy; OpenStreetMap contributors" url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"/><CircleMarker center={[city.latitude, city.longitude]} radius={7} pathOptions={{color:'#365B48',fillColor:'#B86C4C',fillOpacity:0.8}}><Popup>{city.name}, {city.state}</Popup></CircleMarker></MapContainer>}
        </section><h2 className="workspace-directory-title">Explore the city workspaces</h2><section className="workspace-launcher">{navigation.filter(n => n.id !== 'overview').map(n => <button key={n.id} onClick={() => {window.history.pushState(null, '', '#' + n.id); activateWorkspace(n.id)}}><n.icon size={24}/><span>{n.label}</span><ChevronRight size={16}/></button>)}</section></>}
        {active === 'city-map' && <section id="city-map" className="panel map-panel">
          <div className="panel-heading">
            <div>
              <h2>Map view</h2>
              <p>Choose a two-dimensional map or the building model.</p>
            </div>

            <div className="segmented">
              <button
                className={mapMode === '2D' ? 'selected' : ''}
                aria-pressed={mapMode === '2D'}
                onClick={() => setMapMode('2D')}
              >
                <Map size={16}/> 2D Map
              </button>
              <button
                className={mapMode === '3D' ? 'selected' : ''}
                aria-pressed={mapMode === '3D'}
                onClick={() => setMapMode('3D')}
              >
                <Box size={16}/> 3D Twin
              </button>
            </div>
          </div>

          {mapMode === '3D' && (
            <Suspense fallback={<div className="loading">Loading spatial engine...</div>}>
              <CityMap3D/>
            </Suspense>
          )}

          {city && mapMode === '2D' && (
            <MapContainer
              center={[city.latitude, city.longitude]}
              zoom={13}
              scrollWheelZoom={true}
              style={{height: '520px', width: '100%'}}
            >
              <MapResize />
              <TileLayer
                attribution="&copy; OpenStreetMap contributors"
                url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
              />
              <CircleMarker
                center={[city.latitude, city.longitude]}
                radius={8}
                pathOptions={{
                  color: '#25483e',
                  fillColor: '#8daa91',
                  fillOpacity: 0.8
                }}
              >
                <Popup>{city.name}, {city.state}</Popup>
              </CircleMarker>
            </MapContainer>
          )}

          {!city && mapMode === '2D' && (
            <div className="loading">Waiting for city data...</div>
          )}

          <div className="map-caption">
            <span><Database size={13}/> OpenStreetMap</span>
            <span>Research visualization · Not a survey-grade model</span>
          </div>
        </section>}
        {active === 'analytics' && <Suspense fallback={<div className="loading" role="status">Loading workspace…</div>}><UrbanAnalytics/></Suspense>}

        {active === 'traffic' && <Suspense fallback={<div className="loading" role="status">Loading workspace…</div>}><TrafficIntelligence/></Suspense>}

        {active === 'mobility' && <Suspense fallback={<div className="loading" role="status">Loading workspace…</div>}><TrafficCommandCentre/></Suspense>}

        {active === 'scenario' && <Suspense fallback={<div className="loading" role="status">Loading workspace…</div>}><UrbanScenario/></Suspense>}

        {active === 'elevation' && <Suspense fallback={<div className="loading" role="status">Loading workspace…</div>}><ElevationMap/></Suspense>}

        {active === 'flood' && <Suspense fallback={<div className="loading" role="status">Loading workspace…</div>}><FloodMap/></Suspense>}

        {active === 'environment' && <Suspense fallback={<div className="loading" role="status">Loading workspace…</div>}><EnvironmentalIntelligence/></Suspense>}

        {active === 'energy' && <Suspense fallback={<div className="loading" role="status">Loading workspace…</div>}><EnergyIntelligence/></Suspense>}

        {active === 'satellite' && <Suspense fallback={<div className="loading" role="status">Loading workspace…</div>}><SatelliteIntelligence/></Suspense>}

        {active === 'emergency' && <Suspense fallback={<div className="loading" role="status">Loading workspace…</div>}><EmergencyIntelligence/></Suspense>}

        {active === 'agentic' && <Suspense fallback={<div className="loading" role="status">Loading workspace…</div>}><AgenticIntelligence/></Suspense>}

        {active === 'explainability' && <Suspense fallback={<div className="loading" role="status">Loading workspace…</div>}><TrafficExplainability/></Suspense>}

        {active === 'modules' && <section id="modules" className="panel">
          <div className="panel-heading">
            <div>
              <h2>Planning & intelligence</h2>
              <p>Urban research and analytical capabilities.</p>
            </div>
          </div>

          <div className="modules">
            {modules.map((module, index) => {
              const Icon = moduleIcons[index % moduleIcons.length]
              return (
                <article key={module.name}>
                  <div className="module-icon"><Icon size={22}/></div>
                  <h3>{module.name}</h3>
                  <span className="module-status">{module.status}</span>
                </article>
              )
            })}
          </div>
        </section>}

        {relatedWorkspaces[active] && <section className="panel" aria-label="Related research workspaces"><h3>Related research workspaces</h3><p>Explore complementary evidence. Each workspace retains its own data scope and assumptions.</p><div className="workspace-launcher">{navigation.filter(n=>relatedWorkspaces[active].includes(n.id)).map(n=><button key={n.id} onClick={()=>{window.history.pushState(null,'','#'+n.id);activateWorkspace(n.id)}}><n.icon size={20}/><span>{n.label}</span><ChevronRight size={16}/></button>)}</div></section>}
        <footer>
          <strong>UrbanTwin AI</strong>
          <span>Urban research and planning platform</span>
          <span>Research edition</span>
        </footer>
      </main>
      <dialog id="workspace-switcher" ref={switcher} className="workspace-switcher" aria-labelledby="workspace-switcher-title" onClose={() => setWorkspaceSearchOpen(false)} onClick={event => { if (event.target === event.currentTarget) setWorkspaceSearchOpen(false) }}>
        <div className="workspace-switcher-heading"><div><span className="eyebrow">URBANTWIN AI</span><h2 id="workspace-switcher-title">Find a workspace</h2></div><button type="button" className="workspace-switcher-close" aria-label="Close workspace search" onClick={() => setWorkspaceSearchOpen(false)}><X size={18}/></button></div>
        <label className="workspace-switcher-input"><Search size={18}/><span className="visually-hidden">Search workspaces</span><input autoFocus type="search" role="combobox" aria-autocomplete="list" aria-expanded={workspaceSearchOpen} aria-controls="workspace-search-results" aria-activedescendant={workspaceResults[workspaceSelection] ? `workspace-option-${workspaceResults[workspaceSelection].id}` : undefined} value={workspaceQuery} onChange={event => { setWorkspaceQuery(event.target.value); setWorkspaceSelection(0) }} onKeyDown={event => {
          if (event.key === 'ArrowDown' && workspaceResults.length) { event.preventDefault(); setWorkspaceSelection(index => Math.min(index + 1, workspaceResults.length - 1)) }
          if (event.key === 'ArrowUp' && workspaceResults.length) { event.preventDefault(); setWorkspaceSelection(index => Math.max(index - 1, 0)) }
          if (event.key === 'Enter' && workspaceResults[workspaceSelection]) { event.preventDefault(); openWorkspace(workspaceResults[workspaceSelection].id) }
        }} placeholder="Search by workspace name" /></label>
        <div id="workspace-search-results" className="workspace-switcher-results" role="listbox" aria-label="Matching workspaces">
          {workspaceResults.map((item, index) => {
            const Icon = item.icon
            return <button type="button" role="option" tabIndex={-1} id={`workspace-option-${item.id}`} key={item.id} aria-selected={index === workspaceSelection} onMouseMove={() => setWorkspaceSelection(index)} onClick={() => openWorkspace(item.id)}><Icon size={19}/><span>{item.label}</span>{item.id === active ? <small>Current</small> : recentWorkspaceIds.includes(item.id) ? <small>Recent</small> : <ChevronRight size={16}/>}</button>
          })}
        </div>
        {!workspaceResults.length && <p className="workspace-switcher-empty" role="status">No workspace matches “{workspaceQuery}”.</p>}
        <div className="workspace-switcher-hint"><span><kbd>Esc</kbd> to close</span><span>Recent visits are saved in this browser</span></div>
      </dialog>
    </div>
  )
}

export default App




