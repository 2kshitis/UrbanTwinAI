import { lazy, Suspense, useCallback, useEffect, useMemo, useState, useRef } from 'react'
import { MapContainer, TileLayer, CircleMarker, Popup, useMap } from 'react-leaflet'
import {
  LayoutDashboard, Map, Layers, PanelLeftClose, PanelLeftOpen, MapPin,
  Activity, Building2, Database, ChevronRight, CarFront, Leaf, Droplets,
  Zap, Satellite, Shield, Brain, Box, Sun, Moon, Search, X, Radar,
  TrafficCone, SlidersHorizontal, ArrowUpRight, RotateCcw, Check, Mountain,
  FlaskConical, type LucideIcon
} from 'lucide-react'
import 'leaflet/dist/leaflet.css'
import './App.css'
import './theme.css'
import './motion.css'
import { CITY, DATA_FILES, MODULE_LABELS, config, dataUrl, moduleEnabledInConfig, type Accent, type ModuleKey } from './config'
import { installInteractionFeedback, prefersReducedMotion, watchNumbers } from './motion'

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

type NavItem = { id: string, label: string, icon: LucideIcon, module?: ModuleKey }

type Preferences = { accent: Accent, hidden: ModuleKey[], motion: boolean, haptics: boolean }

const UrbanAnalytics = lazy(() => import('./components/UrbanAnalytics'))
const TrafficIntelligence = lazy(() => import('./components/TrafficIntelligence'))
const CityMap3D = lazy(() => import('./components/CityMap3D'))
const TrafficCommandCentre = lazy(() => import('./components/TrafficCommandCentre'))
const UrbanScenario = lazy(() => import('./components/UrbanScenario'))
const ElevationMap = lazy(() => import('./components/ElevationMap'))
const FloodMap = lazy(() => import('./components/FloodMap'))
const EnvironmentalIntelligence = lazy(() => import('./components/EnvironmentalIntelligence'))
const EnergyIntelligence = lazy(() => import('./components/EnergyIntelligence'))
const SatelliteIntelligence = lazy(() => import('./components/SatelliteIntelligence'))
const EmergencyIntelligence = lazy(() => import('./components/EmergencyIntelligence'))
const AgenticIntelligence = lazy(() => import('./components/AgenticIntelligence'))
const TrafficExplainability = lazy(() => import('./components/TrafficExplainability'))

