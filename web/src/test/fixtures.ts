import type { Goal } from '../api/types'

export function goal(overrides: Partial<Goal> = {}): Goal {
  return {
    id: 'g1',
    category: '',
    title: 'Run a 10k',
    description: '',
    status: 'active',
    target_date: '2027-06-30',
    points: 30,
    completed_at: null,
    from_chat: true,
    created_at: '2026-12-16T10:00:00Z',
    updated_at: '2026-12-16T10:00:00Z',
    ...overrides,
  }
}
