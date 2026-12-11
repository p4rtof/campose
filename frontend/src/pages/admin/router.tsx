import { AnchorHTMLAttributes, createContext, useContext } from 'react'

export const ADMIN_PRODUCTION_ORIGIN = 'https://admin.campose.web.id'

export function isAdminHost(): boolean {
  if (typeof window === 'undefined') return false
  const host = window.location.hostname.toLowerCase()
  return host === 'admin.campose.web.id' || host.startsWith('admin.')
}

export function stripAdminPrefix(pathname: string): string {
  const withoutPrefix = pathname.replace(/^\/admin(?=\/|$)/, '') || '/'
  return withoutPrefix.replace(/\/+$/, '') || '/'
}

export function toAdminUrl(to: string): string {
  if (to.startsWith('http') || to.startsWith('//') || to.startsWith('#')) return to
  const cleanSub = to.startsWith('/admin')
    ? to.replace(/^\/admin(?=\/|$)/, '') || '/'
    : to.startsWith('/')
      ? to
      : `/${to}`
  if (isAdminHost()) return cleanSub
  return cleanSub === '/' ? '/admin' : `/admin${cleanSub}`
}

export const NavCtx = createContext<{ loc: string; navigate: (to: string, replace?: boolean) => void }>({
  loc: isAdminHost() ? '/' : '/admin',
  navigate: () => {},
})
export const useNav = () => useContext(NavCtx)

export function A({ to, children, onClick, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { to: string }) {
  const { navigate } = useNav()
  const target = toAdminUrl(to)

  return (
    <a
      href={target}
      {...rest}
      onClick={(e) => {
        onClick?.(e)
        if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0 || target.startsWith('http')) return
        e.preventDefault()
        navigate(target)
      }}
    >
      {children}
    </a>
  )
}
