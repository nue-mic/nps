import { apiGet, apiPost } from './api'

export interface Ticket {
  id: number
  user_id: number
  username: string
  subject: string
  category: string
  status: string
  last_reply_at: string
  created_at: string
}

export interface TicketMessage {
  id: number
  ticket_id: number
  from_admin: boolean
  author: string
  content: string
  created_at: string
}

export async function fetchTickets(admin = false): Promise<Ticket[]> {
  return (await apiGet<Ticket[]>(admin ? '/api/saas/admin/tickets' : '/api/saas/tickets')).data || []
}

export async function fetchTicket(id: number, admin = false): Promise<{ ticket: Ticket; messages: TicketMessage[] }> {
  return (await apiGet<{ ticket: Ticket; messages: TicketMessage[] }>(
    admin ? `/api/saas/admin/tickets/${id}` : `/api/saas/tickets/${id}`,
  )).data
}

export async function createTicket(input: { subject: string; category: string; content: string }) {
  return (await apiPost('/api/saas/tickets', input)).data
}

export async function replyTicket(id: number, content: string, admin = false) {
  return (await apiPost(admin ? `/api/saas/admin/tickets/${id}/actions/reply` : `/api/saas/tickets/${id}/actions/reply`, { content })).data
}

export async function closeTicket(id: number, admin = false) {
  return (await apiPost(admin ? `/api/saas/admin/tickets/${id}/actions/close` : `/api/saas/tickets/${id}/actions/close`)).data
}