// `module` ties a workspace to a switch in config/urbantwin.json. No module = always shown.
const navigation: NavItem[] = [
  { id: 'overview', label: 'City overview', icon: LayoutDashboard },
  { id: 'city-map', label: 'Spatial explorer', icon: Map, module: 'digital_twin' },
  { id: 'analytics', label: 'Urban analytics', icon: Database, module: 'digital_twin' },
  { id: 'mobility', label: 'Mobility command centre', icon: Radar, module: 'traffic' },
  { id: 'traffic', label: 'Traffic intelligence', icon: TrafficCone, module: 'traffic' },
  { id: 'explainability', label: 'Model explainability', icon: Brain, module: 'traffic_ai' },
  { id: 'scenario', label: 'Urban scenario lab', icon: FlaskConical },
  { id: 'elevation', label: 'Elevation intelligence', icon: Mountain, module: 'flood' },
  { id: 'flood', label: 'Flood intelligence', icon: Droplets, module: 'flood' },
  { id: 'environment', label: 'Environmental intelligence', icon: Leaf, module: 'environment' },
  { id: 'energy', label: 'Energy intelligence', icon: Zap, module: 'energy' },
  { id: 'satellite', label: 'Satellite intelligence', icon: Satellite, module: 'satellite' },
  { id: 'emergency', label: 'Emergency intelligence', icon: Shield, module: 'emergency' },
  { id: 'agentic', label: 'Agentic intelligence', icon: Brain, module: 'agentic' },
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

const relatedWorkspaces: Record<string, string[]> = {
  mobility: ['traffic', 'emergency', 'explainability'], traffic: ['mobility', 'explainability', 'scenario'],
  explainability: ['traffic', 'agentic'], scenario: ['flood', 'environment', 'energy'],
  elevation: ['flood', 'satellite'], flood: ['elevation', 'emergency', 'scenario'],
  environment: ['satellite', 'energy', 'scenario'], energy: ['environment', 'satellite', 'scenario'],
  satellite: ['environment', 'energy', 'elevation'], emergency: ['mobility', 'flood', 'agentic'],
  agentic: ['traffic', 'emergency', 'satellite']
}

const moduleIcons = [Box, CarFront, Leaf, Droplets, Zap, Satellite, Shield, Brain]

const accents: { id: Accent, name: string, note: string }[] = [
  { id: 'lime', name: 'Forest & lime', note: 'Deep green with a fresh lime accent' },
  { id: 'cobalt', name: 'Studio blue', note: 'Warm paper with cobalt blue' },
  { id: 'ember', name: 'Graphite & ember', note: 'Charcoal with a bright orange' }
]

const configurableModules = Object.keys(MODULE_LABELS) as ModuleKey[]

const PREFERENCES_KEY = 'urbantwin-preferences'

function defaultPreferences(): Preferences {
  return { accent: config.appearance.accent ?? 'lime', hidden: [], motion: !prefersReducedMotion(), haptics: true }
}

function loadPreferences(): Preferences {
  try {
    const saved = JSON.parse(localStorage.getItem(PREFERENCES_KEY) ?? 'null')
    const fallback = defaultPreferences()
    if (!saved || typeof saved !== 'object') return fallback
    return {
      accent: accents.some(a => a.id === saved.accent) ? saved.accent : fallback.accent,
      hidden: Array.isArray(saved.hidden) ? saved.hidden.filter((key: unknown): key is ModuleKey => configurableModules.includes(key as ModuleKey)) : [],
      motion: typeof saved.motion === 'boolean' ? saved.motion : fallback.motion,
      haptics: typeof saved.haptics === 'boolean' ? saved.haptics : fallback.haptics
    }
  } catch { return defaultPreferences() }
}

/** Keeps a Leaflet map sized to its box, and centred until the user moves it. */
function MapResize({ center }: { center: [number, number] }) {
  const map = useMap()

  useEffect(() => {
    let userMoved = false
    const markMoved = () => { userMoved = true }
    map.on('dragstart zoomstart', markMoved)
    const fit = () => {
      map.invalidateSize({ pan: false })
      if (!userMoved) map.setView(center, map.getZoom(), { animate: false })
    }
    const observer = new ResizeObserver(fit)
    observer.observe(map.getContainer())
    const timer = setTimeout(fit, 300)

    return () => {
      observer.disconnect()
      clearTimeout(timer)
      map.off('dragstart zoomstart', markMoved)
    }
  }, [map, center])

  return null
}

function loadRecentWorkspaceIds(): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem('urbantwin-recent-workspaces') ?? '[]')
    return Array.isArray(saved) ? saved.filter((id: unknown): id is string => typeof id === 'string' && navigation.some(item => item.id === id)).slice(0, 5) : []
  } catch { return [] }
}

/** Two-tone title: first word in ink, the rest muted. */
function TwoTone({ text }: { text: string }) {
  const [lead, ...rest] = text.split(' ')
  return <>{lead}{rest.length > 0 && <> <span className="tone-muted">{rest.join(' ')}</span></>}</>
}

function WorkspaceLoading() {
  return <div className="loading" role="status">Loading workspace…</div>
}

