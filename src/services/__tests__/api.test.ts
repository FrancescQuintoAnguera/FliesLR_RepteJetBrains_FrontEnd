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

test('login uses the role and profile returned by the current-user endpoint', async () => {
  const calls: Array<{ url: string; method: string; authorization: string | null; body: string | null }> = []
  const originalFetch = globalThis.fetch
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window')
  let accessToken: string | null = null
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      localStorage: {
        getItem: () => accessToken,
        setItem: (_key: string, value: string) => { accessToken = value },
        removeItem: () => { accessToken = null },
      },
    },
  })
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const headers = new Headers(init?.headers)
    calls.push({
      url: String(input),
      method: init?.method ?? 'GET',
      authorization: headers.get('Authorization'),
      body: typeof init?.body === 'string' ? init.body : null,
    })
    const body = calls.length === 1
      ? { access_token: 'test-access-token', user: { role: 'teacher' } }
      : { data: { user: { id: 'student-1', full_name: 'Joan Student', email: 'joan@example.com', role: 'student' } } }
    return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } })
  }) as typeof globalThis.fetch

  try {
    const user = await authApi.login({ email: 'joan@example.com', password: 'secret' })

    assert.equal(user.role, 'student')
    assert.equal(user.name, 'Joan Student')
    assert.deepEqual(calls.map(({ url, method }) => [url.replace('http://127.0.0.1:8000', ''), method]), [
      ['/api/auth/login', 'POST'],
      ['/api/users/me', 'GET'],
    ])
    assert.deepEqual(JSON.parse(calls[0]!.body!), { email: 'joan@example.com', password: 'secret' })
    assert.equal(calls[1]!.authorization, 'Bearer test-access-token')
  } finally {
    globalThis.fetch = originalFetch
    if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow)
    else Reflect.deleteProperty(globalThis, 'window')
  }
})

test('task progress falls back to submissions when the progress endpoint is unavailable', async () => {
  const calls: Array<{ url: string; authorization: string | null }> = []
  const originalFetch = globalThis.fetch
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window')
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { localStorage: { getItem: () => 'test-access-token' } },
  })
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    calls.push({ url, authorization: new Headers(init?.headers).get('Authorization') })
    return calls.length === 1
      ? new Response('Not Found', { status: 404 })
      : new Response('[]', { status: 200, headers: { 'Content-Type': 'application/json' } })
  }) as typeof globalThis.fetch

  try {
    assert.deepEqual(await taskApi.getTaskProgress('task-1'), [])
    assert.deepEqual(calls.map(({ url }) => url.replace('http://127.0.0.1:8000', '')), [
      '/api/tasks/task-1/progress',
      '/api/tasks/task-1/submissions',
    ])
    assert.ok(calls.every(({ authorization }) => authorization === 'Bearer test-access-token'))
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
    title: 'Reto de prueba',
    description: 'Secuencia de bloques',
    total_points: 10,
    due_at: '2026-12-01T10:00:00Z',
    exercises: [{ title: 'Secuencia', prompt: 'Ordena dos bloques.', points: 10, reference_representation: representation }],
  }
  const gradePayload: TaskGradePayload = {
    answers: [{ exercise_id: 'exercise-1', is_correct: true, points_awarded: 10 }],
  }
  const submissionPayload = { answers: [{ exercise_id: 'exercise-1', representation }] }

  try {
    await taskApi.getTasks()
    await taskApi.getTask('task-1')
    await taskApi.createTask(taskPayload)
    await taskApi.updateTask('task-1', taskPayload)
    await taskApi.submitTask('task-1', submissionPayload)
    await taskApi.getTaskSubmissions('task-1')
    await taskApi.getMySubmissions('task-1')
    await taskApi.gradeSubmission('task-1', 'submission-1', gradePayload)
    await userApi.getUsers()

    assert.deepEqual(calls.map(({ url, method }) => [url.replace('http://127.0.0.1:8000', ''), method]), [
      ['/api/tasks', 'GET'],
      ['/api/tasks/task-1', 'GET'],
      ['/api/tasks', 'POST'],
      ['/api/tasks/task-1', 'PUT'],
      ['/api/tasks/task-1/submissions', 'POST'],
      ['/api/tasks/task-1/submissions', 'GET'],
      ['/api/tasks/task-1/submissions/me', 'GET'],
      ['/api/tasks/task-1/submissions/submission-1/grade', 'PATCH'],
      ['/api/users', 'GET'],
    ])
    assert.ok(calls.every((call) => call.authorization === 'Bearer test-access-token'))
    assert.deepEqual(JSON.parse(calls[2]!.body!), taskPayload)
    assert.deepEqual(JSON.parse(calls[4]!.body!), submissionPayload)
    assert.deepEqual(JSON.parse(calls[7]!.body!), gradePayload)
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