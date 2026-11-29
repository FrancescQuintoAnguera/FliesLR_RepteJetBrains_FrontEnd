import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ApiError, authApi, classApi, createProgramRepresentation, getUserSession, parseTaskDescription, saveUserSession, serializeTaskDescription, taskApi, userApi, type TaskGradePayload, type TaskWritePayload, type User } from '../api'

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

  const taskContent = {
    course: 'Programación',
    statement: 'Llega hasta la meta.',
    exercise_metadata: [{
      available_blocks: ['start', 'repeat', 'move'],
      expected_blocks: createProgramRepresentation(['start', 'repeat', 'move']),
    }],
  }
  assert.deepEqual(parseTaskDescription(serializeTaskDescription(taskContent)), taskContent)
})

test('auth token and user session migrate once from local storage into tab session storage', async () => {
  const originalFetch = globalThis.fetch
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window')
  const sessionValues = new Map<string, string>()
  const legacyValues = new Map<string, string>([
    ['impuls.accessToken', 'legacy-access-token'],
    ['impuls.userSession', JSON.stringify({ id: 'student-1', role: 'student', name: 'Alba Soler', username: 'alba', email: 'alba@example.test', group: '5.º A', initials: 'AS' })],
  ])
  const createStorage = (values: Map<string, string>) => ({
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value) },
    removeItem: (key: string) => { values.delete(key) },
  })
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { sessionStorage: createStorage(sessionValues), localStorage: createStorage(legacyValues) },
  })
  let authorization: string | null = null
  globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    authorization = new Headers(init?.headers).get('Authorization')
    return new Response('[]', { status: 200, headers: { 'Content-Type': 'application/json' } })
  }) as typeof globalThis.fetch

  try {
    const user = getUserSession()
    assert.equal(user?.id, 'student-1')
    assert.equal(sessionValues.has('impuls.userSession'), true)
    assert.equal(legacyValues.has('impuls.userSession'), false)

    await taskApi.getTasks()
    assert.equal(authorization, 'Bearer legacy-access-token')
    assert.equal(sessionValues.get('impuls.accessToken'), 'legacy-access-token')
    assert.equal(legacyValues.has('impuls.accessToken'), false)

    const updatedUser: User = { ...user!, name: 'Alba Soler Riera' }
    saveUserSession(updatedUser)
    assert.equal(JSON.parse(sessionValues.get('impuls.userSession') ?? '{}').name, 'Alba Soler Riera')
  } finally {
    globalThis.fetch = originalFetch
    if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow)
    else Reflect.deleteProperty(globalThis, 'window')
  }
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

