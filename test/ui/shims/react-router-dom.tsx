// Tiny hash-router stand-in for react-router-dom, used ONLY by the preview/test harness.
import React, { createContext, useContext, useEffect, useMemo, useState } from 'react'

interface Loc { path: string; search: string }
interface RouterCtx { loc: Loc; navigate: (to: string, opts?: { replace?: boolean }) => void }
const Router = createContext<RouterCtx>({ loc: { path: '/', search: '' }, navigate: () => undefined })

const read = (): Loc => {
  const h = window.location.hash.replace(/^#/, '') || '/'
  const i = h.indexOf('?')
  return i < 0 ? { path: h, search: '' } : { path: h.slice(0, i), search: h.slice(i) }
}

export function BrowserRouter({ children }: { children: React.ReactNode }) {
  const [loc, setLoc] = useState<Loc>(read())
  useEffect(() => {
    const on = () => setLoc(read())
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  // Plain hash assignment only: location.replace('#/x') inside a srcdoc iframe resolves against the parent URL.
  const navigate = (to: string) => {
    window.location.hash = to
  }
  return <Router.Provider value={{ loc, navigate }}>{children}</Router.Provider>
}

/* ---------- route matching ---------- */
interface RouteDef { path?: string; index?: boolean; element?: React.ReactNode; children?: React.ReactNode }
interface Flat { chain: RouteDef[]; full: string }

export function Route(_: RouteDef) { return null }

const join = (a: string, b?: string) => {
  if (!b) return a
  if (b.startsWith('/')) return b
  return (a === '/' ? '' : a) + '/' + b
}

function flatten(children: React.ReactNode, parent: string, chain: RouteDef[], out: Flat[]) {
  React.Children.forEach(children, (c) => {
    if (!React.isValidElement(c)) return
    const p = c.props as RouteDef
    const full = p.index ? parent : join(parent, p.path)
    const nextChain = [...chain, p]
    if (p.children) {
      flatten(p.children, full, nextChain, out)
    } else {
      out.push({ chain: nextChain, full })
    }
  })
}

function matchPattern(pattern: string, path: string): Record<string, string> | null {
  if (pattern === '*') return {}
  const a = pattern.split('/').filter(Boolean)
  const b = path.split('/').filter(Boolean)
  if (a.length !== b.length) return null
  const params: Record<string, string> = {}
  for (let i = 0; i < a.length; i++) {
    if (a[i].startsWith(':')) params[a[i].slice(1)] = decodeURIComponent(b[i])
    else if (a[i] !== b[i]) return null
  }
  return params
}

const ParamsCtx = createContext<Record<string, string>>({})
const OutletCtx = createContext<React.ReactNode>(null)

export function Routes({ children }: { children: React.ReactNode }) {
  const { loc } = useContext(Router)
  const flat = useMemo(() => {
    const out: Flat[] = []
    flatten(children, '/', [], out)
    return out
  }, [children])
  let best: { f: Flat; params: Record<string, string> } | null = null
  for (const f of flat) {
    const params = matchPattern(f.full, loc.path)
    if (params && (!best || (best.f.full === '*' && f.full !== '*'))) best = { f, params }
    if (best && best.f.full !== '*') break
  }
  if (!best) return null
  let node: React.ReactNode = null
  for (let i = best.f.chain.length - 1; i >= 0; i--) {
    const el = best.f.chain[i].element
    node = el === undefined ? node : <OutletCtx.Provider value={node}>{el}</OutletCtx.Provider>
  }
  return <ParamsCtx.Provider value={best.params}>{node}</ParamsCtx.Provider>
}

export const Outlet = () => <>{useContext(OutletCtx)}</>
export const useParams = () => useContext(ParamsCtx)
export const useNavigate = () => useContext(Router).navigate

export function Navigate({ to, replace }: { to: string; replace?: boolean }) {
  const { navigate } = useContext(Router)
  useEffect(() => navigate(to, { replace }), [to])
  return null
}

export function useSearchParams(): [URLSearchParams, (p: Record<string, string>, o?: { replace?: boolean }) => void] {
  const { loc, navigate } = useContext(Router)
  const sp = useMemo(() => new URLSearchParams(loc.search), [loc.search])
  const set = (p: Record<string, string>, o?: { replace?: boolean }) => {
    const q = new URLSearchParams(p).toString()
    navigate(loc.path + (q ? '?' + q : ''), o)
  }
  return [sp, set]
}

interface LinkProps extends Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, 'className'> { to: string; className?: string | ((s: { isActive: boolean }) => string) }

export function Link({ to, className, onClick, children, ...rest }: LinkProps) {
  const { navigate } = useContext(Router)
  return (
    <a
      {...rest}
      href={'#' + to}
      className={typeof className === 'function' ? className({ isActive: false }) : className}
      onClick={(e) => {
        onClick?.(e)
        if (e.defaultPrevented) return
        e.preventDefault()
        navigate(to)
      }}
    >
      {children}
    </a>
  )
}

export function NavLink({ to, end, className, ...rest }: LinkProps & { end?: boolean }) {
  const { loc } = useContext(Router)
  const isActive = end ? loc.path === to : loc.path === to || loc.path.startsWith(to + '/')
  return <Link to={to} {...rest} className={typeof className === 'function' ? className({ isActive }) : className} />
}
