import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { TaskProgressEntry, User } from '../../services/api'
import { buildTaskLeaderboard } from '../taskLeaderboard'

function makeUser(id: string, role: User['role'] = 'student'): User {
  return {
    id,
    role,
    name: id,
    username: id,
    email: `${id}@example.test`,
    group: 'Alumnado',
    initials: id.slice(0, 2).toUpperCase(),
  }
}

test('leaderboard includes only students active in this task and always includes the current student', () => {
  const users = [makeUser('active-1'), makeUser('active-2'), makeUser('teacher-1', 'teacher'), makeUser('inactive')]
  const taskEntries: TaskProgressEntry[] = [
    { student_id: 'active-1', points: 3, completed_challenges: 1 },
    { student_id: 'active-2', score: 4, completed_challenges: 2 },
    { student_id: 'teacher-1', role: 'teacher', points: 100 },
    { student_id: 'active-1', role: 'admin', points: 99 },
    { student_id: 'task-student', student_name: 'Alba', role: 'student', points: 2, completed_challenges: 1 },
    { student_id: 'not-in-directory', points: 50 },
  ]

  const leaderboard = buildTaskLeaderboard(users, taskEntries, makeUser('current'), 1, 25, 4)

  assert.deepEqual(leaderboard.map((entry) => entry.id), ['active-2', 'active-1', 'task-student', 'current'])
  assert.equal(leaderboard.find((entry) => entry.id === 'current')?.isCurrent, true)
  assert.equal(leaderboard.find((entry) => entry.id === 'inactive'), undefined)
})

test('leaderboard preserves backend points and sorts by points, completed challenges, then elapsed time', () => {
  const currentUser = makeUser('current')
  const users = [currentUser, makeUser('more-complete'), makeUser('faster'), makeUser('highest-points')]
  const taskEntries: TaskProgressEntry[] = [
    { student_id: 'more-complete', points: 5, completed_challenges: 3, elapsed_seconds: 30 },
    { student_id: 'faster', score: 5, completed_challenges: 2, elapsed_seconds: 8 },
    { student_id: 'current', points: 5, completed_challenges: 2, elapsed_seconds: 14 },
    { student_id: 'highest-points', points: 6, completed_challenges: 0, elapsed_seconds: 40 },
  ]

  const leaderboard = buildTaskLeaderboard(users, taskEntries, currentUser, 0, 90, 4)

  assert.deepEqual(leaderboard.map((entry) => entry.id), ['highest-points', 'more-complete', 'faster', 'current'])
  assert.deepEqual(leaderboard.map((entry) => entry.points), [6, 5, 5, 5])
})