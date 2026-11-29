import assert from 'node:assert/strict'
import { test } from 'node:test'
import { authApi, createProgramRepresentation, parseTaskDescription, serializeTaskDescription, taskApi, userApi, type TaskGradePayload, type TaskWritePayload } from '../api'

test('task statements and topic metadata round-trip while legacy descriptions remain readable', () => {
  const content = {
    course: 'Pensamiento lógico',
    statement: 'Guía al robot hasta la meta.\nExplica cada decisión.',
  }

  assert.deepEqual(parseTaskDescription(serializeTaskDescription(content)), content)
  assert.deepEqual(parseTaskDescription('Descripción antigua del reto'), {
    course: '',
    statement: 'Descripción antigua del reto',
  })
})

test('task progress treats 403 and 404 as unavailable without querying teacher-only submissions', async () => {
  const calls: Array<{ url: string; authorization: string | null }> = []
  const originalFetch = globalThis.fetch
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window')
  const originalConsoleError = console.error
  const loggedErrors: unknown[][] = []
  console.error = (...args) => { loggedErrors.push(args) }
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { localStorage: { getItem: () => 'test-access-token' } },
  })

  try {
    for (const status of [403, 404]) {
      calls.length = 0
      globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        calls.push({ url, authorization: new Headers(init?.headers).get('Authorization') })
        return new Response('Unavailable', { status })
      }) as typeof globalThis.fetch

      assert.deepEqual(await taskApi.getTaskProgress('task-1'), [])
      assert.deepEqual(calls.map(({ url }) => new URL(url).pathname), ['/api/tasks/task-1/progress'])
      assert.ok(calls.every(({ authorization }) => authorization === 'Bearer test-access-token'))
      assert.deepEqual(loggedErrors, [])
    }
  } finally {
    globalThis.fetch = originalFetch
    console.error = originalConsoleError
    if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow)
    else Reflect.deleteProperty(globalThis, 'window')
  }
})

test('task progress normalizes task-specific points and elapsed fields from the backend', async () => {
  const originalFetch = globalThis.fetch
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window')
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { localStorage: { getItem: () => 'test-access-token' } },
  })
  globalThis.fetch = (async () => new Response(JSON.stringify([
    { student_id: 'student-1', student_name: 'Alba', role: 'student', points: 7, score: 6, completed_challenges: 2, elapsed_seconds: 45 },
    { studentId: 'student-2', full_name: 'Bruno', score: 4, completedChallenges: 1, elapsedSeconds: 30 },
    { id: 'progress-without-student-id', points: 99 },
  ]), { status: 200, headers: { 'Content-Type': 'application/json' } })) as typeof globalThis.fetch

  try {
    const progress = await taskApi.getTaskProgress('task-1')
    assert.deepEqual(progress, [
      { student_id: 'student-1', student_name: 'Alba', role: 'student', points: 7, score: 6, completed_challenges: 2, elapsed_seconds: 45 },
      { student_id: 'student-2', student_name: 'Bruno', score: 4, completed_challenges: 1, elapsed_seconds: 30 },
    ])
  } finally {
    globalThis.fetch = originalFetch
    if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow)
    else Reflect.deleteProperty(globalThis, 'window')
  }
})

test('user directory does not infer a student role when the backend omits role', async () => {
  const originalFetch = globalThis.fetch
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window')
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { localStorage: { getItem: () => 'test-access-token' } },
  })
  globalThis.fetch = (async () => new Response(JSON.stringify([
    { id: 'student-1', email: 'alba@example.test', full_name: 'Alba', role: 'student' },
    { id: 'teacher-1', email: 'teacher@example.test', full_name: 'Profesor', role: 'teacher' },
    { id: 'unknown-1', email: 'unknown@example.test', full_name: 'Sin rol' },
  ]), { status: 200, headers: { 'Content-Type': 'application/json' } })) as typeof globalThis.fetch

  try {
    const users = await userApi.getUsers()
    assert.deepEqual(users.map(({ id, role }) => [id, role]), [
      ['student-1', 'student'],
      ['teacher-1', 'teacher'],
    ])
  } finally {
    globalThis.fetch = originalFetch
    if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow)
    else Reflect.deleteProperty(globalThis, 'window')
  }
})

