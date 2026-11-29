<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { Activity, ArrowDown, ArrowLeft, ArrowRight, Bell, BookOpen, Check, ChevronDown, CircleHelp, Clock3, Copy, Download, Edit3, Filter, GraduationCap, MessageCircle, Plus, Search, Settings2, Sparkles, Users, X } from 'lucide-vue-next'
import type { ClassRecord, StudentStatus, Task, SchoolClass, TaskGradePayload, TaskWritePayload, TeacherTaskSubmission, User, UserDirectoryEntry, TaskTracking } from '../services/api'
import { ApiError, classApi, createProgramRepresentation, parseTaskDescription, serializeTaskDescription, taskApi, userApi } from '../services/api'
import ProfileModal from '../components/ProfileModal.vue'
import ScratchScriptBlock from '../components/ScratchScriptBlock.vue'
import { parseScratchBlockAnswer } from '../utils/scratchBlocks'

type SubmissionStudent = {
  id: string
  submissionId: string
  email: string
  name: string
  initials: string
  group: string
  status: StudentStatus
  challenge: number
  elapsed: string
  lastMessage: string
  grade?: number
  submittedAt: string
  answers: TeacherTaskSubmission['answers']
}

type ManagedTask = { id: string; title: string; subtitle: string; course: string; icon: string; isNew: false }
type ExerciseDraft = { title: string; prompt: string; objective: string }

const props = defineProps<{ user: User; createdTask?: Task | null }>()
const emit = defineEmits<{
  logout: []
  updateName: [name: string]
  createTask: [classId: string]
}>()

const tasks = ref<Task[]>([])
const students = ref<User[]>([])
const teacherClasses = ref<ClassRecord[]>([])
const classStudentDirectory = ref<UserDirectoryEntry[]>([])
const submissions = ref<TeacherTaskSubmission[]>([])
const tracking = ref<TaskTracking | null>(null)
const schoolClasses = ref<SchoolClass[]>([])
const activeClassId = ref('')
const selectedStudentId = ref('')
const loading = ref(true)
const loadError = ref('')
const grading = ref(false)
const showClassModal = ref(false)
const showClassManagement = ref(false)
const showStudentCreate = ref(false)
const showSchoolClassCreate = ref(false)
const showSchoolClassManagement = ref(false)
const showTaskClassSelection = ref(false)
const showCenterMenu = ref(false)
const showCenterSettings = ref(false)
const showShareModal = ref(false)
const showProfile = ref(false)
const showNotifications = ref(false)
const showHelp = ref(false)
const showChatMenu = ref(false)
const showGradeForm = ref(false)
const showChallengeDetails = ref(false)
const sidebarCollapsed = ref(false)
const currentCenter = computed(() => props.user.group || 'Centro educativo')
const classFilter = ref('')
const taskClassFilter = ref('all')
const selectedSchoolClassId = ref('')
const schoolClassPasswords = ref<Record<string, string>>({})
const schoolClassName = ref('')
const schoolClassPassword = ref('')
const schoolClassError = ref('')
const savingSchoolClass = ref(false)
const studentName = ref('')
const studentEmail = ref('')
const studentPassword = ref('')
const studentCreateError = ref('')
const creatingStudent = ref(false)
const editingSchoolClassId = ref('')
const editingSchoolClassName = ref('')
const editingSchoolClassPassword = ref('')
const newTaskClassId = ref('')
const editingClassId = ref('')
const editingClassTitle = ref('')
const editingClassCourse = ref('')
const editingClassStatement = ref('')
const selectedStatus = ref<'all' | 'active' | 'completed'>('all')
const sortByName = ref(false)
const toastMessage = ref('')
const newClassTitle = ref('')
const newClassCourse = ref('')
const newClassStatement = ref('')
const classCreated = ref(false)
const creatingClass = ref(false)
const newClassExercises = ref<ExerciseDraft[]>([])
const searchQuery = ref('')
const gradeInput = ref<number | string>('')
const gradeFeedback = ref('')
const gradeError = ref('')
const unreadCount = 0
const classroomOptions = computed<ManagedTask[]>(() => tasks.value.map((task) => ({
  id: task.id,
  title: task.title,
  subtitle: parseTaskDescription(task.description).statement,
  course: parseTaskDescription(task.description).course || task.exercises[0]?.learning_objective || 'Programación',
  icon: '✦',
  isNew: false,
})))
const allClasses = computed(() => classroomOptions.value)
const visibleManagedClasses = computed(() => allClasses.value.filter((item) => item.title.toLowerCase().includes(classFilter.value.toLowerCase())))
const visibleTaskOptions = computed(() => classroomOptions.value.filter((item) => taskClassFilter.value === 'all' || tasks.value.find((task) => task.id === item.id)?.class_id === taskClassFilter.value))
const selectedSchoolClass = computed(() => teacherClasses.value.find((item) => item.id === selectedSchoolClassId.value) ?? null)
const selectedSchoolClassStudentNames = computed(() => {
  const memberIds = selectedSchoolClass.value?.student_ids ?? []
  return memberIds.flatMap((memberId) => {
    const directoryEntry = classStudentDirectory.value.find((entry) => entry.id === memberId)
      ?? classStudentDirectory.value.find((entry) => entry.email.toLowerCase() === memberId.toLowerCase())
    const submission = submissions.value.find((entry) => entry.student_id === memberId)
    const name = directoryEntry?.name || submission?.student_name || submission?.student_email
    return name ? [name] : []
  })
})
const unresolvedSchoolClassStudentCount = computed(() => Math.max(0, (selectedSchoolClass.value?.student_ids.length ?? 0) - selectedSchoolClassStudentNames.value.length))
const activeTask = computed(() => tasks.value.find((task) => task.id === activeClassId.value) ?? null)
const activeSchoolClass = computed(() => teacherClasses.value.find((schoolClass) => schoolClass.id === activeTask.value?.class_id) ?? selectedSchoolClass.value)
const activeClass = computed(() => classroomOptions.value.find((task) => task.id === activeClassId.value) ?? {
  id: '', title: 'Sin retos disponibles', subtitle: '', course: '', icon: '✦', isNew: false as const,
})
const activeSubmissions = computed(() => submissions.value)
const latestSubmissions = computed(() => {
  const latest = new Map<string, TeacherTaskSubmission>()
  for (const submission of [...activeSubmissions.value].sort((first, second) => Date.parse(first.submitted_at) - Date.parse(second.submitted_at))) {
    latest.set(submission.student_id, submission)
  }
  return [...latest.values()]
})
const visibleStudents = computed<SubmissionStudent[]>(() => {
  const filtered = [...activeSubmissions.value]
    .sort((first, second) => Date.parse(second.submitted_at) - Date.parse(first.submitted_at))
    .map((submission) => {
      const user = students.value.find((student) => student.email.toLowerCase() === submission.student_email.toLowerCase())
      const isGraded = isSubmissionGraded(submission)
      const grade = getGlobalGrade(submission) ?? undefined
      return {
        id: submission.id,
        submissionId: submission.id,
        email: submission.student_email,
        name: user?.name ?? submission.student_name,
        initials: user?.initials ?? submission.student_name.split(/\s+/).slice(0, 2).map((part) => part[0] ?? '').join('').toLocaleUpperCase(),
        group: user?.group ?? 'Alumnado',
        status: isGraded ? 'completed' as const : 'in_progress' as const,
        challenge: submission.answers.length,
        elapsed: formatSubmittedAt(submission.submitted_at),
        lastMessage: submission.feedback || `Entrega recibida · intento ${submission.attempt_number}`,
        ...(grade === undefined ? {} : { grade }),
        submittedAt: submission.submitted_at,
        answers: submission.answers,
      }
    }).filter((student) => {
      const statusMatch = selectedStatus.value === 'all'
        || (selectedStatus.value === 'active' && student.status === 'in_progress')
        || (selectedStatus.value === 'completed' && student.status === 'completed')
      return statusMatch && `${student.name} ${student.email} ${student.lastMessage}`.toLowerCase().includes(searchQuery.value.toLowerCase())
    })
  return sortByName.value ? [...filtered].sort((first, second) => first.name.localeCompare(second.name, 'es')) : filtered
})
const selectedStudent = computed(() => visibleStudents.value.find((student) => student.id === selectedStudentId.value) ?? visibleStudents.value[0] ?? null)
const selectedSubmission = computed(() => activeSubmissions.value.find((submission) => submission.id === selectedStudent.value?.submissionId) ?? null)
const selectedAnswerViews = computed(() => selectedStudent.value?.answers.map((answer) => ({
  answer,
  blocks: parseScratchBlockAnswer(answer.representation),
})) ?? [])

