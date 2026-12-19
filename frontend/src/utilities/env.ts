export function getApiUrl(path: string): string {
  const baseUrl = import.meta.env.VITE_API_URL?.trim()

  if (!baseUrl) {
    throw new Error('VITE_API_URL is not configured.')
  }

  return `${baseUrl.replace(/\/+$/, '')}/${path.replace(/^\/+/, '')}`
}
