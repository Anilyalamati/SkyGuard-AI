import type { ApiResponse } from '../types/api'
import { getApiUrl } from '../utilities/env'

export async function apiRequest<T>(path: string, options?: RequestInit): Promise<ApiResponse<T>> {
  const response = await fetch(getApiUrl(path), options)

  if (!response.ok) {
    throw new Error(`API request failed (${response.status})`)
  }

  const data: T = await response.json()
  return { data, status: response.status }
}