watch(selectedStudentId, () => {
  const submission = selectedSubmission.value
  if (!submission) {
    gradeInput.value = ''
    gradeFeedback.value = ''
    return
  }
  gradeInput.value = getGlobalGrade(submission) ?? ''
  gradeFeedback.value = submission.comment ?? submission.feedback ?? ''
  gradeError.value = ''
}, { immediate: true })

function getGlobalGrade(submission: TeacherTaskSubmission | null): number | null {
  if (!submission) return null
  if (typeof submission.grade === 'number' && Number.isFinite(submission.grade)) return submission.grade
  const task = activeTask.value
  return submission.score_points !== null && task && task.total_points > 0
    ? Number((submission.score_points / task.total_points * 10).toFixed(1))
    : null
}

function isSubmissionGraded(submission: TeacherTaskSubmission | null): boolean {
  if (!submission) return false
  return getGlobalGrade(submission) !== null
    || ['graded', 'calificado', 'completed', 'auto_graded'].includes((submission.status ?? submission.grading_status).toLowerCase())
}

const statusNames: Record<StudentStatus, string> = { active: 'En curso', in_progress: 'Pendiente de nota', thinking: 'Pensando', stuck: 'Atascado', completed: 'Calificado' }
function enrolledStudentCount(schoolClass: ClassRecord | null | undefined): number {
  return schoolClass?.student_count ?? schoolClass?.student_ids.length ?? 0
}

function enrolledStudentLabel(schoolClass: ClassRecord): string {
  const count = enrolledStudentCount(schoolClass)
  return `${count} ${count === 1 ? 'alumno inscrito' : 'alumnos inscritos'}`
}

const participation = computed(() => {
  const enrolledCount = enrolledStudentCount(activeSchoolClass.value)
  return enrolledCount > 0 ? Math.min(100, Math.round((latestSubmissions.value.length / enrolledCount) * 100)) : 0
})
const dateLabel = new Date().toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' })
let submissionsRefreshTimer: number | undefined

onMounted(() => {
  void loadDashboard().then(async () => {
    const task = props.createdTask
    if (!task || !tasks.value.some((entry) => entry.id === task.id)) return
    selectedSchoolClassId.value = task.class_id ?? selectedSchoolClassId.value
    taskClassFilter.value = task.class_id ?? 'all'
    newTaskClassId.value = task.class_id ?? ''
    await selectTask(task.id)
  })
  submissionsRefreshTimer = window.setInterval(() => {
    if (activeClassId.value && !loading.value && !grading.value) void refreshSubmissions(activeClassId.value)
  }, 15000)
})

onUnmounted(() => {
  if (submissionsRefreshTimer !== undefined) window.clearInterval(submissionsRefreshTimer)
})

async function loadDashboard() {
  loading.value = true
  loadError.value = ''
  try {
    const [tasksResult, classesResult, usersResult, directoryResult] = await Promise.allSettled([
      taskApi.getTasks(),
      classApi.listClasses(),
      userApi.getUsers(),
      userApi.getClassStudentDirectory(),
    ])
    if (tasksResult.status === 'rejected') throw tasksResult.reason
    tasks.value = tasksResult.value
    teacherClasses.value = classesResult.status === 'fulfilled' ? classesResult.value : []
    if (classesResult.status === 'rejected') console.warn('Could not load teacher classes.', classesResult.reason)
    classStudentDirectory.value = directoryResult.status === 'fulfilled' ? directoryResult.value : []
    if (directoryResult.status === 'rejected') console.warn('Could not resolve class student names.', directoryResult.reason)
    const teacherEmail = props.user.email.trim().toLowerCase()
    students.value = usersResult.status === 'fulfilled'
      ? usersResult.value.filter((student) => student.role === 'student' && student.id !== props.user.id && student.email.trim().toLowerCase() !== teacherEmail)
      : []
    if (usersResult.status === 'rejected') console.warn('Could not load the student directory.', usersResult.reason)
    if (!teacherClasses.value.some((item) => item.id === selectedSchoolClassId.value)) selectedSchoolClassId.value = teacherClasses.value[0]?.id ?? ''
    taskClassFilter.value = selectedSchoolClassId.value || 'all'
    newTaskClassId.value = selectedSchoolClassId.value
    activeClassId.value = tasks.value.find((task) => task.class_id === selectedSchoolClassId.value)?.id ?? tasks.value[0]?.id ?? ''
    await loadSubmissions(activeClassId.value)
  } catch (error) {
    console.error('Could not load teacher tasks.', error)
    loadError.value = 'No se pudieron cargar los retos del servidor.'
  } finally {
    loading.value = false
  }
}

async function loadSubmissions(taskId: string) {
  if (props.user.role !== 'teacher') return
  const [taskSubmissions, taskTracking] = taskId
    ? await Promise.all([
        taskApi.getTaskSubmissions(taskId, props.user.role),
        taskApi.getTaskTracking(taskId),
      ])
    : [[], null]
  if (taskId !== activeClassId.value) return
  submissions.value = taskSubmissions
  tracking.value = taskTracking
  selectedStudentId.value = latestSubmissionId()
}

async function refreshSubmissions(taskId: string) {
  if (props.user.role !== 'teacher') return
  const selectedSubmissionId = selectedStudentId.value
  try {
    const [taskSubmissions, taskTracking] = await Promise.all([
      taskApi.getTaskSubmissions(taskId, props.user.role),
      taskApi.getTaskTracking(taskId),
    ])
    if (taskId !== activeClassId.value) return
    submissions.value = taskSubmissions
    tracking.value = taskTracking
    selectedStudentId.value = taskSubmissions.some((submission) => submission.id === selectedSubmissionId)
      ? selectedSubmissionId
      : latestSubmissionId()
  } catch (error) {
    console.warn(`Could not refresh submissions for task ${taskId}.`, error)
  }
}

function latestSubmissionId() {
  const first = [...submissions.value]
    .sort((firstSubmission, secondSubmission) => Date.parse(secondSubmission.submitted_at) - Date.parse(firstSubmission.submitted_at))[0]
  return first?.id ?? ''
}

async function selectTask(taskId: string) {
  activeClassId.value = taskId
  loadError.value = ''
  try {
    await loadSubmissions(taskId)
  } catch (error) {
    console.error(`Could not load submissions for task ${taskId}.`, error)
    submissions.value = []
    loadError.value = 'No se pudieron cargar las entregas de este reto.'
  }
}

async function selectSchoolClass(schoolClass: ClassRecord) {
  selectedSchoolClassId.value = schoolClass.id
  taskClassFilter.value = schoolClass.id
  newTaskClassId.value = schoolClass.id
  const firstTask = tasks.value.find((task) => task.class_id === schoolClass.id)
  await selectTask(firstTask?.id ?? '')
}

async function filterTasksByClass(event: Event) {
  const classId = (event.target as HTMLSelectElement).value
  taskClassFilter.value = classId
  if (classId !== 'all') {
    selectedSchoolClassId.value = classId
    newTaskClassId.value = classId
  }
  const firstTask = tasks.value.find((task) => classId === 'all' || task.class_id === classId)
  await selectTask(firstTask?.id ?? '')
}

