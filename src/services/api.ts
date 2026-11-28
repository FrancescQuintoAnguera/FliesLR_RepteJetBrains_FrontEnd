export type UserRole = 'student' | 'teacher'
export type ClassStatus = 'pending' | 'completed'
export type ChatRole = 'student' | 'tutor' | 'teacher'
export type StudentStatus = 'active' | 'in_progress' | 'thinking' | 'stuck' | 'completed'

export interface User {
  id: string
  role: UserRole
  name: string
  username: string
  email: string
  group: string
  initials: string
  score?: number
  completedChallenges?: number
  elapsedSeconds?: number
}

export interface Classroom {
  id: string
  title: string
  subtitle: string
  course: string
  status: ClassStatus
  accessCode?: string
  progress: number
  duration: string
  category: string
  grade?: number
  totalPoints?: number
  dueAt?: string
  exercises?: TaskExercise[]
}

export interface ProgramBlock {
  id: string
  type: string
  fields?: Record<string, unknown>
}

export interface ProgramConnection {
  id: string
  source: string
  target: string
  source_port?: string | null
  target_port?: string | null
}

export interface ProgramRepresentation {
  version?: string
  nodes: ProgramBlock[]
  connections: ProgramConnection[]
}

export interface TaskExercise {
  id: string
  title: string
  learning_objective: string
  prompt: string
  points: number
  position: number
  starter_representation?: ProgramRepresentation | null
  reference_representation?: ProgramRepresentation | null
}

export interface TaskExerciseInput {
  title: string
  learning_objective?: string
  prompt: string
  points: number
  starter_representation?: ProgramRepresentation | null
  reference_representation: ProgramRepresentation
}

export interface Task {
  id: string
  title: string
  description: string
  total_points: number
  due_at: string
  exercises: TaskExercise[]
  created_by_id?: string
  created_at?: string
}

export interface TaskWritePayload {
  title: string
  description: string
  total_points: number
  due_at: string
  exercises: TaskExerciseInput[]
}

export interface TaskDescriptionContent {
  course: string
  statement: string
}

export interface TaskSubmissionAnswer {
  exercise_id: string
  representation: ProgramRepresentation
}

export interface TaskSubmissionPayload {
  answers: TaskSubmissionAnswer[]
}

export interface TaskSubmission {
  id: string
  task_id: string
  attempt_number: number
  submitted_at: string
  grading_status: string
  score_points: number | null
  best_score: number
  points_added: number
  attempts_remaining: number
  feedback?: string | null
  answers: Array<TaskSubmissionAnswer & { grading_status: string; points_awarded: number; feedback?: string | null }>
}

export interface TeacherTaskSubmission {
  id: string
  student_id: string
  student_name: string
  student_email: string
  attempt_number: number
  submitted_at: string
  grading_status: string
  score_points: number | null
  points_added: number
  feedback: string | null
  answers: Array<TaskSubmissionAnswer & { grading_status: string; is_correct: boolean | null; points_awarded: number; feedback: string | null }>
}

export interface ExerciseGradeInput {
  exercise_id: string
  is_correct: boolean
  points_awarded: number
  feedback?: string | null
}

export interface TaskGradePayload {
  answers: ExerciseGradeInput[]
  feedback?: string | null
}

export interface ChatMessage {
  id: string
  role: ChatRole
  author: string
  content: string
  time: string
}

export interface AiTutorChatMessage {
  role: 'user' | 'assistant'
  content: string
}

export interface AiTutorRequest {
  taskTitle: string
  taskStatement: string
  challengeNumber: number
  exerciseTitle: string
  exerciseStatement: string
  exerciseObjective: string
  blockTree: string
  history: AiTutorChatMessage[]
}

export interface MonitorStudent {
  id: string
  name: string
  initials: string
  group: string
  status: StudentStatus
  challenge: number
  elapsed: string
  lastMessage: string
  messages: ChatMessage[]
}

export interface ClassMonitor {
  activeStudents: number
  averageTime: string
  stuckCount: number
  stuckPattern: string
  students: MonitorStudent[]
}