function App() {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      const saved = localStorage.getItem('urbantwin-theme')
      if (saved === 'dark' || saved === 'light') return saved
    } catch { /* storage unavailable */ }
    return config.appearance.theme === 'dark' ? 'dark' : 'light'
  })
  useEffect(() => { try { localStorage.setItem('urbantwin-theme', theme) } catch { /* storage unavailable */ } }, [theme])

  const [preferences, setPreferences] = useState<Preferences>(loadPreferences)
  useEffect(() => { try { localStorage.setItem(PREFERENCES_KEY, JSON.stringify(preferences)) } catch { /* storage unavailable */ } }, [preferences])

  // Hover spotlight, press ripple and haptics read the latest preferences through a ref.
  const shell = useRef<HTMLDivElement>(null)
  const feedback = useRef(preferences)
  useEffect(() => { feedback.current = preferences }, [preferences])
  useEffect(() => {
    if (!shell.current) return
    return installInteractionFeedback(shell.current, { motion: () => feedback.current.motion, haptics: () => feedback.current.haptics })
  }, [])

  const isWorkspaceVisible = useCallback((id: string) => {
    const module = navigation.find(item => item.id === id)?.module
    if (module === 'traffic_ai' && preferences.hidden.includes('traffic')) return false
    return !module || (moduleEnabledInConfig(module) && !preferences.hidden.includes(module))
  }, [preferences.hidden])
  const visibleNavigation = useMemo(() => navigation.filter(item => isWorkspaceVisible(item.id)), [isWorkspaceVisible])
  const resolveWorkspace = useCallback((id: string) => visibleNavigation.find(n => n.id === id)?.id ?? 'overview', [visibleNavigation])

  const [collapsed, setCollapsed] = useState(false)
  const [requested, setActive] = useState(() => resolveWorkspace(window.location.hash.slice(1)))
  // Falls back to the overview when the requested workspace's module is switched off.
  const active = isWorkspaceVisible(requested) ? requested : 'overview'
  const workspace = useRef<HTMLElement>(null)
  const [scrolled, setScrolled] = useState(false)
  const switcher = useRef<HTMLDialogElement>(null)
  const customizer = useRef<HTMLDialogElement>(null)
  const [workspaceSearchOpen, setWorkspaceSearchOpen] = useState(false)
  const [customizeOpen, setCustomizeOpen] = useState(false)
  const [workspaceQuery, setWorkspaceQuery] = useState('')
  const [workspaceSelection, setWorkspaceSelection] = useState(0)
  const [directoryGroup, setDirectoryGroup] = useState('All')
  const [recentWorkspaceIds, setRecentWorkspaceIds] = useState<string[]>(() => {
    const current = navigation.find(item => item.id === window.location.hash.slice(1))?.id ?? 'overview'
    return [current, ...loadRecentWorkspaceIds().filter(id => id !== current)].slice(0, 5)
  })
  const activateWorkspace = useCallback((id: string) => {
    setActive(id)
    setRecentWorkspaceIds(previous => previous[0] === id ? previous : [id, ...previous.filter(item => item !== id)].slice(0, 5))
  }, [])
  useEffect(() => {
    const sync = () => activateWorkspace(resolveWorkspace(window.location.hash.slice(1)))
    window.addEventListener('hashchange', sync)
    window.addEventListener('popstate', sync)
    return () => { window.removeEventListener('hashchange', sync); window.removeEventListener('popstate', sync) }
  }, [activateWorkspace, resolveWorkspace])
  useEffect(() => { workspace.current?.scrollTo({ top: 0, behavior: 'instant' }); window.scrollTo({ top: 0, behavior: 'instant' }) }, [active])
  // Headline numbers count up when they appear and glide when they change.
  useEffect(() => {
    if (!preferences.motion || !workspace.current) return
    return watchNumbers(workspace.current)
  }, [preferences.motion])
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
    const dialog = customizer.current
    if (!dialog) return
    if (customizeOpen && !dialog.open) dialog.showModal()
    if (!customizeOpen && dialog.open) dialog.close()
  }, [customizeOpen])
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
          fetch('/api/v1/health', { signal }),
          fetch('/api/v1/city', { signal }),
          fetch('/api/v1/modules', { signal })
        ])

        if (responses.some(r => !r.ok)) {
          throw new Error('API request failed')
        }

        const [h, c, m] = await Promise.all(
          responses.map(r => r.json())
        )

        if (controller.signal.aborted) return
        if (typeof h?.status !== 'string' || typeof c?.name !== 'string' || !Number.isFinite(c.latitude) || Math.abs(c.latitude) > 90 || !Number.isFinite(c.longitude) || Math.abs(c.longitude) > 180 || !Array.isArray(m?.modules) || !m.modules.every((item: Module) => typeof item?.name === 'string' && typeof item.status === 'string')) throw new Error('Invalid workspace response')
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
    fetch(dataUrl(DATA_FILES.buildings))
      .then(r => {
        if (!r.ok) throw new Error('Dataset unavailable')
        return r.json()
      })
      .then(data => setBuildingCount(data.features.length))
      .catch(() => setBuildingCount(null))
  }, [])

  const place = city ?? CITY
  const placeCenter = useMemo<[number, number]>(() => [place.latitude, place.longitude], [place.latitude, place.longitude])
  const operational = health.toLowerCase() === 'healthy'
  const activeItem = visibleNavigation.find(n => n.id === active) ?? navigation[0]
  const activeGroup = navigationGroups.find(group => group.ids.includes(active))?.label
  const workspaceResults = visibleNavigation
    .filter(item => item.label.toLowerCase().includes(workspaceQuery.trim().toLowerCase()))
    .sort((left, right) => {
      const leftRecent = recentWorkspaceIds.indexOf(left.id)
      const rightRecent = recentWorkspaceIds.indexOf(right.id)
      return (leftRecent < 0 ? Number.MAX_SAFE_INTEGER : leftRecent) - (rightRecent < 0 ? Number.MAX_SAFE_INTEGER : rightRecent)
    })
  const directoryItems = visibleNavigation.filter(n => n.id !== 'overview' && (directoryGroup === 'All' || navigationGroups.find(g => g.label === directoryGroup)?.ids.includes(n.id)))
  const visibleRelated = (relatedWorkspaces[active] ?? []).filter(id => isWorkspaceVisible(id))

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

  function toggleModule(key: ModuleKey) {
    setPreferences(p => ({ ...p, hidden: p.hidden.includes(key) ? p.hidden.filter(k => k !== key) : [...p.hidden, key] }))
  }

  return (
    <div ref={shell} data-theme={theme} data-accent={preferences.accent} data-motion={preferences.motion ? 'on' : 'off'} className={`dashboard ${collapsed ? 'collapsed' : ''}`}>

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
          {collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
        </button>

        <nav id="workspace-navigation" aria-label="Urban intelligence workspaces">
          {navigationGroups.map(group => {
            const items = visibleNavigation.filter(item => group.ids.includes(item.id))
            if (!items.length) return null
            return (
              <div className="nav-group" key={group.label}>
                {!collapsed && <small>{group.label}</small>}
                {items.map(item => (
                  <a
                    key={item.id}
                    href={`#${item.id}`}
                    title={item.label}
                    aria-label={item.label}
                    aria-current={active === item.id ? 'page' : undefined}
                    className={active === item.id ? 'active' : ''}
                    onClick={event => { event.preventDefault(); if (window.location.hash !== '#' + item.id) window.history.pushState(null, '', '#' + item.id); activateWorkspace(item.id) }}
                  >
                    <item.icon size={18} />
                    {!collapsed && <span>{item.label}</span>}
                  </a>
                ))}
              </div>
            )
          })}
        </nav>

        <div className="sidebar-bottom">
          <button type="button" className="sidebar-theme" aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'} onClick={() => setTheme(t => t === 'dark' ? 'light' : 'dark')}>
            <span className={theme === 'light' ? 'on' : ''}><Sun size={16} /></span>
            <span className={theme === 'dark' ? 'on' : ''}><Moon size={16} /></span>
          </button>
          {!collapsed && (
            <div>
              <strong>Research workspace</strong>
              <p>{place.name} · Research edition</p>
            </div>
          )}
        </div>
      </aside>

      <main ref={workspace} data-workspace={active} onScroll={event => { const next = event.currentTarget.scrollTop > 8; if (next !== scrolled) setScrolled(next) }}>
        <div className={`topbar ${scrolled ? 'is-scrolled' : ''}`}>
          <button type="button" className="workspace-search-trigger" aria-label="Find a workspace" aria-haspopup="dialog" aria-controls="workspace-switcher" aria-expanded={workspaceSearchOpen} onClick={() => { setWorkspaceQuery(''); setWorkspaceSelection(0); setWorkspaceSearchOpen(true) }}>
            <Search size={17} /><span>Search workspaces…</span><kbd>⌘K</kbd>
          </button>

          <div className="topbar-actions">
            <button type="button" className="pill-button" aria-haspopup="dialog" aria-controls="customize-panel" aria-expanded={customizeOpen} onClick={() => setCustomizeOpen(true)}>
              <SlidersHorizontal size={16} /><span>Customize</span>
            </button>
            <button type="button" className="theme-toggle icon-button" aria-label="Dark mode" aria-pressed={theme === 'dark'} onClick={() => setTheme(t => t === 'dark' ? 'light' : 'dark')}>
              {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
            </button>
            <div className="location">
              <span className="location-avatar"><MapPin size={16} /></span>
              <span className="location-text"><strong>{place.name}</strong><small>{place.state}, {place.country}</small></span>
            </div>
          </div>
        </div>

        <header id="overview" key={active}>
          <div>
            <div className="eyebrow">{activeGroup ?? 'Workspace'}</div>
            <h1><TwoTone text={activeItem.label} /></h1>
            <p>{workspaceDescriptions[active]}</p>
          </div>

          <div className="header-chips">
            <span className="chip"><MapPin size={14} />{CITY.studyArea}</span>
            <div className={`status ${operational ? 'online' : 'offline'}`}>
              <span className="status-dot" />
              {operational ? 'System operational' : health}
            </div>
          </div>
        </header>

        {error && <div className="error-message" role="alert">{error}</div>}

        {active === 'overview' && <>
          <section className="metrics">
            <article>
              <div className="metric-label">Core building footprints <span className="metric-icon"><Building2 size={17} /></span></div>
              <h2>{buildingCount?.toLocaleString('en-IN') ?? '—'}</h2>
              <p>Base dataset · expanded coverage in 3D explorer</p>
            </article>

            <article>
              <div className="metric-label">Study area <span className="metric-icon"><MapPin size={17} /></span></div>
              <h2>{CITY.studyArea}</h2>
              <p>Limited pilot coverage</p>
            </article>

            <article>
              <div className="metric-label">System health <span className="metric-icon"><Activity size={17} /></span></div>
              <h2>{operational ? 'Operational' : health}</h2>
              <p>Checked every 30 seconds</p>
            </article>

            <article>
              <div className="metric-label">Registered modules <span className="metric-icon"><Database size={17} /></span></div>
              <h2>{modules.length}</h2>
              <p>Research and development</p>
            </article>
          </section>

          <section className="city-atlas" aria-label={`${place.name} spatial overview`}>
            <div className="city-atlas-copy">
              <div className="eyebrow">01 / City atlas</div>
              <h2>Explore {place.name} <span className="tone-muted">in context.</span></h2>
              <p>Inspect mapped buildings, urban infrastructure and the pilot study area through the spatial explorer.</p>
              {isWorkspaceVisible('city-map') && <button onClick={() => { setMapMode('3D'); window.history.pushState(null, '', '#city-map'); activateWorkspace('city-map') }}>Open 3D digital twin <span className="button-arrow"><ArrowUpRight size={16} /></span></button>}
            </div>
            <MapContainer center={[place.latitude, place.longitude]} zoom={12} scrollWheelZoom={false} style={{ height: '340px', width: '100%' }}><MapResize center={placeCenter} /><TileLayer attribution="&copy; OpenStreetMap contributors" url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" /><CircleMarker center={[place.latitude, place.longitude]} radius={7} pathOptions={{ color: '#1E2E25', fillColor: '#9AD13B', fillOpacity: 0.9 }}><Popup>{place.name}, {place.state}</Popup></CircleMarker></MapContainer>
          </section>

          <div className="directory-heading">
            <h2 className="workspace-directory-title">Explore <span className="tone-muted">the city workspaces</span></h2>
            <div className="chip-row" role="group" aria-label="Filter workspaces">
              {['All', ...navigationGroups.map(g => g.label)].map(label => (
                <button type="button" key={label} aria-pressed={directoryGroup === label} className={directoryGroup === label ? 'selected' : ''} onClick={() => setDirectoryGroup(label)}>{label}</button>
              ))}
            </div>
          </div>
          <section className="workspace-launcher workspace-cards">
            {directoryItems.map(n => (
              <button key={n.id} onClick={() => { window.history.pushState(null, '', '#' + n.id); activateWorkspace(n.id) }}>
                <span className="card-icon"><n.icon size={22} /></span>
                <span className="card-text"><strong>{n.label}</strong><small>{workspaceDescriptions[n.id]}</small></span>
                <span className="card-arrow"><ArrowUpRight size={16} /></span>
              </button>
            ))}
          </section>
        </>}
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
                <Map size={16} /> 2D Map
              </button>
              <button
                className={mapMode === '3D' ? 'selected' : ''}
                aria-pressed={mapMode === '3D'}
                onClick={() => setMapMode('3D')}
              >
                <Box size={16} /> 3D Twin
              </button>
            </div>
          </div>

          {mapMode === '3D' && (
            <Suspense fallback={<div className="loading">Loading spatial engine...</div>}>
              <CityMap3D />
            </Suspense>
          )}

          {mapMode === '2D' && (
            <MapContainer
              center={[place.latitude, place.longitude]}
              zoom={13}
              scrollWheelZoom={true}
              style={{ height: '520px', width: '100%' }}
            >
              <MapResize center={placeCenter} />
              <TileLayer
                attribution="&copy; OpenStreetMap contributors"
                url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
              />
              <CircleMarker
                center={[place.latitude, place.longitude]}
                radius={8}
                pathOptions={{ color: '#1E2E25', fillColor: '#9AD13B', fillOpacity: 0.9 }}
              >
                <Popup>{place.name}, {place.state}</Popup>
              </CircleMarker>
            </MapContainer>
          )}

          <div className="map-caption">
            <span><Database size={13} /> OpenStreetMap</span>
            <span>Research visualization · Not a survey-grade model</span>
          </div>
        </section>}
        {active === 'analytics' && <Suspense fallback={<WorkspaceLoading />}><UrbanAnalytics /></Suspense>}
        {active === 'traffic' && <Suspense fallback={<WorkspaceLoading />}><TrafficIntelligence /></Suspense>}
        {active === 'mobility' && <Suspense fallback={<WorkspaceLoading />}><TrafficCommandCentre /></Suspense>}
        {active === 'scenario' && <Suspense fallback={<WorkspaceLoading />}><UrbanScenario /></Suspense>}
        {active === 'elevation' && <Suspense fallback={<WorkspaceLoading />}><ElevationMap /></Suspense>}
        {active === 'flood' && <Suspense fallback={<WorkspaceLoading />}><FloodMap /></Suspense>}
        {active === 'environment' && <Suspense fallback={<WorkspaceLoading />}><EnvironmentalIntelligence /></Suspense>}
        {active === 'energy' && <Suspense fallback={<WorkspaceLoading />}><EnergyIntelligence /></Suspense>}
        {active === 'satellite' && <Suspense fallback={<WorkspaceLoading />}><SatelliteIntelligence /></Suspense>}
        {active === 'emergency' && <Suspense fallback={<WorkspaceLoading />}><EmergencyIntelligence /></Suspense>}
        {active === 'agentic' && <Suspense fallback={<WorkspaceLoading />}><AgenticIntelligence /></Suspense>}
        {active === 'explainability' && <Suspense fallback={<WorkspaceLoading />}><TrafficExplainability /></Suspense>}

        {active === 'modules' && <section id="modules" className="panel">
          <div className="panel-heading">
            <div>
              <h2>Planning & intelligence</h2>
              <p>Modules switched on in config/urbantwin.json.</p>
            </div>
          </div>

          <div className="modules">
            {modules.map((module, index) => {
              const Icon = moduleIcons[index % moduleIcons.length]
              return (
                <article key={module.name}>
                  <div className="module-icon"><Icon size={22} /></div>
                  <h3>{module.name}</h3>
                  <span className="module-status">{module.status}</span>
                </article>
              )
            })}
          </div>
        </section>}

        {visibleRelated.length > 0 && <section className="panel related-panel" aria-label="Related research workspaces"><h3>Related <span className="tone-muted">research workspaces</span></h3><p>Explore complementary evidence. Each workspace retains its own data scope and assumptions.</p><div className="workspace-launcher">{visibleNavigation.filter(n => visibleRelated.includes(n.id)).map(n => <button key={n.id} onClick={() => { window.history.pushState(null, '', '#' + n.id); activateWorkspace(n.id) }}><n.icon size={20} /><span>{n.label}</span><ChevronRight size={16} /></button>)}</div></section>}
        <footer>
          <strong>UrbanTwin AI</strong>
          <span>Urban research and planning platform</span>
          <span>Research edition</span>
        </footer>
      </main>

      <dialog id="workspace-switcher" ref={switcher} className="workspace-switcher" aria-labelledby="workspace-switcher-title" onClose={() => setWorkspaceSearchOpen(false)} onClick={event => { if (event.target === event.currentTarget) setWorkspaceSearchOpen(false) }}>
        <div className="workspace-switcher-heading"><div><span className="eyebrow">URBANTWIN AI</span><h2 id="workspace-switcher-title">Find a workspace</h2></div><button type="button" className="workspace-switcher-close" aria-label="Close workspace search" onClick={() => setWorkspaceSearchOpen(false)}><X size={18} /></button></div>
        <label className="workspace-switcher-input"><Search size={18} /><span className="visually-hidden">Search workspaces</span><input autoFocus type="search" role="combobox" aria-autocomplete="list" aria-expanded={workspaceSearchOpen} aria-controls="workspace-search-results" aria-activedescendant={workspaceResults[workspaceSelection] ? `workspace-option-${workspaceResults[workspaceSelection].id}` : undefined} value={workspaceQuery} onChange={event => { setWorkspaceQuery(event.target.value); setWorkspaceSelection(0) }} onKeyDown={event => {
          if (event.key === 'ArrowDown' && workspaceResults.length) { event.preventDefault(); setWorkspaceSelection(index => Math.min(index + 1, workspaceResults.length - 1)) }
          if (event.key === 'ArrowUp' && workspaceResults.length) { event.preventDefault(); setWorkspaceSelection(index => Math.max(index - 1, 0)) }
          if (event.key === 'Enter' && workspaceResults[workspaceSelection]) { event.preventDefault(); openWorkspace(workspaceResults[workspaceSelection].id) }
        }} placeholder="Search by workspace name" /></label>
        <div id="workspace-search-results" className="workspace-switcher-results" role="listbox" aria-label="Matching workspaces">
          {workspaceResults.map((item, index) => {
            const Icon = item.icon
            return <button type="button" role="option" tabIndex={-1} id={`workspace-option-${item.id}`} key={item.id} aria-selected={index === workspaceSelection} onMouseMove={() => setWorkspaceSelection(index)} onClick={() => openWorkspace(item.id)}><Icon size={19} /><span>{item.label}</span>{item.id === active ? <small>Current</small> : recentWorkspaceIds.includes(item.id) ? <small>Recent</small> : <ChevronRight size={16} />}</button>
          })}
        </div>
        {!workspaceResults.length && <p className="workspace-switcher-empty" role="status">No workspace matches “{workspaceQuery}”.</p>}
        <div className="workspace-switcher-hint"><span><kbd>Esc</kbd> to close</span><span>Recent visits are saved in this browser</span></div>
      </dialog>

      <dialog id="customize-panel" ref={customizer} className="customize-panel" aria-labelledby="customize-title" onClose={() => setCustomizeOpen(false)} onClick={event => { if (event.target === event.currentTarget) setCustomizeOpen(false) }}>
        <div className="workspace-switcher-heading">
          <div><span className="eyebrow">Saved in this browser</span><h2 id="customize-title">Customize</h2></div>
          <button type="button" className="workspace-switcher-close" aria-label="Close customize panel" onClick={() => setCustomizeOpen(false)}><X size={18} /></button>
        </div>

        <div className="customize-body">
          <section>
            <h3>Colour style</h3>
            <div className="accent-options">
              {accents.map(accent => (
                <button type="button" key={accent.id} data-swatch={accent.id} aria-pressed={preferences.accent === accent.id} onClick={() => setPreferences(p => ({ ...p, accent: accent.id }))}>
                  <span className="swatch" aria-hidden="true"><i /><i /><i /></span>
                  <strong>{accent.name}</strong>
                  <small>{accent.note}</small>
                  {preferences.accent === accent.id && <span className="accent-check"><Check size={14} /></span>}
                </button>
              ))}
            </div>
          </section>

          <section>
            <h3>Appearance</h3>
            <div className="segmented">
              <button type="button" className={theme === 'light' ? 'selected' : ''} aria-pressed={theme === 'light'} onClick={() => setTheme('light')}><Sun size={16} /> Light</button>
              <button type="button" className={theme === 'dark' ? 'selected' : ''} aria-pressed={theme === 'dark'} onClick={() => setTheme('dark')}><Moon size={16} /> Dark</button>
            </div>
          </section>

          <section>
            <h3>Motion & feedback</h3>
            <ul className="module-switches">
              <li>
                <span><strong>Animations</strong><small>Entrances, hovers, counting numbers</small></span>
                <button type="button" role="switch" aria-checked={preferences.motion} aria-label="Animations" className="switch" onClick={() => setPreferences(p => ({ ...p, motion: !p.motion }))}><i /></button>
              </li>
              <li>
                <span><strong>Haptic feedback</strong><small>Light taps on phones</small></span>
                <button type="button" role="switch" aria-checked={preferences.haptics} aria-label="Haptic feedback" className="switch" onClick={() => setPreferences(p => ({ ...p, haptics: !p.haptics }))}><i /></button>
              </li>
            </ul>
          </section>

          <section>
            <h3>Workspaces</h3>
            <p className="customize-note">Hide modules you don't need. Modules switched off in <code>config/urbantwin.json</code> can't be turned on here.</p>
            <ul className="module-switches">
              {configurableModules.map(key => {
                const allowed = moduleEnabledInConfig(key)
                const on = allowed && !preferences.hidden.includes(key)
                return (
                  <li key={key}>
                    <span><strong>{MODULE_LABELS[key]}</strong>{!allowed && <small>Off in config</small>}</span>
                    <button type="button" role="switch" aria-checked={on} aria-label={`Show ${MODULE_LABELS[key]}`} disabled={!allowed} className="switch" onClick={() => toggleModule(key)}><i /></button>
                  </li>
                )
              })}
            </ul>
          </section>
        </div>

        <div className="customize-footer">
          <button type="button" className="pill-button" onClick={() => { setPreferences(defaultPreferences()); setTheme(config.appearance.theme === 'dark' ? 'dark' : 'light') }}><RotateCcw size={15} /> Reset to defaults</button>
          <button type="button" className="pill-button primary" onClick={() => setCustomizeOpen(false)}>Done</button>
        </div>
      </dialog>
    </div>
  )
}

export default App
