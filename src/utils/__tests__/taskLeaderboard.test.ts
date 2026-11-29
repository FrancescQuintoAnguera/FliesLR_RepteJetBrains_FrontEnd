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
    { student_id: 'active-1', completed_challenges: 1, elapsed_seconds: 40 },
    { student_id: 'active-2', completed_challenges: 2, elapsed_seconds: 35 },
    { student_id: 'teacher-1', role: 'teacher' },
    { student_id: 'active-1', role: 'admin' },
    { student_id: 'task-student', student_name: 'Alba', role: 'student', completed_challenges: 1, elapsed_seconds: 50 },
    { student_id: 'not-in-directory' },
  ]

  const leaderboard = buildTaskLeaderboard(users, taskEntries, makeUser('current'), 1, 25, 4)

  assert.deepEqual(leaderboard.map((entry) => entry.id), ['active-2', 'current', 'active-1', 'task-student'])
  assert.equal(leaderboard.find((entry) => entry.id === 'current')?.isCurrent, true)
  assert.equal(leaderboard.find((entry) => entry.id === 'inactive'), undefined)
})

test('leaderboard sorts by completed challenges and elapsed time', () => {
  const currentUser = makeUser('current')
  const users = [currentUser, makeUser('more-complete'), makeUser('faster'), makeUser('less-complete')]
  const taskEntries: TaskProgressEntry[] = [
    { student_id: 'more-complete', completed_challenges: 3, elapsed_seconds: 30 },
    { student_id: 'faster', completed_challenges: 2, elapsed_seconds: 8 },
    { student_id: 'current', completed_challenges: 2, elapsed_seconds: 14 },
    { student_id: 'less-complete', completed_challenges: 0, elapsed_seconds: 40 },
  ]

  const leaderboard = buildTaskLeaderboard(users, taskEntries, currentUser, 0, 90, 4)

  assert.deepEqual(leaderboard.map((entry) => entry.id), ['more-complete', 'faster', 'current', 'less-complete'])
})