export const apiEndpoints = {
  login: '/api/auth/login',
  getCurrentUser: '/api/users/me',
  getUsers: '/api/users',
  updateCurrentUser: '/api/users/me',
  tasks: '/api/tasks',
  task: (taskId: string) => `/api/tasks/${encodeURIComponent(taskId)}`,
  taskProgress: (taskId: string) => `/api/tasks/${encodeURIComponent(taskId)}/progress`,
  taskSubmissions: (taskId: string) => `/api/tasks/${encodeURIComponent(taskId)}/submissions`,
  myTaskSubmissions: (taskId: string) => `/api/tasks/${encodeURIComponent(taskId)}/submissions/me`,
  gradeSubmission: (taskId: string, submissionId: string) => `/api/tasks/${encodeURIComponent(taskId)}/submissions/${encodeURIComponent(submissionId)}/grade`,
} as const

export const API_BASE_URL = 'http://127.0.0.1:8000'

const accessTokenStorageKey = 'impuls.accessToken'

export interface LoginCredentials {
  email: string
  password: string
  role: UserRole
}

export class ApiError extends Error {
  readonly status: number

  constructor(status: number, message: string) {
    super(message)
    this.status = status
    this.name = 'ApiError'
  }
}

export class RoleMismatchError extends ApiError {
  constructor(selectedRole: UserRole, actualRole: UserRole) {
    const message = selectedRole === 'student' && actualRole === 'teacher'
      ? "Esta cuenta pertenece a un profesor. Selecciona 'Soy Profesor' arriba para entrar."
      : "Esta cuenta pertenece a un alumno. Selecciona 'Soy Alumno' arriba para entrar."
    super(403, message)
    this.name = 'RoleMismatchError'
  }
}

export class RoleVerificationError extends ApiError {
  constructor(message = 'No se pudo verificar el perfil de la cuenta.') {
    super(0, message)
    this.name = 'RoleVerificationError'
  }
}

export function clearAccessToken(): void {
  if (typeof window !== 'undefined') window.localStorage.removeItem(accessTokenStorageKey)
}

function getAccessToken(): string | null {
  return typeof window === 'undefined' ? null : window.localStorage.getItem(accessTokenStorageKey)
}