function beginTaskCreation() {
  if (!teacherClasses.value.length) {
    showToast('Crea una clase antes de crear un reto.')
    showSchoolClassCreate.value = true
    return
  }
  if (!teacherClasses.value.some((schoolClass) => schoolClass.id === newTaskClassId.value)) {
    newTaskClassId.value = activeTask.value?.class_id ?? selectedSchoolClassId.value ?? teacherClasses.value[0]?.id ?? ''
  }
  if (!newTaskClassId.value) newTaskClassId.value = teacherClasses.value[0]?.id ?? ''
  emit('createTask', newTaskClassId.value)
}

function continueTaskCreation() {
  if (!teacherClasses.value.some((schoolClass) => schoolClass.id === newTaskClassId.value)) {
    showToast('Selecciona una clase para guardar el reto.')
    return
  }
  showTaskClassSelection.value = false
  showClassModal.value = true
}

function formatSubmittedAt(value: string) {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' })
}

const exerciseTemplates: (ExerciseDraft & { blocks: string[] })[] = [
  { title: 'El robot que nunca se detiene', prompt: 'Guía a Bit por el pasillo, gira si detecta un obstáculo y después avanza.', objective: 'Repite la comprobación; si hay obstáculo, gira y después avanza.', blocks: ['start', 'repeat', 'obstacle', 'turn', 'move'] },
  { title: 'Una condición para las plantas', prompt: 'Al iniciar, repite 5 veces: lee la humedad y, si la planta está seca, riégala; después espera 1 segundo.', objective: 'Ordena los bloques para iniciar, repetir cinco veces, leer la humedad, regar solo si está seca y esperar 1 segundo.', blocks: ['start', 'repeat', 'check', 'dry', 'water', 'wait'] },
  { title: '¿Cuántos puntos aparecerán?', prompt: 'Inicializa el marcador en 2, suma 2 puntos durante tres repeticiones y muestra el resultado al terminar.', objective: 'Pon los puntos a 2, repite tres veces la suma de 2 puntos y muestra el resultado al final.', blocks: ['start', 'set', 'repeat', 'add', 'show'] },
  { title: 'El camino hasta la bandera', prompt: 'Ayuda a Bit a llegar a la bandera: avanza, salta si encuentra la roca y gira hacia la meta.', objective: 'Bit debe avanzar, comprobar si hay una roca, saltarla y girar hacia la bandera.', blocks: ['start', 'move', 'obstacle', 'jump', 'turn'] },
]

newClassExercises.value = exerciseTemplates.map(({ title, prompt, objective }) => ({ title, prompt, objective }))

function makeTaskPayload(title: string, course: string, statement: string, task?: Task, classId?: string | null): TaskWritePayload {
  const resolvedClassId = task?.class_id ?? classId ?? selectedSchoolClassId.value
  if (!resolvedClassId) throw new Error('Selecciona una clase para guardar el reto.')
  const exercises = task ? task.exercises.map((exercise) => ({
    title: exercise.title,
    learning_objective: exercise.learning_objective,
    prompt: exercise.prompt,
    ...(exercise.starter_representation ? { starter_representation: exercise.starter_representation } : {}),
    reference_representation: exercise.reference_representation ?? createProgramRepresentation([]),
  })) : newClassExercises.value.map((exercise, index) => ({
    title: exercise.title.trim(),
    learning_objective: exercise.objective.trim() || course || 'Programación',
    prompt: exercise.prompt.trim(),
    reference_representation: createProgramRepresentation(exerciseTemplates[index]?.blocks ?? []),
  }))
  const taskMetadata = task ? parseTaskDescription(task.description) : null
  return {
    class_id: resolvedClassId,
    title,
    description: serializeTaskDescription({
      course,
      statement,
      ...(taskMetadata?.exercise_metadata ? { exercise_metadata: taskMetadata.exercise_metadata } : {}),
    }),
    due_at: task?.due_at ?? new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
    exercises,
  }
}

async function createClass() {
  const title = newClassTitle.value.trim()
  const course = newClassCourse.value.trim()
  const statement = newClassStatement.value.trim()
  if (!title || !statement || creatingClass.value) return
  if (!teacherClasses.value.some((schoolClass) => schoolClass.id === newTaskClassId.value)) {
    showToast('Selecciona una clase para guardar el reto.')
    return
  }
  creatingClass.value = true
  try {
    const task = await taskApi.createTask(makeTaskPayload(title, course, statement, undefined, newTaskClassId.value || null))
    tasks.value = [...tasks.value, task]
    activeClassId.value = task.id
    submissions.value = []
    selectedStudentId.value = ''
    classCreated.value = true
    newClassTitle.value = ''
    newClassCourse.value = ''
    newClassStatement.value = ''
    newClassExercises.value = exerciseTemplates.map(({ title: exerciseTitle, prompt, objective }) => ({ title: exerciseTitle, prompt, objective }))
    showToast('El reto se ha guardado en el servidor.')
    window.setTimeout(() => {
      classCreated.value = false
      showClassModal.value = false
    }, 900)
  } catch (error) {
    console.error('Could not create task.', error)
    showToast('No se pudo guardar el reto. Revisa los datos e inténtalo de nuevo.')
  } finally {
    creatingClass.value = false
  }
}

async function createStudent() {
  const name = studentName.value.trim()
  const email = studentEmail.value.trim()
  const password = studentPassword.value
  studentCreateError.value = ''
  if (!name || !email || password.length < 8 || password.length > 128) {
    studentCreateError.value = 'Escribe el nombre, un correo válido y una contraseña de entre 8 y 128 caracteres.'
    return
  }
  if (creatingStudent.value) return

  creatingStudent.value = true
  try {
    await userApi.createStudent({ full_name: name, email, password, role: 'student' })
    studentName.value = ''
    studentEmail.value = ''
    studentPassword.value = ''
    showStudentCreate.value = false
    await loadDashboard()
    showToast('La cuenta del alumno se ha creado correctamente.')
  } catch (error) {
    console.error('Could not create student account.', error)
    studentCreateError.value = error instanceof ApiError && [409, 422].includes(error.status)
      ? error.message
      : 'No se pudo crear la cuenta. Comprueba los datos e inténtalo de nuevo.'
  } finally {
    creatingStudent.value = false
  }
}

function getSchoolClassError(error: unknown, action: 'create' | 'join' | 'update' | 'delete'): string {
  if (error instanceof ApiError) {
    if (error.status === 401) return action === 'join' ? 'El nombre o la contraseña de la clase no son correctos.' : 'Tu sesión ha caducado. Vuelve a iniciar sesión.'
    if (error.status === 404) return action === 'join' ? 'No se ha encontrado una clase con ese nombre.' : 'No se ha encontrado la clase.'
    if (error.status === 422) return action === 'join' ? 'Revisa el nombre y la contraseña de la clase.' : 'Revisa los datos: la contraseña debe tener al menos 8 caracteres.'
  }
  return action === 'join' ? 'No se pudo completar la operación. Comprueba los datos e inténtalo de nuevo.' : 'No se pudo guardar la clase. Inténtalo de nuevo.'
}

async function createSchoolClass() {
  const name = schoolClassName.value.trim()
  const password = schoolClassPassword.value
  schoolClassError.value = ''
  if (!name || name.length > 120) {
    schoolClassError.value = 'Escribe un nombre de clase de hasta 120 caracteres.'
    return
  }
  if (password.length < 8 || password.length > 128) {
    schoolClassError.value = 'La contraseña debe tener entre 8 y 128 caracteres.'
    return
  }
  if (savingSchoolClass.value) return
  savingSchoolClass.value = true
  try {
    const created = await classApi.createClass({ name, password })
    teacherClasses.value = [...teacherClasses.value, created]
    schoolClassPasswords.value = { ...schoolClassPasswords.value, [created.id]: password }
    selectedSchoolClassId.value = created.id
    taskClassFilter.value = created.id
    newTaskClassId.value = created.id
    activeClassId.value = tasks.value.find((task) => task.class_id === created.id)?.id ?? ''
    submissions.value = []
    selectedStudentId.value = ''
    schoolClassName.value = ''
    schoolClassPassword.value = ''
    showSchoolClassCreate.value = false
    editingSchoolClassId.value = created.id
    editingSchoolClassName.value = created.name
    editingSchoolClassPassword.value = ''
    showSchoolClassManagement.value = true
    showToast('La clase se ha creado correctamente.')
  } catch (error) {
    schoolClassError.value = getSchoolClassError(error, 'create')
  } finally {
    savingSchoolClass.value = false
  }
}