test('task progress exposes activity fields without legacy scoring values', async () => {
  const originalFetch = globalThis.fetch
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window')
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { localStorage: { getItem: () => 'test-access-token' } },
  })
  globalThis.fetch = (async () => new Response(JSON.stringify([
    { student_id: 'student-1', student_name: 'Alba', role: 'student', points: 7, score: 6, completed_challenges: 2, elapsed_seconds: 45, current_step: 2, status: 'failed' },
    { studentId: 'student-2', full_name: 'Bruno', score: 4, completedChallenges: 1, elapsedSeconds: 30 },
    { id: 'progress-without-student-id', points: 99 },
  ]), { status: 200, headers: { 'Content-Type': 'application/json' } })) as typeof globalThis.fetch

  try {
    const progress = await taskApi.getTaskProgress('task-1')
    assert.deepEqual(progress, [
      { student_id: 'student-1', student_name: 'Alba', role: 'student', completed_challenges: 2, elapsed_seconds: 45, current_step: 2, status: 'failed' },
      { student_id: 'student-2', student_name: 'Bruno', role: 'student', completed_challenges: 1, elapsed_seconds: 30 },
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
    { id: 'grade-1', task_id: 'task-1', grade: '9', manual_grade: '10', score: '8', teacher_grade: '7', final_grade: '6', comment: 'Buen trabajo', teacher_comment: 'Otro comentario', graded_at: '2026-05-04T10:00:00Z' },
    { id: 'grade-2', task_id: 'task-1', score: 0, feedback: 'Sigue practicando', graded_at: '2026-05-04T11:00:00Z' },
    { id: 'grade-3', task_id: 'task-1', teacher_grade: '8', teacher_comment: 'Muy bien', gradedAt: '2026-05-04T12:00:00Z' },
    { id: 'grade-4', task_id: 'task-1', manual_grade: '10', status: 'pending', teacher_comment: 'Excelente' },
    { id: 'grade-5', task_id: 'task-1', teacher_grade: '7', feedback: 'Buen avance' },
    { id: 'grade-6', task_id: 'task-1', grade: null, status: 'pending' },
    { id: 'grade-7', task_id: 'task-1', grade: '', score: '8', nota: '8', status: 'pending' },
    { id: 'grade-8', task_id: 'task-1', evaluation: { grade: '7.5' }, status: 'pending' },
    { id: 'grade-9', task_id: 'task-1', grade: '', nota: '', status: 'pending' },
    { id: 'grade-10', task_id: 'task-1', auto_grade: '6.5', status: 'pending' },
    { id: 'grade-11', task_id: 'task-1', answers: [{ is_correct: true }, { is_correct: false }] },
    { id: 'grade-12', task_id: 'task-1', answers: [{ is_correct: true }, { is_correct: true }, { is_correct: false }] },
    { id: 'grade-13', task_id: 'task-1', answers: [{ is_correct: null }], feedback: 'Revisa el orden.' },
    { id: 'grade-14', task_id: 'task-1', answers: [{ is_correct: null }] },
  ]), { status: 200, headers: { 'Content-Type': 'application/json' } })) as typeof globalThis.fetch

  try {
    const submissions = await taskApi.getMySubmissions('task-1')
    assert.equal(submissions[0]?.grade, 9)
    assert.equal(submissions[0]?.comment, 'Buen trabajo')
    assert.equal(submissions[0]?.grading_status, 'graded')
    assert.equal(submissions[0]?.graded_at, '2026-05-04T10:00:00Z')
    assert.equal(Object.hasOwn(submissions[0]!, 'score_points'), false)
    assert.equal(submissions[1]?.grade, null)
    assert.equal(submissions[1]?.comment, 'Sigue practicando')
    assert.equal(submissions[2]?.grade, 8)
    assert.equal(submissions[2]?.comment, 'Muy bien')
    assert.equal(submissions[2]?.graded_at, '2026-05-04T12:00:00Z')
    assert.equal(submissions[3]?.grade, 10)
    assert.equal(submissions[3]?.grading_status, 'graded')
    assert.equal(submissions[3]?.status, 'graded')
    assert.equal(submissions[3]?.comment, 'Excelente')
    assert.equal(submissions[4]?.grade, 7)
    assert.equal(submissions[5]?.grade, null)
    assert.equal(submissions[5]?.grading_status, 'pending')
    assert.equal(submissions[6]?.grade, null)
    assert.equal(submissions[6]?.status, 'pending')
    assert.equal(submissions[7]?.grade, null)
    assert.equal(submissions[7]?.grading_status, 'pending')
    assert.equal(submissions[8]?.grade, null)
    assert.equal(submissions[8]?.grading_status, 'pending')
    assert.equal(submissions[9]?.grade, 6.5)
    assert.equal(submissions[9]?.status, 'graded')
    assert.equal(submissions[10]?.grade, 5)
    assert.equal(submissions[10]?.status, 'graded')
    assert.equal(submissions[11]?.grade, 6.7)
    assert.equal(submissions[11]?.status, 'graded')
    assert.equal(submissions[12]?.grade, null)
    assert.equal(submissions[12]?.status, 'graded')
    assert.equal(submissions[13]?.grade, null)
    assert.equal(submissions[13]?.status, 'pending')
  } finally {
    globalThis.fetch = originalFetch
    if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow)
    else Reflect.deleteProperty(globalThis, 'window')
  }
})

