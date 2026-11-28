export type UserRole = 'student' | 'teacher'
export type ClassStatus = 'pending' | 'completed'
export type ChatRole = 'student' | 'tutor' | 'teacher'
export type StudentStatus = 'active' | 'thinking' | 'stuck'

export interface User {
  id: string
  role: UserRole
  name: string
  username: string
  email: string
  group: string
  initials: string
  score?: number
}

export interface Classroom {
  id: string
  title: string
  subtitle: string
  course: string
  status: ClassStatus
  accessCode: string
  progress: number
  duration: string
  category: string
}

export interface ChatMessage {
  id: string
  role: ChatRole
  author: string
  content: string
  time: string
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
  getStudentClasses: (id: string) => `/students/${id}/classes`,
  validateAccessCode: '/validate-code',
  sendChatMessage: '/chat/message',
  getClassMonitor: (id: string) => `/teacher/class/${id}/monitor`,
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

function asRecord(value: unknown): BackendRecord | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? value as BackendRecord
    : null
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
  const group = user ? readString(user, 'group', 'group_name', 'groupName', 'class_name', 'school') : null

  const id = (user ? readString(user, 'id', 'user_id', 'userId', 'student_id', 'teacher_id') : null) ?? email

  return {
    id,
    role,
    name,
    username: email,
    email,
    group: group ?? (role === 'student' ? '1.º ESO - Grupo A' : 'Instituto Montserrat'),
    initials: (user ? readString(user, 'initials') : null) ?? deriveInitials(name),
    ...(score === undefined ? {} : { score }),
  }
}