test('my submissions normalize grade, comment, and grading timestamp aliases', async () => {
  const originalFetch = globalThis.fetch
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window')
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { localStorage: { getItem: () => 'test-access-token' } },
  })
  globalThis.fetch = (async () => new Response(JSON.stringify([
    { id: 'grade-1', task_id: 'task-1', grade: 9, comment: 'Buen trabajo', graded_at: '2026-05-04T10:00:00Z' },
    { id: 'grade-2', task_id: 'task-1', score: 0, feedback: 'Sigue practicando', graded_at: '2026-05-04T11:00:00Z' },
    { id: 'grade-3', task_id: 'task-1', final_grade: 8, teacher_comment: 'Muy bien', gradedAt: '2026-05-04T12:00:00Z' },
  ]), { status: 200, headers: { 'Content-Type': 'application/json' } })) as typeof globalThis.fetch

  try {
    const submissions = await taskApi.getMySubmissions('task-1')
    assert.equal(submissions[0]?.grade, 9)
    assert.equal(submissions[0]?.comment, 'Buen trabajo')
    assert.equal(submissions[0]?.graded_at, '2026-05-04T10:00:00Z')
    assert.equal(submissions[1]?.grade, 0)
    assert.equal(submissions[1]?.comment, 'Sigue practicando')
    assert.equal(submissions[2]?.grade, 8)
    assert.equal(submissions[2]?.comment, 'Muy bien')
    assert.equal(submissions[2]?.graded_at, '2026-05-04T12:00:00Z')
  } finally {
    globalThis.fetch = originalFetch
    if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow)
    else Reflect.deleteProperty(globalThis, 'window')
  }
})

test('task and user requests use the backend routes, bearer token, and schema payloads', async () => {
  const calls: Array<{ url: string; method: string; authorization: string | null; body: string | null }> = []
  const originalFetch = globalThis.fetch
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window')
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { localStorage: { getItem: () => 'test-access-token' } },
  })
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const headers = new Headers(init?.headers)
    calls.push({
      url: String(input),
      method: init?.method ?? 'GET',
      authorization: headers.get('Authorization'),
      body: typeof init?.body === 'string' ? init.body : null,
    })
    return new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } })
  }) as typeof globalThis.fetch

  const representation = createProgramRepresentation(['start', 'move'])
  const taskPayload: TaskWritePayload = {
    class_id: 'class-1',
    title: 'Reto de prueba',
    description: 'Secuencia de bloques',
    total_points: 10,
    due_at: '2026-12-01T10:00:00Z',
    exercises: [{ title: 'Secuencia', prompt: 'Ordena dos bloques.', points: 10, reference_representation: representation }],
  }
  const gradePayload: TaskGradePayload = {
    grade: 10,
    answers: [{ exercise_id: 'exercise-1', is_correct: true }],
  }
  const submissionPayload = { answers: [{ exercise_id: 'exercise-1', representation }] }

  try {
    await taskApi.getTasks()
    await taskApi.getTask('task-1')
    await taskApi.createTask(taskPayload)
    await taskApi.updateTask('task-1', taskPayload)
    await taskApi.submitTask('task-1', submissionPayload)
    await taskApi.getTaskSubmissions('task-1', 'teacher')
    await taskApi.getTaskTracking('task-1', { search: 'Alba', status: 'pending' })
    await taskApi.getTaskSubmissionDetail('task-1', 'submission-1')
    await taskApi.getMySubmissions('task-1')
    await taskApi.gradeSubmission('task-1', 'submission-1', gradePayload)
    await userApi.getUsers()

    assert.deepEqual(calls.map(({ url, method }) => [new URL(url).pathname, method]), [
      ['/api/tasks', 'GET'],
      ['/api/tasks/task-1', 'GET'],
      ['/api/tasks', 'POST'],
      ['/api/tasks/task-1', 'PUT'],
      ['/api/tasks/task-1/submissions', 'POST'],
      ['/api/tasks/task-1/submissions', 'GET'],
      ['/api/tasks/task-1/tracking', 'GET'],
      ['/api/tasks/task-1/submissions/submission-1', 'GET'],
      ['/api/tasks/task-1/submissions/me', 'GET'],
      ['/api/tasks/task-1/submissions/submission-1/grade', 'PATCH'],
      ['/api/users', 'GET'],
    ])
    assert.ok(calls.every((call) => call.authorization === 'Bearer test-access-token'))
    assert.deepEqual(JSON.parse(calls[2]!.body!), taskPayload)
    assert.deepEqual(JSON.parse(calls[4]!.body!), submissionPayload)
    assert.deepEqual(JSON.parse(calls[9]!.body!), gradePayload)
    assert.deepEqual(representation.nodes, [
      { id: 'block-1', type: 'start', fields: {} },
      { id: 'block-2', type: 'move', fields: {} },
    ])
  } finally {
    globalThis.fetch = originalFetch
    if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow)
    else Reflect.deleteProperty(globalThis, 'window')
  }
})

test('teacher-only task submissions reject student callers without making a request', async () => {
  const originalFetch = globalThis.fetch
  let requestCount = 0
  globalThis.fetch = (async () => {
    requestCount += 1
    return new Response('[]', { status: 200 })
  }) as typeof globalThis.fetch

  try {
    await assert.rejects(taskApi.getTaskSubmissions('task-1', 'student'), /Solo el profesorado puede consultar todas las entregas/)
    assert.equal(requestCount, 0)
  } finally {
    globalThis.fetch = originalFetch
  }
})