function beginEditingSchoolClass() {
  const schoolClass = selectedSchoolClass.value
  if (!schoolClass) return
  editingSchoolClassId.value = schoolClass.id
  editingSchoolClassName.value = schoolClass.name
  editingSchoolClassPassword.value = ''
  schoolClassError.value = ''
  showSchoolClassManagement.value = true
}

function openSchoolClassManagement() {
  if (selectedSchoolClass.value) {
    beginEditingSchoolClass()
    return
  }
  schoolClassError.value = ''
  showSchoolClassManagement.value = true
}

async function updateSchoolClass() {
  const schoolClass = selectedSchoolClass.value
  const name = editingSchoolClassName.value.trim()
  const password = editingSchoolClassPassword.value
  schoolClassError.value = ''
  if (!schoolClass || !name || name.length > 120) {
    schoolClassError.value = 'Escribe un nombre de clase de hasta 120 caracteres.'
    return
  }
  if (password && (password.length < 8 || password.length > 128)) {
    schoolClassError.value = 'La nueva contraseña debe tener entre 8 y 128 caracteres.'
    return
  }
  if (savingSchoolClass.value) return
  savingSchoolClass.value = true
  try {
    const payload = { name, ...(password ? { password } : {}) }
    const updated = await classApi.updateClass(schoolClass.id, payload)
    teacherClasses.value = teacherClasses.value.map((item) => item.id === updated.id ? updated : item)
    if (password) schoolClassPasswords.value = { ...schoolClassPasswords.value, [updated.id]: password }
    editingSchoolClassId.value = ''
    editingSchoolClassPassword.value = ''
    showSchoolClassManagement.value = false
    showToast('Se han guardado los cambios de la clase.')
  } catch (error) {
    schoolClassError.value = getSchoolClassError(error, 'update')
  } finally {
    savingSchoolClass.value = false
  }
}

async function deleteSchoolClass() {
  const schoolClass = selectedSchoolClass.value
  if (!schoolClass || !window.confirm(`¿Seguro que quieres eliminar la clase «${schoolClass.name}»?`)) return
  try {
    await classApi.deleteClass(schoolClass.id)
    schoolClassPasswords.value = Object.fromEntries(Object.entries(schoolClassPasswords.value).filter(([id]) => id !== schoolClass.id))
    teacherClasses.value = teacherClasses.value.filter((item) => item.id !== schoolClass.id)
    selectedSchoolClassId.value = teacherClasses.value[0]?.id ?? ''
    taskClassFilter.value = selectedSchoolClassId.value || 'all'
    newTaskClassId.value = selectedSchoolClassId.value
    showSchoolClassManagement.value = false
    await loadDashboard()
    showToast('La clase se ha eliminado.')
  } catch (error) {
    schoolClassError.value = getSchoolClassError(error, 'delete')
  }
}

async function copySchoolClassInstructions() {
  const schoolClass = selectedSchoolClass.value
  if (!schoolClass) return
  const password = schoolClassPasswords.value[schoolClass.id]
  if (!password) {
    showToast('La API no devuelve la contraseña guardada. Edita la clase para establecer una nueva antes de compartirla.')
    return
  }
  try {
    await navigator.clipboard.writeText(`Clase: ${schoolClass.name} | Contraseña: ${password}`)
    showToast('Se han copiado las instrucciones para unirse a la clase.')
  } catch {
    showToast('No se pudieron copiar las instrucciones automáticamente.')
  }
}

function statusClass(status: StudentStatus) {
  return `status-${status === 'in_progress' ? 'active' : status}`
}

function showToast(message: string) {
  toastMessage.value = message
  window.setTimeout(() => { toastMessage.value = '' }, 3000)
}

async function copyTaskName() {
  if (!activeClass.value.id) return
  try {
    await navigator.clipboard.writeText(activeClass.value.title)
    showToast('Nombre del reto copiado.')
    showShareModal.value = true
  } catch {
    showToast('No se pudo copiar automáticamente. Puedes copiar el nombre desde la ventana.')
    showShareModal.value = true
  }
}

