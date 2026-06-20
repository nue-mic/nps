import axios, { AxiosError, type AxiosInstance, type AxiosRequestConfig } from 'axios'
import type { Envelope } from './types'

const TOKEN_KEY = 'nps_saas_token'

export function getToken(): string {
  return localStorage.getItem(TOKEN_KEY) || ''
}
export function setToken(token: string) {
  localStorage.setItem(TOKEN_KEY, token)
}
export function clearToken() {
  localStorage.removeItem(TOKEN_KEY)
}

export const http: AxiosInstance = axios.create({
  baseURL: '/',
  timeout: 20000,
})

http.interceptors.request.use((config) => {
  const token = getToken()
  if (token) {
    config.headers = config.headers || {}
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

http.interceptors.response.use(
  (resp) => resp,
  (error: AxiosError<{ error?: { code?: string; message?: string } }>) => {
    const status = error.response?.status
    if (status === 401) {
      clearToken()
      const here = window.location.pathname
      if (!here.startsWith('/login')) {
        window.location.href = '/login'
      }
    }
    const apiErr = error.response?.data?.error
    const message = apiErr?.message || error.message || '请求失败'
    return Promise.reject(new Error(message))
  },
)

// 解包统一信封 { data, meta }
export async function apiGet<T>(url: string, config?: AxiosRequestConfig): Promise<Envelope<T>> {
  const resp = await http.get<Envelope<T>>(url, config)
  return resp.data
}

export async function apiPost<T>(url: string, body?: unknown, config?: AxiosRequestConfig): Promise<Envelope<T>> {
  const resp = await http.post<Envelope<T>>(url, body, config)
  return resp.data
}