test('teacher submissions normalize global grades and comments before returning', async () => {
  const originalFetch = globalThis.fetch
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window')
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { localStorage: { getItem: () => 'test-access-token' } },
  })
  globalThis.fetch = (async () => new Response(JSON.stringify([
    {
      id: 'teacher-grade-1',
      student_id: 'student-1',
      student_name: 'Alba',
      student_email: 'alba@example.test',
      attempt_number: 1,
      submitted_at: '2026-05-04T10:00:00Z',
      grading_status: 'pending',
      score_points: null,
      points_added: 0,
      feedback: null,
      manual_grade: '10',
      teacher_comment: 'Revisado',
      answers: [],
    },
  ]), { status: 200, headers: { 'Content-Type': 'application/json' } })) as typeof globalThis.fetch

  try {
    const submissions = await taskApi.getTaskSubmissions('task-1', 'teacher')
    assert.equal(submissions[0]?.grade, 10)
    assert.equal(submissions[0]?.status, 'graded')
    assert.equal(submissions[0]?.grading_status, 'graded')
    assert.equal(submissions[0]?.comment, 'Revisado')
    assert.equal(submissions[0]?.feedback, 'Revisado')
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
    const responseBody = init?.method === 'PATCH'
      ? { id: 'submission-1', task_id: 'task-1', grade: '9', comment: 'Buen trabajo', status: 'pending' }
      : {}
    return new Response(JSON.stringify(responseBody), { status: 200, headers: { 'Content-Type': 'application/json' } })
  }) as typeof globalThis.fetch

  const representation = createProgramRepresentation(['start', 'move'])
  const taskPayload: TaskWritePayload = {
    class_id: 'class-1',
    title: 'Reto de prueba',
    description: 'Secuencia de bloques',
    due_at: '2026-12-01T10:00:00Z',
    exercises: [{ title: 'Secuencia', learning_objective: 'Ordenar bloques', prompt: 'Ordena dos bloques.', starter_representation: createProgramRepresentation([]), reference_representation: representation }],
  }
  const gradePayload: TaskGradePayload = {
    grade: 9,
    answers: [{ exercise_id: 'exercise-1', is_correct: true, feedback: 'Correcta.' }],
    feedback: 'Buen trabajo.',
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
    await taskApi.updateTaskProgress('task-1', { current_step: 2, elapsed_seconds: 24, status: 'active' })
    const gradedSubmission = await taskApi.gradeSubmission('task-1', 'submission-1', gradePayload)
    await userApi.getUsers()

    assert.equal(gradedSubmission.grade, 9)
    assert.equal(gradedSubmission.status, 'graded')
    assert.equal(gradedSubmission.comment, 'Buen trabajo')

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
      ['/api/tasks/task-1/progress', 'POST'],
      ['/api/tasks/task-1/submissions/submission-1/grade', 'PATCH'],
      ['/api/users', 'GET'],
    ])
    assert.ok(calls.every((call) => call.authorization === 'Bearer test-access-token'))
    assert.equal(new URL(calls[0]!.url).origin, 'http://127.0.0.1:8000')
    assert.deepEqual(JSON.parse(calls[2]!.body!), taskPayload)
    assert.deepEqual(JSON.parse(calls[4]!.body!), submissionPayload)
    assert.deepEqual(JSON.parse(calls[9]!.body!), { current_step: 2, elapsed_seconds: 24, points: 0, status: 'active' })
    assert.deepEqual(JSON.parse(calls[10]!.body!), gradePayload)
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