function resetClassOverview() {
  selectedStatus.value = 'all'
  searchQuery.value = ''
  showClassManagement.value = false
  document.querySelector('.teacher-content')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

async function saveManagedClass(item: ManagedTask) {
  const title = editingClassTitle.value.trim()
  const course = editingClassCourse.value.trim()
  const statement = editingClassStatement.value.trim()
  if (!title || !statement) return
  const task = tasks.value.find((classItem) => classItem.id === item.id)
  if (!task) return
  try {
    const updated = await taskApi.updateTask(task.id, makeTaskPayload(title, course, statement, task))
    tasks.value = tasks.value.map((classItem) => classItem.id === updated.id ? updated : classItem)
    editingClassId.value = ''
    showToast('Se han actualizado el reto y su enunciado.')
  } catch (error) {
    console.error('Could not update task.', error)
    showToast('No se pudo actualizar el reto.')
  }
}

function beginEditingClass(item: ManagedTask) {
  const task = tasks.value.find((classItem) => classItem.id === item.id)
  if (!task) return
  const content = parseTaskDescription(task.description)
  editingClassId.value = item.id
  editingClassTitle.value = item.title
  editingClassCourse.value = content.course
  editingClassStatement.value = content.statement
}

function selectStudent(student: SubmissionStudent) {
  selectedStudentId.value = student.id
  gradeError.value = ''
  showGradeForm.value = false
}

async function unlockStudent() {
  const task = activeTask.value
  const submission = selectedSubmission.value
  if (!task || !submission || grading.value || !submission.answers.length) return
  const gradeText = String(gradeInput.value).trim()
  const requestedGrade = Number(gradeText)
  if (!gradeText || !Number.isFinite(requestedGrade) || requestedGrade < 0 || requestedGrade > 10) {
    gradeError.value = 'Escribe una nota numérica entre 0 y 10.'
    return
  }
  gradeError.value = ''
  let pointsLeft = Math.round(requestedGrade / 10 * task.total_points)
  const answers: TaskGradePayload['answers'] = submission.answers.map((answer) => {
    const maximum = task.exercises.find((exercise) => exercise.id === answer.exercise_id)?.points ?? 0
    const pointsAwarded = Math.min(maximum, pointsLeft)
    pointsLeft -= pointsAwarded
    const feedback = gradeFeedback.value.trim()
    return {
      exercise_id: answer.exercise_id,
      is_correct: maximum > 0 && pointsAwarded >= maximum,
      ...(feedback ? { feedback } : {}),
    }
  })
  grading.value = true
  try {
    const updated = await taskApi.gradeSubmission(task.id, submission.id, { grade: requestedGrade, answers, feedback: gradeFeedback.value.trim() || null })
    submissions.value = submissions.value.map((entry) => entry.id === updated.id ? updated : entry)
    showChatMenu.value = false
    showToast('La nota se ha guardado y la entrega está desbloqueada.')
  } catch (error) {
    console.error('Could not grade submission.', error)
    showToast('No se pudo guardar la nota. Inténtalo de nuevo.')
  } finally {
    grading.value = false
  }
}

function exportSubmission() {
  if (!selectedStudent.value || !selectedSubmission.value) return
  const transcript = selectedStudent.value.answers.map((answer) => `${answer.representation.nodes.map((node) => node.type).join(' → ')} · ${answer.points_awarded} puntos`).join('\n')
  const content = `${activeClass.value.title} · ${selectedStudent.value.name}\nIntento ${selectedSubmission.value.attempt_number} · ${selectedStudent.value.elapsed}\n\n${transcript}`
  const url = URL.createObjectURL(new Blob([content], { type: 'text/plain;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = `conversacion-${selectedStudent.value.name.toLowerCase().replace(/\s+/g, '-')}.txt`
  link.click()
  URL.revokeObjectURL(url)
  showChatMenu.value = false
  showToast('Se ha descargado el historial del chat.')
}

function exportSummary() {
  const summary = visibleStudents.value.map((student) => `${student.name} - ${statusNames[student.status]} - ${student.grade === undefined ? 'Pendiente de nota' : `${student.grade.toFixed(1)}/10`} - ${student.elapsed}`).join('\n')
  const url = URL.createObjectURL(new Blob([`Resumen de ${activeClass.value.title}\n\n${summary}`], { type: 'text/plain;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = 'resumen-de-clase.txt'
  link.click()
  URL.revokeObjectURL(url)
  showToast('Se ha descargado el resumen de la clase.')
}
</script>

<template>
  <main :class="['teacher-app', { 'sidebar-collapsed': sidebarCollapsed }]">
    <aside class="teacher-sidebar">
      <div class="sidebar-brand-row"><a class="brand" href="#" aria-label="Impuls, inicio" @click.prevent="resetClassOverview"><span class="brand-mark"><Sparkles :size="16" /></span><span>impuls<span class="brand-period">.</span></span></a><button class="sidebar-collapse" type="button" :aria-label="sidebarCollapsed ? 'Expandir menú' : 'Contraer menú'" :title="sidebarCollapsed ? 'Expandir menú' : 'Contraer menú'" @click="sidebarCollapsed = !sidebarCollapsed"><ArrowRight v-if="sidebarCollapsed" :size="15" /><ArrowLeft v-else :size="15" /></button></div>
      <div class="popover-anchor"><button class="workspace-switch" type="button" :aria-expanded="showCenterMenu" @click="showCenterMenu = !showCenterMenu"><span class="school-mark"><GraduationCap :size="18" /></span><span><strong>{{ currentCenter }}</strong><small>Espacio del profesorado</small></span><ChevronDown :size="15" /></button><div v-if="showCenterMenu" class="ui-popover compact-menu center-menu"><button type="button" @click="showCenterMenu = false; showCenterSettings = true"><Settings2 :size="15" /> Información del espacio</button></div></div>
      <div class="sidebar-section-label">MIS CLASES <button type="button" aria-label="Gestionar clases" title="Gestionar clases" @click="openSchoolClassManagement"><Settings2 :size="14" /></button></div>
      <div class="sidebar-class-list school-class-list"><button v-for="schoolClass in teacherClasses" :key="schoolClass.id" :class="['sidebar-class', { selected: schoolClass.id === selectedSchoolClassId }]" type="button" @click="selectSchoolClass(schoolClass)"><span class="sidebar-class-icon"><Users :size="15" /></span><span class="sidebar-class-copy"><strong>{{ schoolClass.name }}</strong><small>{{ enrolledStudentLabel(schoolClass) }}</small></span><span v-if="schoolClass.id === selectedSchoolClassId" class="sidebar-active-mark"></span></button><p v-if="!teacherClasses.length" class="no-students">{{ loading ? 'Cargando clases...' : 'Aún no has creado clases.' }}</p></div>
      <div class="group-select-wrap"><label for="task-class-filter">VER RETOS DE</label><div class="group-select"><Users :size="15" /><select id="task-class-filter" :value="taskClassFilter" @change="filterTasksByClass"><option value="all">Todas las clases</option><option v-for="schoolClass in teacherClasses" :key="schoolClass.id" :value="schoolClass.id">{{ schoolClass.name }}</option></select><ChevronDown :size="13" /></div></div>
      <div class="sidebar-class-list"><button v-for="item in visibleTaskOptions" :key="item.id" :class="['sidebar-class', { selected: item.id === activeClassId }]" type="button" @click="selectTask(item.id)"><span class="sidebar-class-icon">{{ item.icon }}</span><span class="sidebar-class-copy"><strong>{{ item.title }}</strong><small>{{ item.subtitle }}</small></span><span v-if="item.id === activeClassId" class="sidebar-active-mark"></span></button><p v-if="!visibleTaskOptions.length" class="no-students">{{ loading ? 'Cargando retos...' : 'No hay retos para esta clase.' }}</p></div>
      <div class="group-select-wrap new-task-class-select"><label for="new-task-class">CLASE PARA NUEVOS RETOS</label><div class="group-select"><BookOpen :size="15" /><select id="new-task-class" v-model="newTaskClassId"><option value="" disabled>Selecciona una clase</option><option v-for="schoolClass in teacherClasses" :key="schoolClass.id" :value="schoolClass.id">{{ schoolClass.name }}</option></select><ChevronDown :size="13" /></div></div>
      <button class="new-class-button" type="button" @click="showSchoolClassCreate = true; schoolClassError = ''"><Plus :size="16" /><span>Nueva clase</span></button>
      <button class="new-class-button new-student-button" type="button" aria-label="Crear cuenta de alumno" title="Crear cuenta de alumno" @click="showStudentCreate = true; studentCreateError = ''"><Users :size="16" /><span>Crear alumno</span></button>
      <button class="new-class-button new-task-button" type="button" @click="beginTaskCreation"><Plus :size="16" /><span>Nuevo reto</span></button>
      <div class="access-code-card"><div class="access-card-top"><span class="access-card-icon"><BookOpen :size="16" /></span><span>NOMBRE DEL RETO</span><button type="button" aria-label="Copiar nombre del reto" title="Copiar nombre" :disabled="!activeClass.id" @click="copyTaskName"><Copy :size="14" /></button></div><strong>{{ activeClass.title }}</strong><small>Reto seleccionado</small><div class="access-card-footer"><span class="live-mini-dot"></span> Persistido <span>·</span> {{ activeTask ? 'Base de datos' : 'Sin retos' }}</div></div>
      <div class="sidebar-bottom"><button type="button" @click="showHelp = true"><CircleHelp :size="16" /> Centro de ayuda <ArrowRight :size="13" /></button><button class="teacher-profile" type="button" aria-label="Abrir mi perfil" @click="showProfile = true"><div class="avatar avatar-coral">{{ user.initials }}</div><span><strong>{{ user.name }}</strong><small>{{ user.role === 'teacher' ? 'Profesor' : 'Alumno' }}</small></span></button></div>
    </aside>

    <section class="teacher-main">
      <header class="teacher-topbar"><button class="breadcrumb" type="button" @click="resetClassOverview"><span>Mis retos</span><ArrowRight :size="13" /><strong>{{ activeClass.title }}</strong></button><div class="teacher-top-actions"><span class="topbar-date">{{ dateLabel }}</span><div class="popover-anchor"><button class="notification-button" type="button" aria-label="Notificaciones" :aria-expanded="showNotifications" @click="showNotifications = !showNotifications"><Bell :size="17" /><i v-if="unreadCount" class="notification-badge">{{ unreadCount }}</i></button><div v-if="showNotifications" class="ui-popover notification-popover"><div class="popover-heading"><strong>Notificaciones</strong></div><p class="notification-empty">No hay notificaciones disponibles.</p></div></div><button class="topbar-avatar-button avatar avatar-coral" type="button" aria-label="Mi perfil" @click="showProfile = true">{{ user.initials }}</button></div></header>
      <div class="teacher-content">
        <section v-if="selectedSchoolClass" class="class-management-card"><div class="class-management-copy"><span class="welcome-kicker">CLASE SELECCIONADA</span><h2>{{ selectedSchoolClass.name }}</h2><p><strong>{{ enrolledStudentCount(selectedSchoolClass) }}</strong> {{ enrolledStudentCount(selectedSchoolClass) === 1 ? 'alumno inscrito' : 'alumnos inscritos' }}</p></div><div class="class-management-actions"><button class="button class-secondary-button" type="button" @click="copySchoolClassInstructions"><Copy :size="15" /> Copiar acceso</button><button class="button class-secondary-button" type="button" @click="beginEditingSchoolClass"><Edit3 :size="15" /> Editar clase</button><button class="button class-danger-button" type="button" @click="deleteSchoolClass"><X :size="15" /> Eliminar clase</button></div></section>
        <div class="teacher-title-row"><div><div class="live-eyebrow"><span class="live-dot"></span> ENTREGAS DEL ALUMNADO</div><h1>Seguimiento del reto<span class="heading-period">.</span></h1><p>Consulta las entregas y guarda las notas en el servidor.</p></div><button class="button class-action-button" type="button" :disabled="!activeClass.id" @click="copyTaskName"><span>◉</span> Compartir reto <ArrowRight :size="15" /></button></div>

        <section class="live-alert-banner"><div class="live-stats"><div class="live-stat"><span class="stat-icon stat-violet"><Users :size="17" /></span><span><strong>{{ studentsWithSubmissions }}</strong><small>alumnos con entregas</small></span></div><div class="live-stat"><span class="stat-icon stat-mint"><Clock3 :size="17" /></span><span><strong>{{ averageTime }}</strong><small>tiempo medio</small></span></div><div class="live-stat"><span class="stat-icon stat-blue"><Activity :size="17" /></span><span><strong>{{ participation }}%</strong><small>participación</small></span></div></div><div class="stuck-alert"><span class="alert-icon"><MessageCircle :size="17" /></span><div><span class="alert-eyebrow">ESTADO DE LAS ENTREGAS</span><strong>{{ studentsWithSubmissions ? `${studentsWithSubmissions} alumnos han entregado este reto.` : 'Aún no hay alumnos con entregas en este reto.' }}</strong><small>{{ tracking?.total_submissions ?? activeSubmissions.length }} entregas recibidas en total.</small></div><button type="button" @click="selectedStatus = 'all'; searchQuery = ''">Ver <ArrowRight :size="14" /></button></div></section>

        <section v-if="tracking?.exercise_metrics?.length" class="monitor-card">
          <div class="monitor-card-header">
            <div><h2>Tiempo por ejercicio</h2><p>Intentos completados y duración media registrada por el servidor.</p></div>
          </div>
          <div class="student-list" style="max-height: none">
            <div v-for="metric in tracking.exercise_metrics" :key="metric.exercise_id" class="monitor-student-row">
              <span class="avatar avatar-lilac">{{ metric.position + 1 }}</span>
              <span class="monitor-student-copy"><strong>{{ metric.title }}</strong><small>{{ metric.completed_attempts }} intentos completados</small></span>
              <span class="student-elapsed"><Clock3 :size="12" /> {{ metric.average_duration }}</span>
            </div>
          </div>
        </section>

        <section v-if="tracking?.student_progress?.length" class="monitor-card">
          <div class="monitor-card-header"><div><h2>Progreso del aula</h2><p>Estado, avance y tiempo registrado por alumno.</p></div></div>
          <div class="student-list" style="max-height: none">
            <div v-for="studentProgress in tracking.student_progress" :key="studentProgress.student_id" class="monitor-student-row">
              <span class="status-indicator"><i></i></span>
              <span class="monitor-student-copy"><strong>{{ studentProgress.student_name }}</strong><small>{{ studentProgress.topic_name ?? 'Sin tema' }} · {{ studentProgress.progress_percentage }}%</small></span>
              <span class="student-elapsed"><Clock3 :size="12" /> {{ studentProgress.formatted_time }}</span>
            </div>
          </div>
        </section>

        <section class="monitor-card">
          <div class="monitor-card-header"><div><h2>Una ventana al aula</h2><p>Alumnos registrados con una entrega en este reto.</p></div><div class="monitor-tools"><div class="search-box"><Search :size="15" /><input v-model="searchQuery" placeholder="Buscar alumno..." aria-label="Buscar alumno" /></div><label class="filter-button"><Filter :size="14" /><select v-model="selectedStatus" aria-label="Filtrar por estado"><option value="all">Todos los estados</option><option value="active">Pendiente de nota</option><option value="completed">Calificados</option></select><ChevronDown :size="14" /></label></div></div>
          <div class="monitor-split">
            <section class="student-list-panel"><div class="student-list-heading"><span>Alumnado <span>· {{ visibleStudents.length }} entregas</span></span><button type="button" aria-label="Ordenar alumnos por nombre" :title="sortByName ? 'Orden original' : 'Ordenar por nombre'" @click="sortByName = !sortByName"><ArrowDown :size="14" /></button></div><div class="student-list"><button v-for="student in visibleStudents" :key="student.id" :class="['monitor-student-row', { selected: selectedStudent?.id === student.id }]" type="button" @click="selectStudent(student)"><span :class="['status-indicator', statusClass(student.status)]"><i></i></span><span :class="['avatar', student.status === 'stuck' ? 'avatar-amber' : 'avatar-lilac']">{{ student.initials }}</span><span class="monitor-student-copy"><strong>{{ student.name }}</strong><small><span :class="['student-status-text', statusClass(student.status)]">{{ statusNames[student.status] }}</span><span>· {{ student.email }}</span></small><span class="student-last-message">{{ student.lastMessage }}</span></span><span class="student-elapsed"><Clock3 :size="12" /> {{ student.elapsed }}</span></button><div v-if="visibleStudents.length === 0" class="no-students">{{ loadError || (activeSubmissions.length ? 'No se ha encontrado ningún alumno.' : 'Aún no hay alumnos con entregas en este reto.') }}</div></div><div class="student-list-footer"><span class="status-legend"><i class="status-active"></i> Pendiente</span><span class="status-legend"><i class="status-thinking"></i> Entregado</span><span class="status-legend"><i class="status-stuck"></i> Calificado</span></div></section>

            <section class="student-conversation"><template v-if="selectedStudent"><div class="conversation-header"><div class="conversation-person"><span :class="['avatar', selectedStudent.status === 'stuck' ? 'avatar-amber' : 'avatar-lilac']">{{ selectedStudent.initials }}</span><span><strong>{{ selectedStudent.name }}</strong><small><i :class="['status-indicator', statusClass(selectedStudent.status)]"><i></i></i> {{ statusNames[selectedStudent.status] }} <span>· {{ selectedStudent.email }}</span></small></span></div><div class="conversation-actions"><span class="conversation-timer"><Clock3 :size="13" /> {{ selectedStudent.elapsed }}</span><div class="popover-anchor"><button type="button" aria-label="Acciones para la entrega" :aria-expanded="showChatMenu" @click="showChatMenu = !showChatMenu"><span>···</span></button><div v-if="showChatMenu" class="ui-popover compact-menu"><button type="button" @click="showGradeForm = true; showChatMenu = false"><Check :size="15" /> Poner nota y desbloquear</button><button type="button" @click="exportSubmission"><Download :size="15" /> Exportar entrega</button></div></div></div></div>
              <div class="conversation-context"><span class="context-spark">✦</span><span><strong>{{ activeClass.title }}</strong><small>Entrega {{ selectedSubmission?.attempt_number }} · enviada el {{ selectedStudent.elapsed }}</small></span><button type="button" aria-label="Ver enunciado del reto" :aria-expanded="showChallengeDetails" @click="showChallengeDetails = !showChallengeDetails"><CircleHelp :size="15" /></button></div>
              <div v-if="showChallengeDetails" class="challenge-context-banner"><CircleHelp :size="17" /><div><strong>Descripción del reto</strong><div>{{ activeTask ? parseTaskDescription(activeTask.description).statement : 'Sin descripción disponible.' }}</div></div></div>
              <div class="conversation-messages"><div class="conversation-day"><span></span><small>ENTREGA · {{ selectedStudent.group }}</small><span></span></div><div v-for="({ answer, blocks }, index) in selectedAnswerViews" :key="answer.exercise_id" class="conversation-message conversation-student"><div class="conversation-message-body submission-answer-body"><span class="conversation-author">Ejercicio {{ index + 1 }}</span><div v-if="blocks.length" class="teacher-answer-stack" role="group" :aria-label="`Bloques del ejercicio ${index + 1}`"><ScratchScriptBlock v-for="(block, blockIndex) in blocks" :key="`${answer.exercise_id}-${block.id}-${blockIndex}`" :block="block" :path="[blockIndex]" :parent-path="[]" :index="blockIndex" :sibling-count="blocks.length" :locked="true" :compact="true" /></div><div v-else class="conversation-bubble">Sin bloques</div></div></div><p v-if="selectedSubmission?.feedback" class="submission-feedback">{{ selectedSubmission.feedback }}</p><p v-if="!selectedStudent.answers.length" class="no-students">Esta entrega no contiene respuestas.</p></div>
              <div v-if="showGradeForm" class="intervention-composer"><div class="intervention-composer-heading"><span class="intervention-note"><span class="live-mini-dot"></span> Calificación manual</span><button type="button" @click="showGradeForm = false">Cancelar</button></div><form class="manual-grade-form" novalidate @submit.prevent="unlockStudent"><label class="manual-grade-field" for="submission-grade"><span>NOTA SOBRE 10</span><input id="submission-grade" v-model.number="gradeInput" type="number" min="0" max="10" step="0.1" required @input="gradeError = ''" /></label><label class="manual-comment-field" for="grade-feedback"><span>COMENTARIO</span><textarea id="grade-feedback" v-model="gradeFeedback" rows="2" placeholder="Comentario para el alumno (opcional)"></textarea></label><p v-if="gradeError" class="class-form-error" role="alert">{{ gradeError }}</p><button class="manual-grade-submit" type="submit" aria-label="Guardar nota y desbloquear" :disabled="grading"><Check :size="16" /><span>{{ grading ? 'Guardando...' : 'Guardar nota y desbloquear' }}</span></button></form></div>
              <div v-else class="intervention-prompt"><span><Sparkles :size="15" /> La entrega se ha guardado en el servidor.</span><button type="button" @click="showGradeForm = true">Poner nota <ArrowRight :size="14" /></button></div>
            </template><div v-else class="no-student-selected"><span>✦</span><strong>Selecciona una entrega para revisar</strong></div></section>
          </div>
          <div class="monitor-card-footer"><span><span class="footer-live-dot"></span> Actualización automática cada 15 segundos</span><button type="button" @click="exportSummary"><Download :size="13" /> Exportar resumen</button></div>
        </section>
        <footer class="teacher-footer"><span>Hecho con cariño para quienes acompañan <span>✦</span></span><button class="popover-link" type="button" @click="showHelp = true">Centro de ayuda</button></footer>
      </div>
    </section>

    <div v-if="showClassModal" class="modal-backdrop" role="presentation" @click.self="showClassModal = false"><section class="new-class-modal" role="dialog" aria-modal="true" aria-labelledby="new-class-title"><button class="modal-close icon-button" type="button" aria-label="Cerrar" @click="showClassModal = false"><X :size="18" /></button><div class="new-class-art"><BookOpen :size="23" /></div><span class="welcome-kicker">UN NUEVO ESPACIO PARA APRENDER</span><h2 id="new-class-title">Crea un reto<span class="heading-period">.</span></h2><p>Escribe el enunciado general y personaliza las instrucciones de cada ejercicio.</p><form class="new-class-form" @submit.prevent="createClass"><label for="class-title">NOMBRE DEL RETO</label><input id="class-title" v-model="newClassTitle" maxlength="160" placeholder="p. ej., La aventura de los bucles" required /><label for="class-course">TEMA O ÁREA</label><input id="class-course" v-model="newClassCourse" maxlength="300" placeholder="p. ej., Pensamiento lógico" /><label for="class-statement">ENUNCIADO E INSTRUCCIONES PARA EL ALUMNO</label><textarea id="class-statement" v-model="newClassStatement" rows="4" maxlength="8000" placeholder="Describe claramente qué debe conseguir el alumno con los bloques, las reglas del reto y un ejemplo..." required></textarea><details class="exercise-config"><summary>Personalizar enunciados de los 4 ejercicios</summary><div class="exercise-config-list"><fieldset v-for="(exercise, index) in newClassExercises" :key="index"><legend>Ejercicio {{ index + 1 }}</legend><label :for="`exercise-title-${index}`">TÍTULO</label><input :id="`exercise-title-${index}`" v-model="exercise.title" maxlength="160" required /><label :for="`exercise-objective-${index}`">OBJETIVO DE APRENDIZAJE</label><input :id="`exercise-objective-${index}`" v-model="exercise.objective" maxlength="4000" /><label :for="`exercise-prompt-${index}`">ENUNCIADO E INSTRUCCIONES</label><textarea :id="`exercise-prompt-${index}`" v-model="exercise.prompt" rows="3" maxlength="10000" required></textarea></fieldset></div></details><button class="button button-primary" type="submit" :disabled="creatingClass"><Check v-if="classCreated" :size="16" /><Plus v-else :size="16" /> {{ classCreated ? '¡Reto creado!' : creatingClass ? 'Guardando...' : 'Crear reto' }}</button></form><div class="new-class-code-hint"><span>✦</span> El servidor asignará el identificador de la actividad.</div></section></div>

    <div v-if="showClassManagement" class="modal-backdrop" role="presentation" @click.self="showClassManagement = false"><section class="utility-modal" role="dialog" aria-modal="true" aria-labelledby="manage-classes-title"><button class="modal-close icon-button" type="button" aria-label="Cerrar" @click="showClassManagement = false"><X :size="18" /></button><span class="welcome-kicker">ORGANIZA TU ESPACIO</span><h2 id="manage-classes-title">Gestionar retos</h2><input v-model="classFilter" class="sidebar-list-filter" aria-label="Filtrar retos" placeholder="Filtrar retos..." /><div v-for="item in visibleManagedClasses" :key="item.id" class="management-row"><form v-if="editingClassId === item.id" class="management-edit-form" @submit.prevent="saveManagedClass(item)"><label :for="`managed-title-${item.id}`">NOMBRE DEL RETO</label><input :id="`managed-title-${item.id}`" v-model="editingClassTitle" required maxlength="160" /><label :for="`managed-statement-${item.id}`">ENUNCIADO PARA EL ALUMNO</label><textarea :id="`managed-statement-${item.id}`" v-model="editingClassStatement" rows="4" maxlength="8000" required></textarea><div><button type="submit" aria-label="Guardar reto"><Check :size="15" /> Guardar</button><button type="button" aria-label="Cancelar edición" @click="editingClassId = ''">Cancelar</button></div></form><template v-else><span><strong>{{ item.title }}</strong><small>{{ item.subtitle }}</small></span><span><button type="button" aria-label="Editar reto" @click="beginEditingClass(item)"><Edit3 :size="15" /></button></span></template></div><p v-if="visibleManagedClasses.length === 0">No hay retos que coincidan con el filtro.</p><p>La eliminación de retos no está disponible en el servicio actual.</p><div class="utility-actions"><button class="button button-primary" type="button" @click="showClassManagement = false">Listo</button></div></section></div>

    <div v-if="showCenterSettings" class="modal-backdrop" role="presentation" @click.self="showCenterSettings = false"><section class="utility-modal" role="dialog" aria-modal="true" aria-labelledby="center-settings-title"><button class="modal-close icon-button" type="button" aria-label="Cerrar" @click="showCenterSettings = false"><X :size="18" /></button><span class="welcome-kicker">ESPACIO EDUCATIVO</span><h2 id="center-settings-title">Información del espacio</h2><p><strong>{{ currentCenter }}</strong><br />Espacio asociado al perfil del profesorado.</p><p>Los grupos se obtendrán del servicio de usuarios cuando el backend los exponga.</p><div class="utility-actions"><button class="button button-primary" type="button" @click="showCenterSettings = false">Cerrar</button></div></section></div>

    <div v-if="showShareModal" class="modal-backdrop" role="presentation" @click.self="showShareModal = false"><section class="utility-modal share-code-modal" role="dialog" aria-modal="true" aria-labelledby="share-task-title"><button class="modal-close icon-button" type="button" aria-label="Cerrar" @click="showShareModal = false"><X :size="18" /></button><span class="welcome-kicker">COMPARTE CON TU CLASE</span><h2 id="share-task-title">Nombre del reto</h2><p>Comparte este reto con tus alumnos.</p><strong class="share-code-display">{{ activeClass.title }}</strong><div class="utility-actions"><button class="button button-primary" type="button" @click="copyTaskName"><Copy :size="15" /> Copiar nombre del reto</button></div></section></div>

    <div v-if="showHelp" class="modal-backdrop" role="presentation" @click.self="showHelp = false"><section class="utility-modal" role="dialog" aria-modal="true" aria-labelledby="teacher-help-title"><button class="modal-close icon-button" type="button" aria-label="Cerrar" @click="showHelp = false"><X :size="18" /></button><span class="welcome-kicker">GUÍA PARA DOCENTES</span><h2 id="teacher-help-title">Centro de Ayuda</h2><ul class="utility-list"><li><strong>Crear retos:</strong> «Nueva Clase / Reto» guarda una actividad con cuatro ejercicios.</li><li><strong>Revisar entregas:</strong> selecciona una entrega para ver sus bloques y fecha de envío.</li><li><strong>Calificar:</strong> asigna una nota sobre diez y guarda la evaluación para desbloquear la entrega.</li></ul><div class="utility-actions"><button class="button button-primary" type="button" @click="showHelp = false">Entendido</button></div></section></div>

    <div v-if="showSchoolClassCreate" class="modal-backdrop" role="presentation" @click.self="showSchoolClassCreate = false"><section class="utility-modal school-class-modal" role="dialog" aria-modal="true" aria-labelledby="create-school-class-title"><button class="modal-close icon-button" type="button" aria-label="Cerrar" @click="showSchoolClassCreate = false"><X :size="18" /></button><span class="welcome-kicker">ORGANIZA TU AULA</span><h2 id="create-school-class-title">Nueva clase</h2><p>Crea un grupo para organizar al alumnado y sus retos.</p><form class="school-class-form" @submit.prevent="createSchoolClass"><label for="school-class-name">Nombre de la clase</label><input id="school-class-name" v-model="schoolClassName" autocomplete="off" maxlength="120" required placeholder="Por ejemplo, 5.º A" /><label for="school-class-password">Contraseña de acceso</label><input id="school-class-password" v-model="schoolClassPassword" type="password" autocomplete="new-password" minlength="8" maxlength="128" required placeholder="Al menos 8 caracteres" /><p class="form-hint">La contraseña debe tener entre 8 y 128 caracteres.</p><p v-if="schoolClassError" class="class-form-error" role="alert">{{ schoolClassError }}</p><div class="utility-actions"><button class="button button-secondary" type="button" @click="showSchoolClassCreate = false">Cancelar</button><button class="button button-primary" type="submit" :disabled="savingSchoolClass">{{ savingSchoolClass ? 'Creando...' : 'Crear clase' }}</button></div></form></section></div>

    <div v-if="showSchoolClassManagement" class="modal-backdrop" role="presentation" @click.self="showSchoolClassManagement = false"><section class="utility-modal school-class-modal" role="dialog" aria-modal="true" aria-labelledby="manage-school-class-title"><button class="modal-close icon-button" type="button" aria-label="Cerrar" @click="showSchoolClassManagement = false"><X :size="18" /></button><span class="welcome-kicker">GESTIÓN DE CLASE</span><template v-if="selectedSchoolClass"><h2 id="manage-school-class-title">{{ selectedSchoolClass.name }}</h2><p>{{ selectedSchoolClass.student_ids.length }} alumnos inscritos</p><p v-if="selectedSchoolClassStudentNames.length" class="class-student-names">{{ selectedSchoolClassStudentNames.join(' · ') }}</p><p v-if="unresolvedSchoolClassStudentCount" class="class-member-note">No se pueden resolver {{ unresolvedSchoolClassStudentCount }} nombres: la respuesta de usuarios no incluye identificadores asociados a las matrículas.</p><form class="school-class-form" @submit.prevent="updateSchoolClass"><label for="edit-school-class-name">Nombre de la clase</label><input id="edit-school-class-name" v-model="editingSchoolClassName" autocomplete="off" maxlength="120" required /><label for="edit-school-class-password">Nueva contraseña de acceso</label><input id="edit-school-class-password" v-model="editingSchoolClassPassword" type="password" autocomplete="new-password" minlength="8" maxlength="128" placeholder="Déjala vacía para no cambiarla" /><p class="form-hint">Si cambias la contraseña, debe tener al menos 8 caracteres.</p><p v-if="schoolClassError" class="class-form-error" role="alert">{{ schoolClassError }}</p><div class="utility-actions"><button class="button button-secondary" type="button" @click="copySchoolClassInstructions"><Copy :size="15" /> Copiar acceso</button><button class="button button-primary" type="submit" :disabled="savingSchoolClass">{{ savingSchoolClass ? 'Guardando...' : 'Guardar cambios' }}</button></div></form><button class="class-danger-button modal-delete-class" type="button" @click="deleteSchoolClass"><X :size="15" /> Eliminar clase</button></template><p v-else>Aún no hay clases para gestionar.</p></section></div>

    <div v-if="showTaskClassSelection" class="modal-backdrop" role="presentation" @click.self="showTaskClassSelection = false"><section class="utility-modal school-class-modal" role="dialog" aria-modal="true" aria-labelledby="task-class-selection-title"><button class="modal-close icon-button" type="button" aria-label="Cerrar" @click="showTaskClassSelection = false"><X :size="18" /></button><span class="welcome-kicker">NUEVO RETO</span><h2 id="task-class-selection-title">Elige una clase</h2><p>El reto se guardará dentro de la clase seleccionada.</p><label for="task-class-selection">Clase</label><select id="task-class-selection" v-model="newTaskClassId" class="school-class-select"><option value="" disabled>Selecciona una clase</option><option v-for="schoolClass in teacherClasses" :key="schoolClass.id" :value="schoolClass.id">{{ schoolClass.name }}</option></select><div class="utility-actions"><button class="button button-secondary" type="button" @click="showTaskClassSelection = false">Cancelar</button><button class="button button-primary" type="button" :disabled="!newTaskClassId" @click="continueTaskCreation">Continuar</button></div></section></div>
    <div v-if="showStudentCreate" class="modal-backdrop" role="presentation" @click.self="showStudentCreate = false"><section class="utility-modal school-class-modal student-create-modal" role="dialog" aria-modal="true" aria-labelledby="create-student-title"><button class="modal-close icon-button" type="button" aria-label="Cerrar" @click="showStudentCreate = false"><X :size="18" /></button><span class="welcome-kicker">GESTIONA TU ALUMNADO</span><h2 id="create-student-title">Crear cuenta de alumno</h2><p>La cuenta se creará con rol de alumno y podrá acceder a la plataforma.</p><form class="school-class-form" @submit.prevent="createStudent"><label for="student-name">Nombre completo</label><input id="student-name" v-model="studentName" autocomplete="name" maxlength="160" required placeholder="Nombre y apellidos" /><label for="student-email">Correo electrónico</label><input id="student-email" v-model="studentEmail" type="email" autocomplete="email" maxlength="254" required placeholder="alumno@ejemplo.es" /><label for="student-password">Contraseña inicial</label><input id="student-password" v-model="studentPassword" type="password" autocomplete="new-password" minlength="8" maxlength="128" required placeholder="Al menos 8 caracteres" /><p class="form-hint">La contraseña debe tener entre 8 y 128 caracteres.</p><p v-if="studentCreateError" class="class-form-error" role="alert">{{ studentCreateError }}</p><div class="utility-actions"><button class="button button-secondary" type="button" @click="showStudentCreate = false">Cancelar</button><button class="button button-primary" type="submit" :disabled="creatingStudent">{{ creatingStudent ? 'Creando cuenta...' : 'Crear alumno' }}</button></div></form></section></div>
    <ProfileModal v-if="showProfile" :user="user" @close="showProfile = false" @logout="emit('logout')" @update-name="emit('updateName', $event)" />
    <div v-if="toastMessage" class="toast-message" role="status">{{ toastMessage }}</div>
  </main>
</template>