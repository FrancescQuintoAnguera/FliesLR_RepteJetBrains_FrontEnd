import type { TaskProgressEntry, User } from '../services/api'

export interface TaskLeaderboardEntry {
  id: string
  name: string
  initials: string
  completedChallenges: number
  points: number
  elapsedSeconds: number | null
  submittedAt: string | null
  isCurrent: boolean
}

interface ParticipantProgress {
  id: string
  name: string
  initials: string
  points?: number
  completedChallenges?: number
  elapsedSeconds?: number
  submittedAt?: string | null
}

export function buildTaskLeaderboard(
  users: User[],
  taskEntries: TaskProgressEntry[],
  currentUser: User,
  currentProgress: number,
  currentElapsedSeconds: number,
  challengeCount: number,
): TaskLeaderboardEntry[] {
  const usersById = new Map(users.map((user) => [user.id, user]))
  const participantsById = new Map<string, ParticipantProgress>()

  for (const entry of taskEntries) {
    const directoryUser = usersById.get(entry.student_id)
    const isCurrentStudent = entry.student_id === currentUser.id && currentUser.role === 'student'
    const user = isCurrentStudent
      ? currentUser
      : directoryUser
    const entryRole = entry.role?.toLowerCase()
    if ((entry.student_id === currentUser.id && !isCurrentStudent)
      || directoryUser && directoryUser.role !== 'student'
      || entryRole && entryRole !== 'student'
      || !user && entryRole !== 'student') continue

    const name = user?.name ?? entry.student_name ?? entry.student_email ?? entry.student_id
    const initials = user?.initials ?? deriveInitials(name)

    const previous = participantsById.get(entry.student_id)
    participantsById.set(entry.student_id, {
      id: entry.student_id,
      name,
      initials,
      points: entry.points ?? entry.score ?? previous?.points,
      completedChallenges: entry.completed_challenges ?? entry.completedChallenges ?? entry.answers?.length ?? previous?.completedChallenges,
      elapsedSeconds: entry.elapsed_seconds ?? previous?.elapsedSeconds,
      submittedAt: entry.submitted_at ?? previous?.submittedAt ?? null,
    })
  }

  if (currentUser.role === 'student') {
    const currentParticipant = participantsById.get(currentUser.id)
    participantsById.set(currentUser.id, {
      id: currentUser.id,
      name: currentUser.name,
      initials: currentUser.initials,
      points: currentParticipant?.points,
      completedChallenges: Math.max(currentParticipant?.completedChallenges ?? 0, currentProgress),
      elapsedSeconds: currentParticipant?.elapsedSeconds ?? currentElapsedSeconds,
      submittedAt: currentParticipant?.submittedAt ?? null,
    })
  }

  return [...participantsById.values()].map(({ id, name, initials, points, completedChallenges, elapsedSeconds, submittedAt }) => ({
    id,
    name,
    initials,
    completedChallenges: Math.min(challengeCount, completedChallenges ?? 0),
    points: points ?? 0,
    elapsedSeconds: elapsedSeconds ?? null,
    submittedAt: submittedAt ?? null,
    isCurrent: id === currentUser.id,
  })).sort((first, second) => second.points - first.points
    || second.completedChallenges - first.completedChallenges
    || compareElapsedSeconds(first.elapsedSeconds, second.elapsedSeconds))
}

function compareElapsedSeconds(first: number | null, second: number | null): number {
  if (first === null) return second === null ? 0 : 1
  if (second === null) return -1
  return first - second
}

function deriveInitials(name: string): string {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]!.toLocaleUpperCase()).join('')
}