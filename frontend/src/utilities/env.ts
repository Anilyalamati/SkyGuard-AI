export function getApiUrl(path: string) {
  const base = import.meta.env.PROD ? import.meta.env.VITE_API_URL?.trim() : ''
  return (base || '').replace(/\/+$/, '') + '/' + path.replace(/^\/+/, '')
}