test('class endpoints use the documented routes, payloads, and bearer token', async () => {
  const calls: Array<{ url: string; method: string; authorization: string | null; body: string | null }> = []
  const originalFetch = globalThis.fetch
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window')
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { localStorage: { getItem: () => 'test-access-token' } },
  })
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    const path = new URL(url).pathname
    calls.push({
      url,
      method: init?.method ?? 'GET',
      authorization: new Headers(init?.headers).get('Authorization'),
      body: typeof init?.body === 'string' ? init.body : null,
    })
    if (init?.method === 'DELETE') return new Response(null, { status: 204 })
    const classRecord = { id: 'class-1', name: 'Robótica', teacher_id: 'teacher-1', created_at: '2026-11-28T10:00:00Z', student_ids: ['student-1'], student_count: 3 }
    const classWithoutCount = { id: 'class-2', name: 'Programación', teacher_id: 'teacher-1', created_at: '2026-11-28T11:00:00Z', student_ids: ['student-2', 'student-3'] }
    const body = path === '/api/classes/join'
      ? { id: 'class-1', name: 'Robótica', joined_at: '2026-11-28T10:00:00Z' }
      : path === '/api/classes' && init?.method !== 'POST'
        ? [classRecord, classWithoutCount]
        : classRecord
    return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } })
  }) as typeof globalThis.fetch

  const createPayload = { name: 'Robótica', password: 'clave-segura' }
  const updatePayload = { name: 'Robótica avanzada', password: 'clave-nueva' }
  const joinPayload = { name: '  Robótica  ', password: 'clave-segura' }
  try {
    const listedClasses = await classApi.listClasses()
    assert.equal(listedClasses[0]?.id, 'class-1')
    assert.equal(listedClasses[0]?.student_count, 3)
    assert.deepEqual(listedClasses[0]?.student_ids, ['student-1'])
    assert.equal(listedClasses[1]?.student_count, 2)
    assert.deepEqual(listedClasses[1]?.student_ids, ['student-2', 'student-3'])
    assert.equal((await classApi.createClass(createPayload)).id, 'class-1')
    const retrievedClass = await classApi.getClass('class-1')
    assert.equal(retrievedClass.student_count, 3)
    assert.deepEqual(retrievedClass.student_ids, ['student-1'])
    await classApi.updateClass('class-1', updatePayload)
    assert.equal((await classApi.joinClass(joinPayload)).joined_at, '2026-11-28T10:00:00Z')
    await classApi.deleteClass('class-1')
    await classApi.leaveClass('class-1')

    assert.deepEqual(calls.map(({ url, method }) => [new URL(url).pathname, method]), [
      ['/api/classes', 'GET'],
      ['/api/classes', 'POST'],
      ['/api/classes/class-1', 'GET'],
      ['/api/classes/class-1', 'PUT'],
      ['/api/classes/join', 'POST'],
      ['/api/classes/class-1', 'DELETE'],
      ['/api/classes/class-1/membership', 'DELETE'],
    ])
    assert.ok(calls.every((call) => call.authorization === 'Bearer test-access-token'))
    assert.deepEqual(JSON.parse(calls[1]!.body!), createPayload)
    assert.deepEqual(JSON.parse(calls[3]!.body!), updatePayload)
    assert.deepEqual(JSON.parse(calls[4]!.body!), { name: 'Robótica', password: 'clave-segura' })
  } finally {
    globalThis.fetch = originalFetch
    if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow)
    else Reflect.deleteProperty(globalThis, 'window')
  }
})

test('joining a class returns localized errors for invalid or conflicting requests', async () => {
  const originalFetch = globalThis.fetch
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window')
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { localStorage: { getItem: () => 'test-access-token' } },
  })
  const messages = new Map([
    [401, 'El nombre o la contraseña de la clase no son correctos.'],
    [404, 'No se ha encontrado una clase con ese nombre.'],
    [409, 'No se ha podido completar la inscripción. Comprueba si ya formas parte de esta clase.'],
    [422, 'Revisa el nombre de la clase y la contraseña.'],
  ])

  try {
    for (const [status, message] of messages) {
      globalThis.fetch = (async () => new Response('backend detail', { status })) as typeof globalThis.fetch
      await assert.rejects(classApi.joinClass({ name: ' Robótica ', password: 'clave' }), (error: unknown) => {
        assert.ok(error instanceof ApiError)
        assert.equal(error.status, status)
        assert.equal(error.message, message)
        return true
      })
    }
  } finally {
    globalThis.fetch = originalFetch
    if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow)
    else Reflect.deleteProperty(globalThis, 'window')
  }
})

test('student account registration uses the public student registration contract', async () => {
  const originalFetch = globalThis.fetch
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window')
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { localStorage: { getItem: () => 'teacher-access-token' } },
  })
  const requests: Array<{ url: string; method: string; authorization: string | null; body: string | null }> = []
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    requests.push({
      url: String(input),
      method: init?.method ?? 'GET',
      authorization: new Headers(init?.headers).get('Authorization'),
      body: typeof init?.body === 'string' ? init.body : null,
    })
    return new Response('{}', { status: 201, headers: { 'Content-Type': 'application/json' } })
  }) as typeof globalThis.fetch

  try {
    await userApi.createStudent({ full_name: 'Alba Soler', email: '  alba@example.test ', password: 'clave-segura', role: 'student' })
    const request = requests[0]
    assert.ok(request)
    assert.equal(new URL(request.url).pathname, '/api/auth/register')
    assert.equal(request.method, 'POST')
    assert.equal(request.authorization, null)
    assert.deepEqual(JSON.parse(request.body!), {
      email: 'alba@example.test',
      full_name: 'Alba Soler',
      password: 'clave-segura',
      role: 'student',
    })
  } finally {
    globalThis.fetch = originalFetch
    if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow)
    else Reflect.deleteProperty(globalThis, 'window')
  }
})