export const authApi = {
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

const studentUser: User = {
  id: 'student-1',
  role: 'student',
  name: 'Lucía Fernández',
  username: 'lucia.fernandez',
  email: 'lucia.fernandez@example.com',
  group: '1.º ESO - Grupo A',
  initials: 'LF',
}

const teacherUser: User = {
  id: 'teacher-1',
  role: 'teacher',
  name: 'Marta Soler',
  username: 'marta.soler',
  email: 'marta.soler@example.com',
  group: 'Instituto Montserrat',
  initials: 'MS',
}

const classroomData: Classroom[] = [
  {
    id: 'loops-class',
    title: 'El misterio del bucle',
    subtitle: '¡Encuentra el error y salva al robot!',
    course: 'Bucles y repeticiones',
    status: 'pending',
    accessCode: '4829',
    progress: 0,
    duration: '20 min',
    category: 'Pensamiento lógico',
  },
  {
    id: 'conditionals-class',
    title: 'Decisiones en el laboratorio',
    subtitle: '¿Qué pasa si cambiamos la condición?',
    course: 'Condicionales',
    status: 'pending',
    accessCode: '4829',
    progress: 0,
    duration: '15 min',
    category: 'Retos de código',
  },
  {
    id: 'sequences-class',
    title: 'La receta imposible',
    subtitle: 'Ordena las instrucciones paso a paso.',
    course: 'Secuencias',
    status: 'completed',
    accessCode: '4829',
    progress: 100,
    duration: '18 min',
    category: 'Pensamiento lógico',
  },
]

const tutorPrompts = [
  '¡Buena observación! Antes de cambiar el código, ¿cuántas veces crees que se ejecutará este bucle?',
  'Piensa en la condición: ¿qué tendría que pasar para que el bucle se detuviera? Puedes seguir los valores paso a paso.',
  '¡Muy bien por probarlo! ¿Qué valor cambia en cada vuelta? Si no cambiara, ¿qué ocurriría?',
]

const initialMonitor: ClassMonitor = {
  activeStudents: 18,
  averageTime: '08:42',
  stuckCount: 3,
  stuckPattern: '3 alumnos atascados en el Reto 2: confunden la condición de salida del bucle',
  students: [
    {
      id: 'student-1',
      name: 'Lucía Fernández',
      initials: 'LF',
      group: '1.º ESO A',
      status: 'stuck',
      challenge: 2,
      elapsed: '08:42',
      lastMessage: 'No entiendo cuándo termina el bucle...',
      messages: [
        { id: 'm1', role: 'tutor', author: 'Aina · Tutora', content: '¡Hola, Lucía! Hoy ayudaremos a Bit a llegar al final del camino. ¿Qué crees que hace este bloque?', time: '10:14' },
        { id: 'm2', role: 'student', author: 'Lucía', content: '¿Repite avanzar 5 veces?', time: '10:15' },
        { id: 'm3', role: 'tutor', author: 'Aina · Tutora', content: '¡Exacto! Ahora fíjate en la condición: ¿qué crees que pasará cuando el contador llegue a 5?', time: '10:15' },
        { id: 'm4', role: 'student', author: 'Lucía', content: 'No entiendo cuándo termina el bucle...', time: '10:16' },
      ],
    },
    {
      id: 'student-2',
      name: 'Nicolás García',
      initials: 'NG',
      group: '1.º ESO A',
      status: 'active',
      challenge: 3,
      elapsed: '06:18',
      lastMessage: 'El resultado sería 12, ¿verdad?',
      messages: [
        { id: 'm5', role: 'tutor', author: 'Aina · Tutora', content: 'Si el valor inicial es 3 y lo sumamos tres veces, ¿qué resultado obtienes?', time: '10:11' },
        { id: 'm6', role: 'student', author: 'Nicolás', content: 'El resultado sería 12, ¿verdad?', time: '10:13' },
      ],
    },
    {
      id: 'student-3',
      name: 'Julia Pérez',
      initials: 'JP',
      group: '1.º ESO A',
      status: 'thinking',
      challenge: 1,
      elapsed: '02:05',
      lastMessage: 'Estoy pensando...',
      messages: [
        { id: 'm7', role: 'tutor', author: 'Aina · Tutora', content: 'Mira las instrucciones y explica qué hará primero el robot.', time: '10:18' },
      ],
    },
    {
      id: 'student-4',
      name: 'Pablo Roca',
      initials: 'PR',
      group: '1.º ESO A',
      status: 'active',
      challenge: 4,
      elapsed: '11:20',
      lastMessage: '¡Ya lo tengo! 🚀',
      messages: [
        { id: 'm8', role: 'tutor', author: 'Aina · Tutora', content: '¿Qué camino crees que seguirá el robot con este código?', time: '10:08' },
        { id: 'm9', role: 'student', author: 'Pablo', content: '¡Ya lo tengo! 🚀', time: '10:17' },
      ],
    },
  ],
}

function delay<T>(value: T, milliseconds = 180): Promise<T> {
  return new Promise((resolve) => window.setTimeout(() => resolve(value), milliseconds))
}

export const mockApi = {
  async login(payload: { role: UserRole; username: string; password: string }): Promise<User> {
    const user = payload.role === 'student' ? studentUser : teacherUser
    const username = payload.username || user.username
    return delay({ ...user, username, email: username })
  },

  async getStudentClasses(_studentId: string): Promise<Classroom[]> {
    return delay(classroomData.map((classroom) => ({ ...classroom })))
  },

  async validateAccessCode(_classId: string, code: string): Promise<boolean> {
    return delay(code.trim() === '4829', 240)
  },

  async sendChatMessage(payload: { classId: string; message: string; role?: ChatRole }): Promise<ChatMessage> {
    const role = payload.role ?? 'student'
    return delay({
      id: `message-${Date.now()}`,
      role,
      author: role === 'teacher' ? 'Tú · Profesora' : 'Tú',
      content: payload.message,
      time: new Date().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }),
    })
  },

  async getTutorReply(_classId: string, _message: string): Promise<ChatMessage> {
    return delay({
      id: `tutor-${Date.now()}`,
      role: 'tutor',
      author: 'Aina · Tutora',
      content: tutorPrompts[Math.floor(Math.random() * tutorPrompts.length)]!,
      time: new Date().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }),
    }, 420)
  },

  async getClassMonitor(_classId: string): Promise<ClassMonitor> {
    return delay({ ...initialMonitor, students: initialMonitor.students.map((student) => ({ ...student, messages: [...student.messages] })) })
  },
}