async function requestApi(path: string, init: RequestInit = {}, authenticated = true): Promise<Response> {
  const headers = new Headers(init.headers)
  headers.set('Accept', 'application/json')
  if (init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json')
  const accessToken = authenticated ? getAccessToken() : null
  if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`)

  const isLoginRequest = path === apiEndpoints.login
  let response: Response
  try {
    response = await fetch(`${API_BASE_URL}${path}`, { ...init, headers })
  } catch (error) {
    if (isLoginRequest) {
      console.error('Login request failed (network/CORS):', error)
      throw new ApiError(0, 'Error de conexión con el servidor.')
    }
    throw error
  }

  if (!response.ok) {
    const body = await response.text()
    const detail = body || response.statusText || 'Sin detalles adicionales.'
    console.error(`API request failed (HTTP ${response.status}): ${detail}`)

    const message = isLoginRequest
      ? [400, 401, 422].includes(response.status)
        ? 'Correo o contraseña incorrectos.'
        : `Error del servidor al iniciar sesión (HTTP ${response.status}).`
      : detail
    throw new ApiError(response.status, message)
  }
  return response
}

export function authenticatedFetch(path: string, init: RequestInit = {}): Promise<Response> {
  return requestApi(path, init)
}

type BackendRecord = Record<string, unknown>

function getArrayResponse(body: unknown): unknown[] {
  if (Array.isArray(body)) return body
  const root = asRecord(body)
  const data = root?.data
  const dataRecord = asRecord(data)
  if (Array.isArray(data)) return data
  if (Array.isArray(root?.items)) return root.items
  if (Array.isArray(root?.users)) return root.users
  if (Array.isArray(dataRecord?.items)) return dataRecord.items
  if (Array.isArray(dataRecord?.users)) return dataRecord.users
  return []
}

export function createProgramRepresentation(blockTypes: string[]): ProgramRepresentation {
  const nodes = blockTypes.map((type, index) => ({ id: `block-${index + 1}`, type, fields: {} }))
  const connections = nodes.slice(1).map((node, index) => ({
    id: `connection-${index + 1}`,
    source: nodes[index]!.id,
    target: node.id,
  }))
  return { version: '1', nodes, connections }
}

const taskDescriptionPrefix = '[[impuls-task:v1:'

export function serializeTaskDescription(content: TaskDescriptionContent): string {
  return `${taskDescriptionPrefix}${encodeURIComponent(content.course)}]]\n${content.statement}`
}

export function parseTaskDescription(description: string): TaskDescriptionContent {
  const match = /^\[\[impuls-task:v1:([^\]]*)\]\]\r?\n([\s\S]*)$/.exec(description)
  if (!match) return { course: '', statement: description }

  try {
    return { course: decodeURIComponent(match[1] ?? ''), statement: match[2] ?? '' }
  } catch {
    return { course: '', statement: description }
  }
}

function asRecord(value: unknown): BackendRecord | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? value as BackendRecord
    : null
}

export async function askAiTutor(context: AiTutorRequest): Promise<string> {
  const apiKey = import.meta.env?.VITE_IA_API_KEY?.trim()
  if (!apiKey) {
    throw new Error('La tutora IA no está configurada: falta la clave VITE_IA_API_KEY.')
  }

  const systemPrompt = [
    'Eres Aina · Tutora IA, una tutora de programación paciente y alentadora. Responde en español natural de España (Castellano), con un tono cercano y positivo.',
    'Analiza los bloques exactos que el alumno ha colocado y su orden, incluyendo la estructura anidada de los bloques de control. Guíale con preguntas socráticas o pistas concretas, sin revelar directamente la solución completa.',
    'Mantén cada respuesta concisa: entre 2 y 4 frases. Adapta tus preguntas al enunciado y al objetivo del ejercicio actual.',
    `Título de la tarea: ${context.taskTitle}`,
    `Enunciado general: ${context.taskStatement}`,
    `Reto ${context.challengeNumber} de 4 — ${context.exerciseTitle}`,
    `Enunciado del ejercicio: ${context.exerciseStatement}`,
    `Objetivo del ejercicio: ${context.exerciseObjective}`,
    'Árbol actual de bloques del alumno (la indentación representa bloques anidados):',
    context.blockTree,
  ].join('\n')

  let response: Response
  try {
    response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        temperature: 0.6,
        max_tokens: 280,
        messages: [
          { role: 'system', content: systemPrompt },
          ...context.history.slice(-6),
        ],
      }),
    })
  } catch {
    throw new Error('No se pudo conectar con OpenAI. Comprueba tu conexión e inténtalo de nuevo.')
  }

  let responseBody: unknown
  try {
    responseBody = await response.json()
  } catch {
    responseBody = null
  }

  if (!response.ok) {
    if (response.status === 401) {
      throw new Error('La clave de OpenAI no es válida o no está autorizada (HTTP 401). Revisa VITE_IA_API_KEY.')
    }
    if (response.status === 429) {
      throw new Error('OpenAI ha limitado las solicitudes o se ha agotado la cuota (HTTP 429). Inténtalo más tarde.')
    }
    throw new Error(`OpenAI no pudo atender la petición (error HTTP ${response.status}). Inténtalo de nuevo más tarde.`)
  }

  const root = asRecord(responseBody)
  const choices = root?.choices
  const firstChoice = Array.isArray(choices) ? asRecord(choices[0]) : null
  const message = asRecord(firstChoice?.message)
  const content = message?.content
  if (typeof content !== 'string' || !content.trim()) {
    throw new Error('Aina no ha podido generar una respuesta. Inténtalo de nuevo.')
  }
  return content.trim()
}

function readString(record: BackendRecord, ...keys: string[]): string | null {
  for (const key of keys) {
    const value = record[key]
    if (typeof value === 'string' && value.trim()) return value.trim()
    if (typeof value === 'number') return String(value)
  }
  return null
}

function readNumber(record: BackendRecord, ...keys: string[]): number | undefined {
  for (const key of keys) {
    const value = record[key]
    if (typeof value === 'number' && Number.isFinite(value)) return value
  }
  return undefined
}

function normalizeRole(value: string | null): UserRole | null {
  switch (value?.toLowerCase()) {
    case 'student':
    case 'alumno':
      return 'student'
    case 'teacher':
    case 'professor':
    case 'profesor':
      return 'teacher'
    default:
      return null
  }
}

function deriveInitials(name: string): string {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]!.toLocaleUpperCase()).join('')
}

function getBackendUser(responseBody: unknown): BackendRecord | null {
  const root = asRecord(responseBody)
  const data = asRecord(root?.data) ?? root
  return asRecord(data?.user)
    ?? asRecord(root?.user)
    ?? (data && (readString(data, 'email', 'full_name', 'role') !== null) ? data : null)
}

function getBackendRole(responseBody: unknown): UserRole | null {
  const user = getBackendUser(responseBody)
  return normalizeRole(user ? readString(user, 'role', 'user_role', 'userRole', 'type') : null)
}

function mapBackendUser(responseBody: unknown, fallbackEmail: string, role: UserRole): User {
  const user = getBackendUser(responseBody)
  const email = (user ? readString(user, 'email', 'username', 'user_name', 'sub') : null) ?? fallbackEmail
  const name = (user ? readString(user, 'full_name', 'fullName', 'name', 'display_name', 'displayName') : null) ?? email
  const score = user ? readNumber(user, 'score') : undefined
  const completedChallenges = user ? readNumber(user, 'completed_challenges', 'completedChallenges') : undefined
  const elapsedSeconds = user ? readNumber(user, 'elapsed_seconds', 'elapsedSeconds') : undefined
  const group = user ? readString(user, 'group', 'group_name', 'groupName', 'class_name', 'school') : null

  const id = (user ? readString(user, 'id', 'user_id', 'userId', 'student_id', 'teacher_id') : null) ?? email

  return {
    id,
    role,
    name,
    username: email,
    email,
    group: group ?? (role === 'student' ? 'Alumnado' : 'Espacio educativo'),
    initials: (user ? readString(user, 'initials') : null) ?? deriveInitials(name),
    ...(score === undefined ? {} : { score }),
    ...(completedChallenges === undefined ? {} : { completedChallenges }),
    ...(elapsedSeconds === undefined ? {} : { elapsedSeconds }),
  }
}

export const authApi = {
  async updateProfileName(name: string): Promise<void> {
    await requestApi(apiEndpoints.updateCurrentUser, {
      method: 'PATCH',
      body: JSON.stringify({ full_name: name }),
    })
  },

  async login(credentials: LoginCredentials): Promise<User> {
    clearAccessToken()
    const response = await requestApi(apiEndpoints.login, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: credentials.email, password: credentials.password }),
    }, false)
    let responseBody: unknown
    try {
      responseBody = await response.json()
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error)
      console.error(`Login response parsing failed (HTTP ${response.status}): ${detail}`)
      throw new ApiError(response.status, 'El servidor devolvió una respuesta de acceso no válida.')
    }
    const root = asRecord(responseBody)
    const data = asRecord(root?.data) ?? root
    const token = asRecord(data?.token) ?? asRecord(root?.token)
    const accessToken = readString(data ?? {}, 'access_token', 'accessToken')
      ?? readString(root ?? {}, 'access_token', 'accessToken')
      ?? readString(token ?? {}, 'access_token', 'accessToken')
      ?? readString(data ?? {}, 'token')
    if (!accessToken) {
      console.error(`Login response validation failed (HTTP ${response.status}): missing access_token`)
      throw new ApiError(response.status, 'El servidor no devolvió un token de acceso válido.')
    }

    if (typeof window !== 'undefined') window.localStorage.setItem(accessTokenStorageKey, accessToken)

    let profileBody = responseBody
    let actualRole = getBackendRole(profileBody)
    if (!actualRole) {
      try {
        const profileResponse = await requestApi(apiEndpoints.getCurrentUser)
        profileBody = await profileResponse.json()
        actualRole = getBackendRole(profileBody)
      } catch (error) {
        clearAccessToken()
        const detail = error instanceof Error ? error.message : String(error)
        console.error(`Login role verification failed: ${detail}`)
        throw new RoleVerificationError()
      }
    }

    if (!actualRole) {
      clearAccessToken()
      console.error('Login role verification failed: backend profile did not contain a supported role.')
      throw new RoleVerificationError('El servidor no devolvió un perfil con un rol válido.')
    }

    if (actualRole !== credentials.role) {
      clearAccessToken()
      throw new RoleMismatchError(credentials.role, actualRole)
    }

    return mapBackendUser(profileBody, credentials.email, actualRole)
  },
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await requestApi(path, init)
  return await response.json() as T
}

export const taskApi = {
  getTasks(): Promise<Task[]> {
    return requestJson<unknown>(apiEndpoints.tasks).then((body) => getArrayResponse(body) as Task[])
  },

  getTask(taskId: string): Promise<Task> {
    return requestJson<Task>(apiEndpoints.task(taskId))
  },

  createTask(payload: TaskWritePayload): Promise<Task> {
    return requestJson<Task>(apiEndpoints.tasks, { method: 'POST', body: JSON.stringify(payload) })
  },

  updateTask(taskId: string, payload: TaskWritePayload): Promise<Task> {
    return requestJson<Task>(apiEndpoints.task(taskId), { method: 'PUT', body: JSON.stringify(payload) })
  },

  submitTask(taskId: string, payload: TaskSubmissionPayload): Promise<TaskSubmission> {
    return requestJson<TaskSubmission>(apiEndpoints.taskSubmissions(taskId), { method: 'POST', body: JSON.stringify(payload) })
  },

  getTaskSubmissions(taskId: string): Promise<TeacherTaskSubmission[]> {
    return requestJson<unknown>(apiEndpoints.taskSubmissions(taskId)).then((body) => getArrayResponse(body) as TeacherTaskSubmission[])
  },

  async getTaskProgress(taskId: string): Promise<TeacherTaskSubmission[]> {
    try {
      const body = await requestJson<unknown>(apiEndpoints.taskProgress(taskId))
      const progress = getArrayResponse(body)
      if (progress.length) return progress as TeacherTaskSubmission[]
    } catch (error) {
      if (!(error instanceof ApiError) || error.status !== 404) throw error
    }
    return this.getTaskSubmissions(taskId)
  },

  getMySubmissions(taskId: string): Promise<TaskSubmission[]> {
    return requestJson<unknown>(apiEndpoints.myTaskSubmissions(taskId)).then((body) => getArrayResponse(body) as TaskSubmission[])
  },

  gradeSubmission(taskId: string, submissionId: string, payload: TaskGradePayload): Promise<TeacherTaskSubmission> {
    return requestJson<TeacherTaskSubmission>(apiEndpoints.gradeSubmission(taskId, submissionId), { method: 'PATCH', body: JSON.stringify(payload) })
  },
}

export const userApi = {
  async getUsers(): Promise<User[]> {
    const body = await requestJson<unknown>(apiEndpoints.getUsers)
    return getArrayResponse(body).flatMap((entry) => {
      const record = asRecord(entry)
      const email = record ? readString(record, 'email') : null
      const name = record ? readString(record, 'full_name', 'name') : null
      if (!record || !email || !name) return []

      const role = normalizeRole(readString(record, 'role', 'user_role', 'userRole', 'type')) ?? 'student'
      return [{
        ...mapBackendUser(record, email, role),
        id: readString(record, 'id', 'user_id') ?? email,
        score: readNumber(record, 'score') ?? 0,
      }]
    })
  },

  async getStudents(): Promise<User[]> {
    return (await this.getUsers()).filter((user) => user.role === 'student')
  },
}