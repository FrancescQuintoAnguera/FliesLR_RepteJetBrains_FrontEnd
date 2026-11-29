<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { Bell, Check, CircleHelp, Clock3, GripVertical, Lightbulb, Medal, RotateCcw, Send, Sparkles, X } from 'lucide-vue-next'
import type { AiTutorRequest, ChatMessage, Classroom, TaskProgressEntry, TaskSubmission, TaskSubmissionAnswer, User } from '../services/api'
import { askAiTutor, parseTaskDescription, taskApi, userApi } from '../services/api'
import ProfileModal from '../components/ProfileModal.vue'
import ScratchScriptBlock from '../components/ScratchScriptBlock.vue'
import {
  findLastOpenControl,
  flattenBlocks,
  flattenBlockTokens,
  createScratchBlockNode,
  createScratchBlockRepresentation,
  getChildrenAtPath,
  getScratchBlockShape,
  insertBlockAtPath,
  moveBlockAtPath,
  removeBlockAtPath,
  reorderBlockAtPath,
  parseScratchBlockAnswer,
  scratchBlockPalette,
  type ScratchBlockNode,
  type ScratchBlockShape,
} from '../utils/scratchBlocks'
import { buildTaskLeaderboard, type TaskLeaderboardEntry } from '../utils/taskLeaderboard'

type LogicBlock = { id: string; label: string; hint: string; color: string }
type DragItem = { kind: 'palette'; blockId: string } | { kind: 'solution'; path: number[] }

const props = defineProps<{ user: User; classroom: Classroom }>()
const emit = defineEmits<{
  exit: []
  logout: []
  updateName: [name: string]
  complete: []
}>()

const challengeDefinitions: { title: string; prompt: string; objective: string; hint: string; blocks: LogicBlock[]; answer: string[] }[] = [
  {
    title: 'El robot que nunca se detiene',
    prompt: 'Guía a Bit por el pasillo. Ordena los bloques para que repita el recorrido, gire si detecta un obstáculo y después avance.',
    objective: 'Dentro del bucle, comprueba si hay un obstáculo, gira si lo hay y después avanza.',
    hint: '¿Qué bloque debe comprobar el camino antes de que Bit avance?',
    blocks: [
      { id: 'start', label: 'Al iniciar', hint: 'Punto de partida', color: 'violet' },
      { id: 'repeat', label: 'Repetir 5 veces', hint: 'Un bucle con límite', color: 'blue' },
      { id: 'obstacle', label: 'Si hay obstáculo', hint: 'Una condición', color: 'amber' },
      { id: 'move', label: 'Avanzar 1 paso', hint: 'Movimiento', color: 'green' },
      { id: 'turn', label: 'Girar a la derecha', hint: 'Cambiar de dirección', color: 'pink' },
      { id: 'point', label: 'Sumar punto', hint: 'Actualizar el marcador', color: 'cyan' },
      { id: 'wait', label: 'Esperar 1 segundo', hint: 'Pausa', color: 'slate' },
    ],
    answer: ['start', 'repeat', 'obstacle', 'turn', 'move'],
  },
  {
    title: 'Una condición para las plantas',
    prompt: 'Al iniciar, repite 5 veces: lee la humedad y, si la planta está seca, riégala; después espera 1 segundo.',
    objective: 'Ordena los bloques para iniciar, repetir cinco veces, leer la humedad, regar solo si está seca y esperar 1 segundo.',
    hint: 'Primero se comprueba la humedad; después, la condición decide si hace falta regar.',
    blocks: [
      { id: 'start', label: 'Al iniciar', hint: 'Punto de partida', color: 'violet' },
      { id: 'dry', label: 'Si la planta está seca', hint: 'Una condición', color: 'amber' },
      { id: 'check', label: 'Leer la humedad', hint: 'Observar un dato', color: 'blue' },
      { id: 'water', label: 'Regar la planta', hint: 'Acción del sistema', color: 'green' },
      { id: 'point', label: 'Sumar punto', hint: 'Actualizar el marcador', color: 'cyan' },
      { id: 'repeat', label: 'Repetir 5 veces', hint: 'Un bucle con límite', color: 'pink' },
      { id: 'wait', label: 'Esperar 1 segundo', hint: 'Pausa', color: 'slate' },
    ],
    answer: ['start', 'repeat', 'check', 'dry', 'water', 'wait'],
  },
  {
    title: '¿Cuántos puntos aparecerán?',
    prompt: 'El marcador empieza en 2 y aumenta en cada vuelta. Ordena las instrucciones para mostrar el resultado al terminar tres repeticiones.',
    objective: 'Pon los puntos a 2, repite tres veces la suma de 2 puntos y muestra el resultado al final.',
    hint: 'El bloque de mostrar va después del bucle, no dentro de cada repetición.',
    blocks: [
      { id: 'start', label: 'Al iniciar', hint: 'Punto de partida', color: 'violet' },
      { id: 'set', label: 'Poner puntos a 2', hint: 'Valor inicial', color: 'blue' },
      { id: 'repeat', label: 'Repetir 3 veces', hint: 'Un bucle con límite', color: 'amber' },
      { id: 'add', label: 'Sumar 2 puntos', hint: 'Actualizar el valor', color: 'green' },
      { id: 'show', label: 'Mostrar los puntos', hint: 'Enseñar el resultado', color: 'pink' },
      { id: 'turn', label: 'Girar a la derecha', hint: 'Cambiar de dirección', color: 'cyan' },
      { id: 'wait', label: 'Esperar 1 segundo', hint: 'Pausa', color: 'slate' },
    ],
    answer: ['start', 'set', 'repeat', 'add', 'show'],
  },
  {
    title: 'El camino hasta la bandera',
    prompt: 'Bit debe llegar a la bandera sin chocar con la roca. Ordena los bloques para avanzar, reaccionar ante el obstáculo y girar hacia la meta.',
    objective: 'Bit avanza, detecta la roca, salta si hay un obstáculo y gira hacia la bandera.',
    hint: 'Piensa qué necesita hacer Bit antes de saltar y qué bloque le permite cambiar de dirección.',
    blocks: [
      { id: 'start', label: 'Al iniciar', hint: 'Punto de partida', color: 'violet' },
      { id: 'move', label: 'Avanzar 1 paso', hint: 'Movimiento', color: 'blue' },
      { id: 'obstacle', label: 'Si hay obstáculo', hint: 'Una condición', color: 'amber' },
      { id: 'jump', label: 'Saltar la roca', hint: 'Evitar un obstáculo', color: 'green' },
      { id: 'turn', label: 'Girar hacia la bandera', hint: 'Cambiar de dirección', color: 'pink' },
      { id: 'point', label: 'Sumar punto', hint: 'Actualizar el marcador', color: 'cyan' },
    ],
    answer: ['start', 'move', 'obstacle', 'jump', 'turn'],
  },
]

const challenges = computed(() => Array.from({ length: props.classroom.exercises?.length || challengeDefinitions.length }, (_, index) => {
  const definition = challengeDefinitions[index] ?? {
    title: `Pregunta ${index + 1}`,
    prompt: 'Resuelve el problema utilizando los bloques disponibles.',
    objective: 'Construye la secuencia de bloques que cumple las instrucciones.',
    hint: 'Lee las instrucciones y piensa qué bloque debe ejecutarse primero.',
    blocks: scratchBlockPalette.map(({ id, label, hint, color }) => ({ id, label, hint, color })),
    answer: [],
  }
  const exercise = props.classroom.exercises?.[index]
  const savedSolution = exercise?.reference_representation ?? props.classroom.exerciseMetadata?.[index]?.expected_blocks
  const expectedTree = savedSolution ? parseScratchBlockAnswer(savedSolution) : []
  const answer = savedSolution ? flattenBlockTokens(expectedTree) : definition.answer
  const configuredBlocks = props.classroom.exerciseMetadata?.[index]?.available_blocks
  const availableIds = configuredBlocks?.length ? configuredBlocks : definition.blocks.map((block) => block.id)
  const blocks = availableIds.flatMap((blockId) => {
    const paletteBlock = scratchBlockPalette.find((block) => block.id === blockId)
    if (paletteBlock) return [{ id: paletteBlock.id, label: paletteBlock.label, hint: paletteBlock.hint, color: paletteBlock.color }]
    const legacyBlock = definition.blocks.find((block) => block.id === blockId)
    return legacyBlock ? [legacyBlock] : [{ id: blockId, label: blockId.replace(/[_-]+/g, ' '), hint: 'Bloque de este reto', color: 'slate' }]
  })
  for (const blockId of answer) {
    if (!blocks.some((block) => block.id === blockId)) {
      const paletteBlock = scratchBlockPalette.find((block) => block.id === blockId)
      blocks.push(paletteBlock
        ? { id: paletteBlock.id, label: paletteBlock.label, hint: paletteBlock.hint, color: paletteBlock.color }
        : { id: blockId, label: blockId.replace(/[_-]+/g, ' '), hint: 'Bloque de este reto', color: 'slate' })
    }
  }
  return {
    ...definition,
    title: exercise?.title ?? definition.title,
    prompt: exercise?.prompt ?? definition.prompt,
    objective: exercise?.learning_objective ?? definition.objective,
    answer,
    blocks,
  }
}))

const challengeIndex = ref(0)
const solution = ref<ScratchBlockNode[]>([])
const solvedCount = ref(0)
const skippedExerciseIds = ref(new Set<string>())
const elapsedSeconds = ref(0)
const usersById = ref<Map<string, User>>(new Map())
const taskSubmissions = ref<TaskProgressEntry[]>([])
const completedAnswers = ref<TaskSubmissionAnswer[]>([])
const savedSubmission = ref<TaskSubmission | null>(null)
const submissionError = ref('')
const submitting = ref(false)
const messages = ref<ChatMessage[]>([
  { id: 'welcome', role: 'tutor', author: 'Aina · Tutora IA', content: `¡Hola, ${props.user.name.split(' ')[0]}! Coloca los bloques en orden y cuéntame qué estás pensando.`, time: 'Ahora' },
])
const draft = ref('')
const isAiTyping = ref(false)
const checking = ref(false)
const isLocked = ref(false)
const showCompletion = ref(false)
const showProfile = ref(false)
const showHelp = ref(false)
const showNotifications = ref(false)
const showHint = ref(false)
const draggedItem = ref<DragItem | null>(null)
const feedback = ref('')
const feedbackType = ref<'success' | 'error' | ''>('')
const chatMessages = ref<HTMLElement | null>(null)
let timer: number | undefined
let leaderboardRefreshTimer: number | undefined
let completionGradeRefreshTimer: number | undefined
let progressRefreshTimer: number | undefined
let isRefreshingCompletionGrade = false
let isSavingProgress = false
let hasPendingProgressSave = false
let blockInstanceId = 0

function mapOwnSubmission(submission: TaskSubmission): TaskProgressEntry {
  return {
    student_id: props.user.id,
    student_name: props.user.name,
    student_email: props.user.email,
    ...(submission.score_points === null ? {} : { points: submission.score_points }),
    completed_challenges: submission.answers.filter((answer) => answer.representation.nodes.length > 0).length,
    submitted_at: submission.submitted_at,
    answers: submission.answers,
  }
}

const challenge = computed(() => challenges.value[challengeIndex.value]!)
const challengeCount = computed(() => challenges.value.length)
const challengeNumber = computed(() => Math.min(challengeIndex.value + 1, challengeCount.value))
const taskStatement = computed(() => parseTaskDescription(props.classroom.subtitle).statement || 'Sigue las instrucciones que ha preparado tu profesor.')
const totalPoints = computed(() => savedSubmission.value?.score_points ?? 0)
const finalGrade = computed(() => {
  const grade = savedSubmission.value?.grade
  if (grade !== null && grade !== undefined) return grade
  const score = savedSubmission.value?.score_points
  const maximum = props.classroom.totalPoints ?? 0
  return score === null || score === undefined || maximum <= 0 ? null : Number((score / maximum * 10).toFixed(1))
})
const gradeLabel = computed(() => finalGrade.value === null ? 'Pendiente de evaluación' : 'Calificado')
const teacherComment = computed(() => savedSubmission.value?.comment ?? savedSubmission.value?.feedback ?? null)
const timerLabel = computed(() => formatTime(elapsedSeconds.value))
const currentProgress = computed(() => Math.min(solvedCount.value, challenges.value.length))
const skippedCount = computed(() => skippedExerciseIds.value.size)
const unreadCount = 0
const solutionBlocks = computed(() => flattenBlocks(solution.value))
const solutionCount = computed(() => solutionBlocks.value.length)
const progressPercentage = computed(() => challengeCount.value ? currentProgress.value / challengeCount.value * 100 : 0)
const leaderboard = computed<TaskLeaderboardEntry[]>(() => buildTaskLeaderboard(
  [...usersById.value.values()],
  taskSubmissions.value,
  props.user,
  currentProgress.value,
  elapsedSeconds.value,
  challenges.value.length,
))

onMounted(() => {
  timer = window.setInterval(() => {
    if (!isLocked.value) elapsedSeconds.value += 1
  }, 1000)
  if (props.user.role === 'student') {
    void loadLeaderboard().then(() => persistTaskProgress())
    void startCurrentExercise()
    void loadLeaderboard()
    leaderboardRefreshTimer = window.setInterval(() => { void refreshTaskSubmissions() }, 15000)
    progressRefreshTimer = window.setInterval(() => { void persistTaskProgress() }, 10000)
  }
})

watch(() => [showCompletion.value, savedSubmission.value?.id] as const, ([isOpen, submissionId]) => {
  if (completionGradeRefreshTimer !== undefined) {
    window.clearInterval(completionGradeRefreshTimer)
    completionGradeRefreshTimer = undefined
  }
  if (isOpen && submissionId) {
    void refreshCompletionSubmission()
    completionGradeRefreshTimer = window.setInterval(() => { void refreshCompletionSubmission() }, 4000)
  }
})

async function loadLeaderboard() {
  if (props.user.role !== 'student') return
  const [usersResult, progressResult, ownSubmissionsResult] = await Promise.allSettled([
    userApi.getUsers(),
    taskApi.getTaskProgress(props.classroom.id),
    taskApi.getMySubmissions(props.classroom.id),
  ])
  usersById.value = new Map((usersResult.status === 'fulfilled' ? usersResult.value : []).map((user) => [user.id, user]))
  taskSubmissions.value = [
    ...(progressResult.status === 'fulfilled' ? progressResult.value : []),
    ...(ownSubmissionsResult.status === 'fulfilled' ? ownSubmissionsResult.value.map(mapOwnSubmission) : []),
  ]
  if (usersResult.status === 'rejected') console.warn('Could not load the student directory.', usersResult.reason)
  if (progressResult.status === 'rejected') console.warn('Could not load task progress.', progressResult.reason)
  if (ownSubmissionsResult.status === 'rejected') console.warn('Could not load the current student submissions.', ownSubmissionsResult.reason)
}

async function refreshTaskSubmissions() {
  if (props.user.role !== 'student') return
  const [progressResult, ownSubmissionsResult] = await Promise.allSettled([
    taskApi.getTaskProgress(props.classroom.id),
    taskApi.getMySubmissions(props.classroom.id),
  ])
  if (progressResult.status === 'fulfilled' || ownSubmissionsResult.status === 'fulfilled') {
    taskSubmissions.value = [
      ...(progressResult.status === 'fulfilled' ? progressResult.value : []),
      ...(ownSubmissionsResult.status === 'fulfilled' ? ownSubmissionsResult.value.map(mapOwnSubmission) : []),
    ]
  }
  if (progressResult.status === 'rejected') console.warn('Could not refresh task progress.', progressResult.reason)
  if (ownSubmissionsResult.status === 'rejected') console.warn('Could not refresh the current student submissions.', ownSubmissionsResult.reason)
}

async function persistTaskProgress() {
  if (props.user.role !== 'student' || isLocked.value) return
  if (isSavingProgress) {
    hasPendingProgressSave = true
    return
  }

  isSavingProgress = true
  do {
    hasPendingProgressSave = false
    const ownProgress = taskSubmissions.value.find((entry) => entry.student_id === props.user.id)
    try {
      await taskApi.updateTaskProgress(props.classroom.id, {
        current_step: completedAnswers.value.length,
        points: ownProgress?.points ?? ownProgress?.score ?? savedSubmission.value?.score_points ?? 0,
        elapsed_seconds: elapsedSeconds.value,
        status: skippedExerciseIds.value.size > 0 ? 'failed' : 'active',
      })
    } catch (error) {
      console.warn('Could not save the current student progress.', error)
    }
  } while (hasPendingProgressSave)
  isSavingProgress = false
}

async function startCurrentExercise() {
  const exerciseId = props.classroom.exercises?.[challengeIndex.value]?.id
  if (!exerciseId || props.user.role !== 'student') return
  try {
    await taskApi.startExercise(props.classroom.id, exerciseId)
  } catch (error) {
    console.warn('Could not start exercise timing.', error)
  }
}

async function pauseCurrentExercise() {
  const exerciseId = props.classroom.exercises?.[challengeIndex.value]?.id
  if (!exerciseId || props.user.role !== 'student') return
  try {
    await taskApi.pauseExercise(props.classroom.id, exerciseId)
  } catch (error) {
    console.warn('Could not pause exercise timing.', error)
  }
}

async function refreshCompletionSubmission() {
  const currentSubmission = savedSubmission.value
  if (props.user.role !== 'student' || !showCompletion.value || !currentSubmission || isRefreshingCompletionGrade) return

  isRefreshingCompletionGrade = true
  try {
    const submissions = await taskApi.getMySubmissions(props.classroom.id)
    const latestSubmission = submissions.find((submission) => submission.id === currentSubmission.id)
      ?? [...submissions].sort((first, second) => Date.parse(second.submitted_at) - Date.parse(first.submitted_at))[0]
    if (!latestSubmission) return

    const refreshedSubmission: TaskSubmission = {
      ...latestSubmission,
      score_points: latestSubmission.score_points ?? currentSubmission.score_points,
      grade: latestSubmission.grade ?? currentSubmission.grade ?? null,
      comment: latestSubmission.comment ?? latestSubmission.feedback ?? currentSubmission.comment ?? currentSubmission.feedback ?? null,
      feedback: latestSubmission.feedback ?? latestSubmission.comment ?? currentSubmission.feedback ?? currentSubmission.comment ?? null,
      graded_at: latestSubmission.graded_at ?? currentSubmission.graded_at ?? null,
    }
    savedSubmission.value = refreshedSubmission
    taskSubmissions.value = [
      ...taskSubmissions.value.filter((submission) => submission.student_id !== props.user.id),
      mapOwnSubmission(refreshedSubmission),
    ]
  } catch (error) {
    console.warn('Could not refresh the completion grade.', error)
  } finally {
    isRefreshingCompletionGrade = false
  }
}

onUnmounted(() => {
  if (timer !== undefined) window.clearInterval(timer)
  if (leaderboardRefreshTimer !== undefined) window.clearInterval(leaderboardRefreshTimer)
  if (completionGradeRefreshTimer !== undefined) window.clearInterval(completionGradeRefreshTimer)
  if (progressRefreshTimer !== undefined) window.clearInterval(progressRefreshTimer)
  void pauseCurrentExercise()
})

function formatTime(seconds: number): string {
  return `${Math.floor(seconds / 60).toString().padStart(2, '0')}:${(seconds % 60).toString().padStart(2, '0')}`
}

function formatSubmissionDate(value: string): string {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit' })
}

function getBlockShape(blockId: string): ScratchBlockShape {
  return getScratchBlockShape(blockId)
}

function startPaletteDrag(event: DragEvent, blockId: string) {
  const item: DragItem = { kind: 'palette', blockId }
  draggedItem.value = item
  event.dataTransfer?.setData('text/plain', JSON.stringify(item))
  if (event.dataTransfer) event.dataTransfer.effectAllowed = 'copy'
}

function startSolutionDrag(event: DragEvent, path: number[]) {
  const item: DragItem = { kind: 'solution', path: [...path] }
  draggedItem.value = item
  event.dataTransfer?.setData('text/plain', JSON.stringify(item))
  if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move'
}

function readDragItem(event: DragEvent): DragItem | null {
  const encoded = event.dataTransfer?.getData('text/plain')
  if (encoded) {
    try {
      const item: unknown = JSON.parse(encoded)
      if (typeof item === 'object' && item !== null && 'kind' in item) {
        const drag = item as DragItem
        if (drag.kind === 'palette' && typeof drag.blockId === 'string') return drag
        if (drag.kind === 'solution' && Array.isArray(drag.path) && drag.path.every((index) => Number.isInteger(index) && index >= 0)) return drag
      }
    } catch {
      return draggedItem.value
    }
  }
  return draggedItem.value
}

function dropBlock(event: DragEvent, targetParentPath: number[] = [], targetIndex = solution.value.length) {
  event.preventDefault()
  const item = readDragItem(event)
  if (!item || isLocked.value) return
  if (item.kind === 'palette') {
    const block = challenge.value.blocks.find((candidate) => candidate.id === item.blockId)
    if (!block) return
    blockInstanceId += 1
    const newBlock = createScratchBlockNode(item.blockId, `student-block-${blockInstanceId}`)
    const next = insertBlockAtPath(solution.value, targetParentPath, targetIndex, newBlock)
    if (!next) return
    solution.value = next
  } else {
    const next = moveBlockAtPath(solution.value, item.path, targetParentPath, targetIndex)
    if (!next) return
    solution.value = next
  }
  draggedItem.value = null
  feedback.value = ''
}

function addBlock(blockId: string) {
  if (isLocked.value) return
  const block = challenge.value.blocks.find((candidate) => candidate.id === blockId)
  if (!block) return
  const destinationPath = findLastOpenControl(solution.value) ?? []
  const destination = getChildrenAtPath(solution.value, destinationPath)
  if (!destination) return
  blockInstanceId += 1
  const next = insertBlockAtPath(solution.value, destinationPath, destination.length, createScratchBlockNode(blockId, `student-block-${blockInstanceId}`))
  if (!next) return
  solution.value = next
  feedback.value = ''
}

function removeBlock(path: number[]) {
  if (isLocked.value) return
  const next = removeBlockAtPath(solution.value, path)
  if (!next) return
  solution.value = next
  feedback.value = ''
}

function moveBlock(path: number[], direction: number) {
  if (isLocked.value) return
  const next = reorderBlockAtPath(solution.value, path, direction)
  if (!next) return
  solution.value = next
  feedback.value = ''
}

function finishDrag() {
  draggedItem.value = null
}

function addToEnd(event: DragEvent) {
  dropBlock(event, [], solution.value.length)
}

function resetBlocks() {
  if (isLocked.value) return
  solution.value = []
  feedback.value = ''
  feedbackType.value = ''
}

async function scrollToLatest() {
  await nextTick()
  if (chatMessages.value) chatMessages.value.scrollTop = chatMessages.value.scrollHeight
}

function makeChatMessage(role: ChatMessage['role'], content: string): ChatMessage {
  return {
    id: `${role}-${Date.now()}-${messages.value.length}`,
    role,
    author: role === 'student' ? 'Tú' : 'Aina · Tutora IA',
    content,
    time: new Date().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }),
  }
}

function formatScratchBlockTree(blocks: ScratchBlockNode[], depth = 0): string {
  if (!blocks.length) return depth === 0 ? 'Todavía no has añadido bloques.' : `${'  '.repeat(depth)}(interior vacío)`
  return blocks.map((block) => {
    const line = `${'  '.repeat(depth)}- ${block.label}`
    if (block.children.length) return `${line}\n${formatScratchBlockTree(block.children, depth + 1)}`
    if (block.shape === 'control') return `${line}\n${'  '.repeat(depth + 1)}(interior vacío)`
    return line
  }).join('\n')
}

function createAiTutorRequest(): AiTutorRequest {
  return {
    taskTitle: props.classroom.title,
    taskStatement: taskStatement.value,
    challengeNumber: challengeNumber.value,
    challengeCount: challengeCount.value,
    exerciseTitle: challenge.value.title,
    exerciseStatement: challenge.value.prompt,
    exerciseObjective: challenge.value.objective,
    blockTree: formatScratchBlockTree(solution.value),
    history: messages.value.slice(-6).map((message) => ({
      role: message.role === 'tutor' ? 'assistant' : 'user',
      content: message.content,
    })),
  }
}

async function sendTutorContext(content: string) {
  if (isAiTyping.value || isLocked.value) return
  messages.value.push(makeChatMessage('student', content))
  isAiTyping.value = true
  await scrollToLatest()
  try {
    const reply = await askAiTutor(createAiTutorRequest())
    messages.value.push(makeChatMessage('tutor', reply))
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Aina no ha podido responder. Inténtalo de nuevo.'
    messages.value.push(makeChatMessage('tutor', errorMessage))
  } finally {
    isAiTyping.value = false
    await scrollToLatest()
  }
}

async function sendMessage(contentOverride?: string) {
  const content = (contentOverride ?? draft.value).trim()
  if (!content || isAiTyping.value || isLocked.value) return
  draft.value = ''
  await sendTutorContext(content)
}

async function checkSolution() {
  if (checking.value || isAiTyping.value || isLocked.value) return
  checking.value = true
  feedback.value = ''
  const exerciseId = props.classroom.exercises?.[challengeIndex.value]?.id
  if (!exerciseId) {
    feedbackType.value = 'error'
    feedback.value = 'Este reto no tiene un ejercicio asociado en el servidor. Pide a tu profesor que lo configure.'
    checking.value = false
    return
  }
  const assembledIds = flattenBlockTokens(solution.value)
  const isCorrect = assembledIds.length === challenge.value.answer.length
    && assembledIds.every((blockId, index) => blockId === challenge.value.answer[index])

  if (!isCorrect) {
    console.info('[Impuls] Validating blocks:', { assembled: assembledIds, expected: challenge.value.answer })
    feedbackType.value = 'error'
    feedback.value = 'Aún no está en el orden esperado. Revisa qué bloque debe preparar cada acción; Aina te enviará una pista.'
    try {
      await sendTutorContext('He probado esta secuencia, pero no coincide con el objetivo. ¿Qué debería revisar primero para acercarme a la solución sin que me la des completa?')
    } finally {
      checking.value = false
    }
    return
  }

  solvedCount.value += 1
  completedAnswers.value.push({
    exercise_id: exerciseId,
    representation: createScratchBlockRepresentation(solution.value),
  })
  feedbackType.value = 'success'
  feedback.value = `¡Reto ${challengeIndex.value + 1} completado!`
  solution.value = []
  void persistTaskProgress()
  if (completedAnswers.value.length === challenges.value.length) {
  if (solvedCount.value === challenges.value.length) {
    await taskApi.completeExercise(props.classroom.id, exerciseId).catch((error) => console.warn('Could not complete exercise timing.', error))
    isLocked.value = true
    showCompletion.value = true
    await scrollToLatest()
    checking.value = false
    return
  }

  try {
    await taskApi.completeExercise(props.classroom.id, exerciseId).catch((error) => console.warn('Could not complete exercise timing.', error))
    await sendTutorContext(`He completado el reto ${challengeIndex.value + 1}. ¿Qué puedo observar en el siguiente?`)
  } finally {
    challengeIndex.value += 1
    await startCurrentExercise()
    checking.value = false
  }
}

async function skipExercise() {
  if (checking.value || isAiTyping.value || isLocked.value) return
  const exerciseId = props.classroom.exercises?.[challengeIndex.value]?.id
  if (!exerciseId) {
    feedbackType.value = 'error'
    feedback.value = 'Este reto no tiene un ejercicio asociado en el servidor. Pide a tu profesor que lo configure.'
    return
  }

  checking.value = true
  completedAnswers.value.push({
    exercise_id: exerciseId,
    representation: createScratchBlockRepresentation([]),
  })
  skippedExerciseIds.value = new Set([...skippedExerciseIds.value, exerciseId])
  feedbackType.value = 'error'
  feedback.value = 'Pregunta saltada. Se guardará como no resuelta y no contará como reto superado.'
  solution.value = []

  const isFinalExercise = completedAnswers.value.length === challenges.value.length
  if (!isFinalExercise) challengeIndex.value += 1
  await persistTaskProgress()

  if (isFinalExercise) {
    isLocked.value = true
    showCompletion.value = true
    await scrollToLatest()
  }
  checking.value = false
}

async function finalizeCompletion() {
  if (!showCompletion.value) return
  if (savedSubmission.value) {
    showCompletion.value = false
    emit('complete')
    return
  }
  if (submitting.value) return
  if (completedAnswers.value.length !== challenges.value.length || (props.classroom.exercises?.length ?? 0) !== challenges.value.length) {
    submissionError.value = `No se han encontrado las ${challenges.value.length} preguntas necesarias para guardar la entrega.`
    return
  }
  submitting.value = true
  submissionError.value = ''
  try {
    const submission = await taskApi.submitTask(props.classroom.id, { answers: completedAnswers.value })
    savedSubmission.value = submission
    taskSubmissions.value = [...taskSubmissions.value.filter((entry) => entry.student_id !== props.user.id), mapOwnSubmission(submission)]
  } catch (error) {
    console.error('Could not save task submission.', error)
    submissionError.value = 'No se pudo guardar tu entrega. Comprueba la conexión e inténtalo de nuevo.'
  } finally {
    submitting.value = false
  }
}

</script>

<template>
  <main class="chat-page challenge-page">
    <header class="challenge-topbar">
      <button class="challenge-exit" type="button" @click="emit('exit')">Salir</button>
      <div class="challenge-top-title"><span class="topbar-class-name">{{ classroom.title }}</span><span>Reto {{ challengeNumber }} de {{ challengeCount }} · {{ classroom.course }}</span></div>
      <div class="challenge-top-actions">
        <span class="timer-pill"><span class="timer-dot"></span><Clock3 :size="15" /> {{ timerLabel }}</span>
        <button class="icon-button" type="button" aria-label="Centro de ayuda" title="Centro de ayuda" @click="showHelp = true"><CircleHelp :size="17" /></button>
        <div class="popover-anchor"><button class="icon-button notification-button" type="button" aria-label="Notificaciones" :aria-expanded="showNotifications" @click="showNotifications = !showNotifications"><Bell :size="17" /></button><div v-if="showNotifications" class="ui-popover notification-popover"><div class="popover-heading"><strong>Notificaciones</strong></div><p class="notification-empty">No tienes notificaciones nuevas.</p></div></div>
        <button class="topbar-avatar-button avatar avatar-lilac" type="button" aria-label="Mi perfil" @click="showProfile = true">{{ user.initials }}</button>
      </div>
    </header>

    <div class="challenge-workspace">
      <aside class="leaderboard-panel" aria-label="Clasificación en tiempo real">
        <div class="workspace-panel-heading"><div class="leaderboard-heading-icon"><Medal :size="19" /></div><div><h2>Clasificación en tiempo real</h2><p>Entregas de {{ classroom.course }}</p></div></div>
        <div class="leaderboard-summary"><span><strong>{{ leaderboard.length }}</strong> participantes</span><span><span class="live-dot"></span> En directo</span></div>
        <ol class="leaderboard-list">
          <li v-for="(entry, index) in leaderboard" :key="entry.id" :class="['leaderboard-entry', { 'is-current-student': entry.isCurrent }]">
            <span class="leaderboard-rank">{{ String(index + 1).padStart(2, '0') }}</span><span class="leaderboard-avatar">{{ entry.initials }}</span>
            <div class="leaderboard-student"><div class="leaderboard-name"><strong>{{ entry.name }}</strong><span v-if="entry.isCurrent" class="you-badge">Tú</span></div><div class="leaderboard-progress-copy"><span>{{ entry.completedChallenges }}/{{ challengeCount }} retos</span><span>{{ entry.points }} pts</span></div><div class="leaderboard-progress"><span :style="{ width: `${Math.min(100, entry.completedChallenges / challengeCount * 100)}%` }"></span></div></div>
            <span class="leaderboard-time">{{ entry.submittedAt ? formatSubmissionDate(entry.submittedAt) : entry.completedChallenges >= challengeCount ? 'Completado' : 'En curso' }}</span>
          </li>
        </ol>
        <p v-if="!leaderboard.length" class="leaderboard-empty">Aún no hay alumnos con entregas en este reto.</p>
        <div class="leaderboard-self-card"><Sparkles :size="17" /><span><strong>Tu posición mejora con cada reto</strong><small>Completa los {{ challengeCount }} para aparecer en lo más alto.</small></span></div>
      </aside>

      <section class="block-workspace" aria-label="Reto de bloques">
        <div class="exercise-heading"><div><span class="exercise-kicker">{{ classroom.course }} · RETO {{ challengeNumber }} DE {{ challengeCount }}</span><h1>{{ challenge.title }}</h1></div><span class="points-chip"><Sparkles :size="15" /> {{ savedSubmission?.score_points ?? '—' }} pts</span></div>
        <div class="exercise-progress"><span :style="{ width: `${progressPercentage}%` }"></span></div>
        <aside class="task-statement-card"><span>ENUNCIADO GENERAL DEL RETO</span><p>{{ taskStatement }}</p></aside>
        <p class="exercise-prompt">{{ challenge.prompt }}</p>
        <div class="objective-note"><Lightbulb :size="17" /><span><strong>Objetivo:</strong> {{ challenge.objective }}</span></div>

        <section class="block-section"><div class="block-section-heading"><div><h2>Bloques disponibles</h2><p>Haz clic para añadir o arrastra cada bloque a tu secuencia.</p></div><span>{{ challenge.blocks.length }} bloques</span></div>
          <div class="block-palette"><button v-for="block in challenge.blocks" :key="block.id" :class="['logic-block', `scratch-${getBlockShape(block.id)}`]" type="button" :disabled="isLocked" :draggable="!isLocked" @click="addBlock(block.id)" @dragstart="startPaletteDrag($event, block.id)" @dragend="finishDrag"><span class="palette-block-heading"><GripVertical :size="17" /><strong>{{ block.label }}</strong></span><span v-if="getBlockShape(block.id) === 'control'" class="palette-control-slot">Arrastra bloques aquí dentro</span><small>{{ block.hint }}</small><span v-if="getBlockShape(block.id) === 'control'" class="palette-control-foot"></span></button></div>
        </section>

        <section class="sequence-section"><div class="block-section-heading"><div><h2>Tu secuencia de bloques</h2><p>Encaja los bloques de arriba abajo; arrastra para reordenar o anidar.</p></div><span>{{ solutionCount }} bloques</span></div>
          <div class="solution-dropzone" :class="{ 'dropzone-active': draggedItem !== null }" @dragover.prevent @drop="addToEnd">
            <div v-if="solution.length" class="solution-stack"><ScratchScriptBlock v-for="(block, index) in solution" :key="block.id" :block="block" :path="[index]" :parent-path="[]" :index="index" :sibling-count="solution.length" :locked="isLocked" @drag-start="startSolutionDrag" @drag-end="finishDrag" @drop-at="dropBlock" @reorder="moveBlock" @remove="removeBlock" /><div class="drop-end-marker" @dragover.prevent @drop.stop="addToEnd">Suelta aquí para añadir al final</div></div>
            <div v-else class="drop-placeholder"><span class="drop-placeholder-icon">＋</span><strong>Tu secuencia empieza aquí</strong><small>Elige bloques de la paleta o arrástralos a esta zona.</small></div>
          </div>
        </section>

        <div v-if="feedback" :class="['exercise-feedback', `feedback-${feedbackType}`]" role="status"><Check v-if="feedbackType === 'success'" :size="18" /><CircleHelp v-else :size="18" />{{ feedback }}</div>
        <div class="exercise-actions"><button class="reset-blocks-button" type="button" :disabled="!solutionCount || isLocked" @click="resetBlocks"><RotateCcw :size="16" /> Reiniciar bloques</button><button class="skip-exercise-button" type="button" :disabled="checking || isAiTyping || isLocked" @click="skipExercise">Saltar pregunta</button><button class="check-solution-button" type="button" :disabled="checking || isAiTyping || isLocked" @click="checkSolution">{{ checking ? 'Comprobando...' : 'Comprobar solución' }} <Check :size="17" /></button></div>
        <button class="hint-link" type="button" :disabled="isAiTyping || isLocked" @click="showHint = !showHint; showHint && sendMessage('Dame una pista sobre este reto, sin decirme la solución.')"><Lightbulb :size="16" /> {{ showHint ? 'Pista enviada a Aina' : 'Pedir una pista a Aina' }}</button>
      </section>

      <section class="tutor-panel tutor-workspace-panel" aria-label="Chat con Aina, tutora IA">
        <div class="tutor-panel-head"><div class="tutor-avatar"><Sparkles :size="19" /></div><div><strong>Aina <span>· Tutora IA</span></strong><small><span class="online-dot"></span> Aquí para ayudarte a pensar</small></div></div>
        <div ref="chatMessages" class="chat-messages"><div class="chat-date"><span></span><small>HOY</small><span></span></div><div v-for="message in messages" :key="message.id" :class="['chat-message', `message-${message.role}`]"><div v-if="message.role === 'tutor'" class="message-avatar"><Sparkles :size="13" /></div><div class="message-stack"><span v-if="message.role !== 'student'" class="message-author">{{ message.author }}</span><div class="message-bubble">{{ message.content }}</div><small class="message-time">{{ message.time }}</small></div></div><div v-if="isAiTyping" class="typing-indicator"><span></span><span></span><span></span><small>Aina está pensando...</small></div></div>
        <div class="tutor-quick-questions"><button type="button" :disabled="isAiTyping || isLocked" @click="sendMessage('Dame una pista para este reto, sin resolverlo por mí.')">Pedir una pista a Aina</button><button type="button" :disabled="isAiTyping || isLocked" @click="sendMessage('¿Por qué puede fallar mi orden de bloques?')">¿Por qué falla mi orden?</button></div>
        <div class="chat-composer"><div class="composer-tools"><span>Tus ideas son importantes</span></div><form class="composer-form" @submit.prevent="sendMessage()"><input v-model="draft" aria-label="Escribe tu mensaje" placeholder="Escribe lo que estás pensando..." :disabled="isAiTyping || isLocked" /><button class="send-button" type="submit" aria-label="Enviar el mensaje" :disabled="!draft.trim() || isAiTyping || isLocked"><Send :size="17" /></button></form></div>
      </section>
    </div>

    <ProfileModal v-if="showProfile" :user="user" @close="showProfile = false" @logout="emit('logout')" @update-name="emit('updateName', $event)" />
    <div v-if="showHelp" class="modal-backdrop" role="presentation" @click.self="showHelp = false"><section class="utility-modal" role="dialog" aria-modal="true" aria-labelledby="chat-help-title"><button class="modal-close icon-button" type="button" aria-label="Cerrar" @click="showHelp = false"><X :size="18" /></button><span class="welcome-kicker">AYUDA PARA AVANZAR</span><h2 id="chat-help-title">Tu espacio de retos</h2><p>Construye una solución visual y revisa cómo colaboran los bloques, paso a paso.</p><ul class="utility-list"><li>Pulsa un bloque para añadirlo o arrástralo para colocarlo en el lugar adecuado.</li><li>Pulsa un bloque de tu secuencia para quitarlo y vuelve a ordenar cuando quieras.</li><li>Aina te dará preguntas y pistas para que descubras la lógica sin resolver el reto por ti.</li></ul><div class="utility-actions"><button class="button button-primary" type="button" @click="showHelp = false">Volver al reto</button></div></section></div>
    <div v-if="showCompletion" class="modal-backdrop completion-backdrop" role="presentation"><section class="completion-modal" role="dialog" aria-modal="true" aria-labelledby="completion-title"><div class="completion-confetti"><Sparkles :size="25" /></div><span class="welcome-kicker">¡LO HAS CONSEGUIDO!</span><h2 id="completion-title">{{ skippedCount ? 'Has llegado al final de las preguntas' : '¡Has completado todos los retos!' }}</h2><p>{{ skippedCount ? `${skippedCount} pregunta${skippedCount === 1 ? '' : 's'} queda${skippedCount === 1 ? '' : 'n'} sin resolver y se enviará${skippedCount === 1 ? '' : 'n'} como incorrecta${skippedCount === 1 ? '' : 's'}.` : finalGrade === null ? 'Tu nota aparece cuando el servidor haya evaluado la entrega.' : 'Tu profesor ya ha evaluado la entrega.' }}</p><p v-if="teacherComment" class="completion-teacher-feedback">Comentario de tu profesor: «{{ teacherComment }}»</p><div class="final-grade"><strong>{{ finalGrade === null ? '—' : finalGrade.toFixed(1) }}</strong><span>/ 10</span><small>{{ savedSubmission ? gradeLabel : 'Entrega sin guardar' }}</small></div><div class="completion-stats"><div><strong>{{ savedSubmission?.score_points ?? '—' }}</strong><span>puntos guardados</span></div><div><strong>{{ timerLabel }}</strong><span>tiempo en el reto</span></div><div><strong>{{ solvedCount }}/4</strong><span>retos superados</span></div></div><ol class="completion-steps"><li v-for="(item, index) in challenges" :key="item.title" :class="{ 'completion-step-skipped': skippedExerciseIds.has(classroom.exercises?.[index]?.id ?? '') }"><span><X v-if="skippedExerciseIds.has(classroom.exercises?.[index]?.id ?? '')" :size="15" /><Check v-else :size="15" /></span><strong>Reto {{ index + 1 }} · {{ skippedExerciseIds.has(classroom.exercises?.[index]?.id ?? '') ? 'Sin resolver' : 'Superado' }}</strong><small>{{ item.title }}</small></li></ol><p v-if="submissionError" class="exercise-feedback feedback-error" role="alert">{{ submissionError }}</p><button class="button button-primary completion-finish" type="button" :disabled="submitting" @click="finalizeCompletion">{{ submitting ? 'Guardando entrega...' : savedSubmission ? 'Finalizar y ver mis clases' : 'Guardar entrega y consultar nota' }}</button></section></div>
  </main>
</template>

<style scoped>
.chat-page {
  --chat-ink: #1e293b;
  --chat-muted: #64748b;
  --chat-line: #e2e8f0;
  --chat-indigo: #6366f1;
  --chat-indigo-dark: #4f46e5;
  display: flex;
  min-height: 100vh;
  flex-direction: column;
  color: var(--chat-ink);
  background: #f8fafc;
  font-family: Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
}

.chat-page button,
.chat-page input {
  font: inherit;
}

.challenge-topbar {
  z-index: 5;
  display: flex;
  height: 72px;
  flex: 0 0 72px;
  align-items: center;
  gap: 20px;
  padding: 0 24px;
  border-bottom: 1px solid var(--chat-line);
  background: #fff;
}

.challenge-exit {
  display: inline-flex;
  min-height: 38px;
  align-items: center;
  padding: 0 14px;
  border: 1px solid var(--chat-line);
  border-radius: 10px;
  color: #475569;
  background: #fff;
  font-size: 13px;
  font-weight: 650;
  cursor: pointer;
}

.challenge-exit:hover { border-color: #c7d2fe; color: var(--chat-indigo); background: #f8faff; }
.challenge-top-title { display: flex; min-width: 0; align-items: center; justify-content: center; gap: 12px; margin: 0 auto; }
.topbar-class-name { overflow: hidden; color: #1e293b; font-size: 15px; font-weight: 750; text-overflow: ellipsis; white-space: nowrap; }
.challenge-top-title > span:not(.topbar-class-name) { padding: 6px 10px; border: 1px solid #e0e7ff; border-radius: 999px; color: #5146ce; background: #eef2ff; font-size: 11px; font-weight: 700; white-space: nowrap; }
.challenge-top-actions { display: flex; flex: 0 0 auto; align-items: center; gap: 9px; }
.timer-pill { display: inline-flex; height: 34px; align-items: center; gap: 7px; padding: 0 11px; border: 1px solid #dbeafe; border-radius: 999px; color: #334155; background: #f8fbff; font-size: 12px; font-variant-numeric: tabular-nums; font-weight: 700; }
.timer-dot, .online-dot { width: 7px; height: 7px; flex: 0 0 auto; border-radius: 50%; background: #22c55e; box-shadow: 0 0 0 3px #22c55e20; }
.icon-button { position: relative; display: inline-grid; width: 36px; height: 36px; flex: 0 0 auto; place-items: center; border: 0; border-radius: 10px; color: #64748b; background: transparent; cursor: pointer; }
.icon-button:hover { color: var(--chat-indigo); background: #eef2ff; }
.notification-button { position: relative; }
.notification-badge { position: absolute; top: 2px; right: 1px; display: grid; min-width: 16px; height: 16px; place-items: center; padding: 0 3px; border: 2px solid #fff; border-radius: 999px; color: #fff; background: #ef4444; font-size: 9px; font-style: normal; font-weight: 750; }
.topbar-avatar-button { border: 0; cursor: pointer; }
.avatar { display: inline-grid; width: 36px; height: 36px; flex: 0 0 auto; place-items: center; border-radius: 50%; font-size: 11px; font-weight: 750; }
.avatar-lilac { color: #5146ce; background: #e9e7ff; }
.popover-anchor { position: relative; display: inline-flex; }
.ui-popover { position: absolute; z-index: 20; top: calc(100% + 10px); right: 0; width: min(320px, calc(100vw - 32px)); padding: 12px; border: 1px solid var(--chat-line); border-radius: 14px; background: #fff; box-shadow: 0 16px 40px #0f172a1c; }
.popover-heading { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 4px 3px 11px; color: #334155; font-size: 12px; }
.popover-heading button { padding: 0; border: 0; color: var(--chat-indigo); background: transparent; font-size: 10px; font-weight: 650; cursor: pointer; }
.notification-item { display: flex; width: 100%; align-items: flex-start; gap: 10px; padding: 11px 8px; border: 0; border-top: 1px solid #f1f5f9; color: inherit; text-align: left; background: #fff; cursor: pointer; }
.notification-item:hover { background: #f8fafc; }
.notification-item > span:first-child { width: 7px; height: 7px; flex: 0 0 auto; margin-top: 5px; border-radius: 50%; background: var(--chat-indigo); }
.notification-item > span:last-child { display: grid; gap: 4px; }
.notification-item strong { color: #334155; font-size: 11px; line-height: 1.45; }
.notification-item small { color: #94a3b8; font-size: 10px; }

.challenge-workspace {
  display: grid;
  min-height: 620px;
  height: calc(100vh - 80px);
  grid-template-columns: 280px minmax(0, 1fr) 360px;
  align-items: stretch;
  gap: 20px;
  padding: 20px;
}

.leaderboard-panel,
.block-workspace,
.tutor-workspace-panel {
  min-width: 0;
  border: 1px solid var(--chat-line);
  border-radius: 16px;
  background: #fff;
  box-shadow: 0 3px 12px #0f172a08;
}

.leaderboard-panel { display: flex; min-height: 0; flex-direction: column; overflow: hidden; padding: 18px 15px 14px; }
.workspace-panel-heading { display: flex; align-items: center; gap: 10px; padding: 1px 2px 15px; }
.leaderboard-heading-icon { display: grid; width: 38px; height: 38px; flex: 0 0 auto; place-items: center; border-radius: 12px; color: #b7791f; background: #fef3c7; }
.workspace-panel-heading h2 { margin: 0; color: #1e293b; font-size: 13px; font-weight: 750; }
.workspace-panel-heading p { margin: 4px 0 0; color: #94a3b8; font-size: 10px; }
.leaderboard-summary { display: flex; align-items: center; justify-content: space-between; gap: 7px; padding: 11px 3px; border-top: 1px solid #f1f5f9; border-bottom: 1px solid #f1f5f9; color: #64748b; font-size: 10px; }
.leaderboard-summary strong { color: #334155; }
.leaderboard-summary > span:last-child { display: inline-flex; align-items: center; gap: 6px; color: #16a36a; font-weight: 650; }
.live-dot { width: 6px; height: 6px; border-radius: 50%; background: #22c55e; box-shadow: 0 0 0 3px #22c55e20; }
.leaderboard-list { display: grid; min-height: 0; gap: 5px; overflow-y: auto; margin: 0; padding: 11px 0; list-style: none; }
.leaderboard-empty { margin: 14px 4px; color: #64748b; font-size: 13px; line-height: 1.5; text-align: center; }
.leaderboard-entry { display: grid; grid-template-columns: 20px 32px minmax(0, 1fr); align-items: center; gap: 8px; padding: 10px 7px; border: 1px solid transparent; border-radius: 12px; }
.leaderboard-entry.is-current-student { border-color: #e0e7ff; background: #f5f5ff; }
.leaderboard-rank { color: #94a3b8; font-size: 10px; font-variant-numeric: tabular-nums; font-weight: 700; }
.leaderboard-avatar { display: grid; width: 32px; height: 32px; place-items: center; border-radius: 50%; color: #5b52c5; background: #edeaff; font-size: 9px; font-weight: 750; }
.leaderboard-entry:nth-child(3n + 2) .leaderboard-avatar { color: #b45340; background: #fff0ec; }
.leaderboard-entry:nth-child(3n) .leaderboard-avatar { color: #147d66; background: #e7f8f1; }
.leaderboard-student { min-width: 0; }
.leaderboard-name { display: flex; align-items: center; gap: 6px; min-width: 0; }
.leaderboard-name strong { overflow: hidden; color: #334155; font-size: 10px; font-weight: 700; text-overflow: ellipsis; white-space: nowrap; }
.you-badge { padding: 2px 6px; border-radius: 999px; color: #5146ce; background: #e8e7ff; font-size: 8px; font-weight: 750; }
.leaderboard-progress-copy { display: flex; justify-content: space-between; gap: 5px; margin-top: 6px; color: #94a3b8; font-size: 8px; }
.leaderboard-progress { height: 4px; overflow: hidden; margin-top: 5px; border-radius: 999px; background: #eef2f7; }
.leaderboard-progress > span { display: block; height: 100%; border-radius: inherit; background: var(--chat-indigo); transition: width .25s ease; }
.leaderboard-time { grid-column: 3; justify-self: end; color: #94a3b8; font-size: 8px; font-variant-numeric: tabular-nums; }
.leaderboard-self-card { display: flex; align-items: flex-start; gap: 9px; margin-top: auto; padding: 12px 10px; border-radius: 12px; color: #6d5bd0; background: #f5f3ff; }
.leaderboard-self-card > span { display: grid; gap: 4px; }
.leaderboard-self-card strong { color: #5146a8; font-size: 10px; }
.leaderboard-self-card small { color: #8178b4; font-size: 9px; line-height: 1.5; }

.block-workspace { min-height: 0; overflow-y: auto; padding: 22px; }
.exercise-heading { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
.exercise-kicker { color: #8181a2; font-size: 9px; font-weight: 800; letter-spacing: 1px; text-transform: uppercase; }
.exercise-heading h1 { margin: 7px 0 0; color: #1e293b; font-size: clamp(20px, 2vw, 25px); font-weight: 750; letter-spacing: -.7px; line-height: 1.2; }
.points-chip { display: inline-flex; flex: 0 0 auto; align-items: center; gap: 5px; padding: 7px 10px; border: 1px solid #fde68a; border-radius: 999px; color: #a16207; background: #fffbeb; font-size: 10px; font-weight: 750; }
.exercise-progress { height: 5px; overflow: hidden; margin: 17px 0; border-radius: 999px; background: #eef2f7; }
.exercise-progress > span { display: block; height: 100%; border-radius: inherit; background: linear-gradient(90deg, #818cf8, #6366f1); transition: width .3s ease; }
.task-statement-card { margin: 0 0 12px; padding: 13px 15px; border: 1px solid #e4e1fb; border-left: 4px solid #7668d8; border-radius: 11px; background: #f8f7ff; }
.task-statement-card > span { color: #7668d8; font-size: 10px; font-weight: 800; letter-spacing: .75px; }
.task-statement-card p { margin: 6px 0 0; color: #4f4c68; font-size: 13px; line-height: 1.55; white-space: pre-wrap; }
.exercise-prompt { margin: 0; color: #475569; font-size: 12px; line-height: 1.7; }
.objective-note { display: flex; align-items: flex-start; gap: 9px; margin-top: 13px; padding: 11px 12px; border: 1px solid #e0e7ff; border-radius: 11px; color: #6c63c4; background: #f7f7ff; font-size: 10px; line-height: 1.55; }
.objective-note svg { flex: 0 0 auto; }
.objective-note strong { color: #4f46a5; }
.block-section, .sequence-section { margin-top: 20px; }
.block-section-heading { display: flex; align-items: flex-end; justify-content: space-between; gap: 10px; margin-bottom: 11px; }
.block-section-heading h2 { margin: 0; color: #334155; font-size: 12px; font-weight: 750; }
.block-section-heading p { margin: 4px 0 0; color: #94a3b8; font-size: 9px; line-height: 1.45; }
.block-section-heading > span { flex: 0 0 auto; color: #94a3b8; font-size: 9px; }
.block-palette { display: flex; flex-wrap: wrap; gap: 10px; }
.logic-block { display: grid; min-width: 140px; max-width: 190px; grid-template-columns: 16px minmax(0, 1fr); align-items: center; column-gap: 5px; row-gap: 4px; padding: 9px 10px; border: 1px solid; border-radius: 11px; text-align: left; cursor: grab; transition: transform .16s ease, box-shadow .16s ease; }
.logic-block:hover:not(:disabled) { z-index: 1; box-shadow: 0 7px 16px #0f172a14; transform: translateY(-2px); }
.logic-block:active { cursor: grabbing; }
.logic-block > svg { grid-row: span 2; opacity: .65; }
.logic-block > span { font-size: 10px; font-weight: 700; line-height: 1.35; }
.logic-block > small { grid-column: 2; font-size: 8px; opacity: .75; }
.logic-block:disabled { cursor: not-allowed; }
.block-violet { border-color: #ddd6fe; color: #6d48bf; background: #f5f0ff; }
.block-blue { border-color: #bfdbfe; color: #2563a8; background: #eff6ff; }
.block-amber { border-color: #fde68a; color: #a16207; background: #fffbeb; }
.block-green { border-color: #a7f3d0; color: #087c5a; background: #ecfdf5; }
.block-pink { border-color: #fbcfe8; color: #b83276; background: #fdf2f8; }
.block-cyan { border-color: #a5f3fc; color: #0e7490; background: #ecfeff; }
.block-slate { border-color: #cbd5e1; color: #475569; background: #f8fafc; }
.logic-block.block-used { opacity: .42; }
.solution-dropzone { display: flex; min-height: 180px; flex-wrap: wrap; align-content: flex-start; align-items: flex-start; gap: 9px; padding: 14px; border: 2px dashed #cbd5e1; border-radius: 12px; background: #fbfdff; transition: border-color .16s ease, background .16s ease; }
.solution-dropzone.dropzone-active { border-color: #818cf8; background: #f7f7ff; }
.drop-placeholder { display: flex; width: 100%; min-height: 145px; flex-direction: column; align-items: center; justify-content: center; gap: 7px; color: #64748b; text-align: center; }
.drop-placeholder-icon { display: grid; width: 34px; height: 34px; place-items: center; border-radius: 10px; color: #6366f1; background: #eef2ff; font-size: 22px; }
.drop-placeholder strong { color: #475569; font-size: 11px; }
.drop-placeholder small { max-width: 250px; color: #94a3b8; font-size: 9px; line-height: 1.5; }
.solution-block { display: inline-flex; max-width: 100%; align-items: center; gap: 7px; padding: 7px 8px; border: 1px solid; border-radius: 9px; cursor: grab; }
.solution-block > svg { flex: 0 0 auto; opacity: .65; }
.solution-block > strong { overflow: hidden; font-size: 9px; text-overflow: ellipsis; white-space: nowrap; }
.solution-number { display: grid; width: 17px; height: 17px; flex: 0 0 auto; place-items: center; border-radius: 50%; color: inherit; background: #fff9; font-size: 8px; font-weight: 750; }
.solution-block > button { display: grid; width: 21px; height: 21px; flex: 0 0 auto; place-items: center; border: 0; border-radius: 6px; color: inherit; background: #fff9; cursor: pointer; }
.drop-end-marker { align-self: center; padding: 5px 8px; border: 1px dashed #cbd5e1; border-radius: 7px; color: #94a3b8; font-size: 8px; }
.exercise-feedback { display: flex; align-items: flex-start; gap: 8px; margin-top: 13px; padding: 10px 12px; border: 1px solid; border-radius: 10px; font-size: 10px; line-height: 1.5; }
.feedback-success { border-color: #a7f3d0; color: #047857; background: #ecfdf5; }
.feedback-error { border-color: #fecaca; color: #b91c1c; background: #fef2f2; }
.exercise-actions { display: grid; grid-template-columns: minmax(0, .9fr) minmax(0, .8fr) minmax(0, 1.3fr); gap: 10px; margin-top: 17px; }
.reset-blocks-button, .check-solution-button { display: inline-flex; min-height: 40px; align-items: center; justify-content: center; gap: 8px; padding: 0 13px; border: 1px solid; border-radius: 10px; font-size: 10px; font-weight: 700; cursor: pointer; transition: background .16s ease, transform .16s ease; }
.reset-blocks-button { border-color: var(--chat-line); color: #475569; background: #fff; }
.skip-exercise-button { display: inline-flex; min-height: 40px; align-items: center; justify-content: center; padding: 0 10px; border: 1px solid #fed7aa; border-radius: 10px; color: #9a3412; background: #fff7ed; font-size: 10px; font-weight: 700; cursor: pointer; }
.skip-exercise-button:hover:not(:disabled) { border-color: #fdba74; background: #ffedd5; }
.skip-exercise-button:disabled { opacity: .5; cursor: not-allowed; }
.reset-blocks-button:hover:not(:disabled) { background: #f8fafc; transform: translateY(-1px); }
.check-solution-button { border-color: var(--chat-indigo); color: #fff; background: var(--chat-indigo); box-shadow: 0 5px 12px #6366f133; }
.check-solution-button:hover:not(:disabled) { border-color: var(--chat-indigo-dark); background: var(--chat-indigo-dark); transform: translateY(-1px); }
.reset-blocks-button:disabled, .check-solution-button:disabled { opacity: .5; cursor: not-allowed; }
.hint-link { display: inline-flex; align-items: center; gap: 6px; margin-top: 12px; padding: 4px 0; border: 0; color: #6258d4; background: transparent; font-size: 10px; font-weight: 700; cursor: pointer; }
.hint-link:hover:not(:disabled) { color: #4338ca; }
.hint-link:disabled { opacity: .55; cursor: wait; }

.tutor-workspace-panel { display: flex; min-height: 0; flex-direction: column; overflow: hidden; }
.tutor-panel-head { display: flex; flex: 0 0 auto; align-items: center; gap: 11px; padding: 17px 16px; border-bottom: 1px solid #eef2f7; }
.tutor-avatar { display: grid; width: 39px; height: 39px; flex: 0 0 auto; place-items: center; border-radius: 13px; color: #fff; background: linear-gradient(140deg, #818cf8, #6366f1); box-shadow: 0 5px 12px #6366f133; }
.tutor-panel-head > div:last-child { display: grid; gap: 5px; }
.tutor-panel-head strong { color: #334155; font-size: 12px; }
.tutor-panel-head strong span { color: #64748b; font-weight: 550; }
.tutor-panel-head small { display: inline-flex; align-items: center; gap: 7px; color: #94a3b8; font-size: 9px; }
.online-dot { width: 6px; height: 6px; }
.chat-messages { display: flex; min-height: 0; flex: 1; flex-direction: column; gap: 14px; overflow-y: auto; padding: 15px 13px; }
.chat-date { display: flex; align-items: center; gap: 8px; color: #a3adba; }
.chat-date > span { height: 1px; flex: 1; background: #eef2f7; }
.chat-date small { font-size: 8px; font-weight: 700; letter-spacing: .8px; }
.chat-message { display: flex; max-width: 100%; align-items: flex-end; gap: 7px; }
.message-avatar { display: grid; width: 25px; height: 25px; flex: 0 0 auto; place-items: center; border-radius: 9px; color: #6258d4; background: #eeedff; }
.message-stack { display: flex; max-width: 88%; flex-direction: column; align-items: flex-start; gap: 4px; }
.message-author { color: #7c8494; font-size: 9px; font-weight: 700; }
.message-bubble { padding: 10px 11px; border: 1px solid #e8eaf7; border-radius: 4px 13px 13px; color: #475569; background: #f5f6ff; font-size: 10px; line-height: 1.65; overflow-wrap: anywhere; }
.message-time { color: #a3adba; font-size: 8px; }
.message-student { justify-content: flex-end; }
.message-student .message-stack { align-items: flex-end; }
.message-student .message-bubble { border-color: #6366f1; border-radius: 13px 4px 13px 13px; color: #fff; background: #6366f1; }
.message-student .message-time { text-align: right; }
.message-teacher { justify-content: flex-end; }
.message-teacher .message-stack { align-items: flex-end; }
.typing-indicator { display: flex; align-items: center; gap: 4px; color: #818cf8; }
.typing-indicator > span { width: 5px; height: 5px; border-radius: 50%; background: currentColor; animation: typing-bounce 1s infinite ease-in-out; }
.typing-indicator > span:nth-child(2) { animation-delay: .15s; }
.typing-indicator > span:nth-child(3) { animation-delay: .3s; }
.typing-indicator small { margin-left: 4px; color: #94a3b8; font-size: 8px; }
@keyframes typing-bounce { 50% { opacity: .35; transform: translateY(-3px); } }
.tutor-quick-questions { display: flex; flex-wrap: wrap; gap: 6px; padding: 0 13px 12px; }
.tutor-quick-questions button { padding: 7px 9px; border: 1px solid #e0e7ff; border-radius: 999px; color: #5b55be; background: #f7f7ff; font-size: 8px; font-weight: 650; cursor: pointer; }
.tutor-quick-questions button:hover:not(:disabled) { border-color: #c7d2fe; background: #eef2ff; }
.tutor-quick-questions button:disabled { opacity: .55; cursor: wait; }
.chat-composer { flex: 0 0 auto; padding: 11px 13px 13px; border-top: 1px solid #eef2f7; background: #fff; }
.composer-tools { margin-bottom: 8px; color: #94a3b8; font-size: 8px; }
.composer-form { display: flex; min-height: 42px; align-items: center; gap: 7px; padding: 4px 5px 4px 11px; border: 1px solid #dfe4ee; border-radius: 12px; background: #fff; }
.composer-form:focus-within { border-color: #a5b4fc; box-shadow: 0 0 0 3px #6366f118; }
.composer-form input { width: 100%; min-width: 0; height: 32px; border: 0; outline: 0; color: #334155; background: transparent; font-size: 9px; }
.composer-form input::placeholder { color: #a0a9b7; }
.send-button { display: grid; width: 32px; height: 32px; flex: 0 0 auto; place-items: center; border: 0; border-radius: 9px; color: #fff; background: var(--chat-indigo); cursor: pointer; }
.send-button:hover:not(:disabled) { background: var(--chat-indigo-dark); }
.send-button:disabled { opacity: .45; cursor: not-allowed; }

.modal-backdrop { position: fixed; z-index: 50; inset: 0; display: grid; overflow-y: auto; place-items: center; padding: 24px; background: rgba(15, 23, 42, .5); backdrop-filter: blur(3px); }
.completion-backdrop { z-index: 60; }
.utility-modal, .completion-modal { position: relative; width: min(100%, 480px); padding: 30px; border: 1px solid #e2e8f0; border-radius: 20px; background: #fff; box-shadow: 0 24px 70px #0f172a33; }
.modal-close { position: absolute; top: 13px; right: 13px; }
.welcome-kicker { color: #8181a2; font-size: 9px; font-weight: 800; letter-spacing: 1.25px; }
.utility-modal h2, .completion-modal h2 { margin: 9px 0; color: #1e293b; font-size: 23px; font-weight: 750; letter-spacing: -.5px; }
.utility-modal > p, .completion-modal > p { color: #64748b; font-size: 12px; line-height: 1.7; }
.utility-list { display: grid; gap: 9px; margin: 17px 0; padding-left: 19px; color: #475569; font-size: 11px; line-height: 1.6; }
.utility-list li::marker { color: var(--chat-indigo); }
.utility-actions { display: flex; justify-content: flex-end; margin-top: 19px; }
.button { display: inline-flex; min-height: 42px; align-items: center; justify-content: center; gap: 8px; padding: 0 15px; border: 0; border-radius: 10px; font-size: 11px; font-weight: 700; cursor: pointer; }
.button-primary { color: #fff; background: var(--chat-indigo); box-shadow: 0 6px 15px #6366f133; }
.button-primary:hover { background: var(--chat-indigo-dark); }
.completion-modal { width: min(100%, 560px); padding: 31px; text-align: center; }
.completion-confetti { display: grid; width: 52px; height: 52px; place-items: center; margin: 0 auto 15px; border-radius: 16px; color: #fff; background: linear-gradient(145deg, #818cf8, #6366f1); box-shadow: 0 9px 19px #6366f13d; }
.completion-modal h2 { margin: 9px 0 6px; font-size: 25px; }
.completion-modal > p { margin: 0; }
.final-grade { display: grid; width: 112px; min-height: 112px; grid-template-columns: auto auto; grid-template-rows: auto auto; align-content: center; justify-content: center; column-gap: 3px; margin: 20px auto; border: 6px solid #e0e7ff; border-radius: 50%; color: #4f46e5; background: #f5f5ff; }
.final-grade strong { grid-row: 1; grid-column: 1; font-size: 31px; font-variant-numeric: tabular-nums; line-height: 1; }
.final-grade > span { grid-row: 1; grid-column: 2; align-self: end; margin: 0 0 2px; color: #8b8bb0; font-size: 10px; }
.final-grade small { grid-row: 2; grid-column: 1 / -1; margin-top: 6px; color: #7068ca; font-size: 9px; font-weight: 700; }
.completion-stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; padding: 13px 0; border-top: 1px solid #eef2f7; border-bottom: 1px solid #eef2f7; }
.completion-stats > div { display: grid; gap: 4px; }
.completion-stats strong { color: #334155; font-size: 14px; font-variant-numeric: tabular-nums; }
.completion-stats span { color: #94a3b8; font-size: 8px; }
.completion-steps { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 7px; margin: 15px 0; padding: 0; list-style: none; text-align: left; }
.completion-steps li { display: grid; grid-template-columns: 22px minmax(0, 1fr); align-items: center; column-gap: 7px; padding: 8px; border-radius: 9px; background: #f8fafc; }
.completion-steps li > span { display: grid; width: 22px; height: 22px; grid-row: span 2; place-items: center; border-radius: 50%; color: #059669; background: #d1fae5; }
.completion-steps li.completion-step-skipped > span { color: #b45309; background: #fef3c7; }
.completion-steps li.completion-step-skipped { background: #fffbeb; }
.completion-steps strong { color: #475569; font-size: 9px; }
.completion-steps small { overflow: hidden; color: #94a3b8; font-size: 8px; text-overflow: ellipsis; white-space: nowrap; }
.completion-finish { width: 100%; }
.toast-message { position: fixed; z-index: 70; right: 22px; bottom: 20px; padding: 12px 16px; border: 1px solid #dbeafe; border-radius: 12px; color: #334155; background: #fff; box-shadow: 0 12px 30px #0f172a1c; font-size: 11px; }

@media (max-width: 1250px) {
  .challenge-workspace { grid-template-columns: 235px minmax(0, 1fr) 320px; gap: 14px; padding: 14px; }
  .block-workspace { padding: 18px; }
  .logic-block { min-width: 125px; }
}

@media (max-width: 980px) {
  .challenge-workspace { height: auto; min-height: calc(100vh - 72px); grid-template-columns: minmax(220px, .75fr) minmax(0, 1.5fr); align-items: start; }
  .leaderboard-panel { min-height: 520px; }
  .block-workspace { min-height: 520px; }
  .tutor-workspace-panel { min-height: 460px; grid-column: 1 / -1; }
}

@media (max-width: 680px) {
  .challenge-topbar { height: auto; min-height: 66px; flex-basis: auto; flex-wrap: wrap; gap: 9px; padding: 11px 14px; }
  .challenge-exit { min-height: 34px; padding: 0 10px; font-size: 11px; }
  .challenge-top-title { order: 3; width: 100%; justify-content: flex-start; margin: 0; }
  .topbar-class-name { max-width: 48vw; font-size: 12px; }
  .challenge-top-title > span:not(.topbar-class-name) { font-size: 9px; }
  .challenge-top-actions { gap: 4px; margin-left: auto; }
  .timer-pill { height: 31px; padding: 0 8px; font-size: 10px; }
  .challenge-workspace { min-height: 0; grid-template-columns: minmax(0, 1fr); gap: 12px; padding: 12px; }
  .leaderboard-panel { min-height: 0; max-height: 390px; }
  .leaderboard-list { max-height: 210px; }
  .block-workspace { min-height: 0; padding: 16px; }
  .tutor-workspace-panel { min-height: 460px; grid-column: auto; }
  .exercise-heading h1 { font-size: 20px; }
  .points-chip { padding: 6px 8px; font-size: 9px; }
  .logic-block { min-width: 0; max-width: none; flex: 1 1 138px; }
  .exercise-actions { grid-template-columns: repeat(2, minmax(0, 1fr)); align-items: stretch; gap: 8px; }
  .check-solution-button { grid-column: 1 / -1; }
  .reset-blocks-button, .skip-exercise-button, .check-solution-button { padding: 0 9px; font-size: 9px; }
  .modal-backdrop { padding: 14px; }
  .utility-modal, .completion-modal { padding: 25px 19px; }
  .completion-steps { grid-template-columns: minmax(0, 1fr); }
}

.challenge-exit { font-size: 16px; }
.topbar-class-name { font-size: 18px; }
.challenge-top-title > span:not(.topbar-class-name) { font-size: 14px; }
.timer-pill { font-size: 17px; }
.workspace-panel-heading h2 { font-size: 16px; }
.workspace-panel-heading p { font-size: 13px; }
.leaderboard-summary { font-size: 14px; }
.leaderboard-rank { font-size: 12px; }
.leaderboard-avatar { font-size: 12px; }
.leaderboard-name strong { font-size: 15px; }
.you-badge { font-size: 11px; }
.leaderboard-progress-copy { font-size: 15px; }
.leaderboard-time { font-size: 11px; }
.leaderboard-self-card strong { font-size: 14px; }
.leaderboard-self-card small { font-size: 12px; }
.exercise-kicker { font-size: 11px; }
.exercise-heading h1 { font-size: 25px; }
.points-chip { font-size: 14px; }
.exercise-prompt, .objective-note { font-size: 16.5px; }
.block-section-heading h2 { font-size: 16px; }
.block-section-heading p { font-size: 13px; }
.block-section-heading > span { font-size: 12px; }
.block-palette { align-items: flex-start; }
.logic-block {
  --block-fill: #4c97ff;
  --block-border: #3373cc;
  position: relative;
  display: flex;
  min-width: 165px;
  max-width: 230px;
  flex: 1 1 185px;
  flex-direction: column;
  align-items: stretch;
  gap: 0;
  overflow: visible;
  padding: 0;
  border: 2px solid var(--block-border);
  border-bottom-width: 3px;
  border-radius: 9px;
  color: #fff;
  background: var(--block-fill);
  text-align: left;
  text-shadow: 0 1px 1px rgba(0, 0, 0, .2);
  cursor: grab;
  transition: transform .16s ease, box-shadow .16s ease;
}
.logic-block::before, .logic-block::after {
  position: absolute;
  z-index: 2;
  left: 28px;
  width: 24px;
  height: 9px;
  content: "";
  border: 2px solid var(--block-border);
  background: var(--block-fill);
  pointer-events: none;
}
.logic-block::before { top: -8px; border-bottom: 0; border-radius: 7px 7px 0 0; }
.logic-block::after { bottom: -8px; border-top: 0; border-radius: 0 0 7px 7px; }
.logic-block.scratch-hat { --block-fill: #FFAB19; --block-border: #CF8B17; border-radius: 20px 20px 6px 6px; }
.logic-block.scratch-hat::before { display: none; }
.logic-block.scratch-hat .palette-block-heading { min-height: 47px; padding-left: 17px; border-radius: 18px 18px 4px 4px; }
.logic-block.scratch-control { --block-fill: #FF8C1A; --block-border: #DB6E00; border-left: 16px solid #FF8C1A; border-radius: 8px; }
.logic-block.scratch-control::before, .logic-block.scratch-control::after { left: 24px; }
.logic-block.scratch-motion { --block-fill: #4C97FF; --block-border: #3373CC; }
.logic-block.scratch-coral { --block-fill: #FF661A; --block-border: #CC4B00; }
.logic-block.scratch-amber { --block-fill: #FFBF00; --block-border: #CC9900; }
.logic-block.scratch-sensing { --block-fill: #0F9FBD; --block-border: #087C99; }
.logic-block.scratch-action { --block-fill: #21A884; --block-border: #148467; }
.logic-block:hover:not(:disabled) { z-index: 3; box-shadow: 0 8px 18px #0f172a24; transform: translateY(-2px); }
.logic-block:active { cursor: grabbing; }
.logic-block:disabled { cursor: not-allowed; }
.palette-block-heading { display: flex; min-height: 48px; align-items: center; gap: 8px; padding: 8px 10px; }
.palette-block-heading > svg { flex: 0 0 auto; opacity: .8; }
.palette-block-heading > strong { min-width: 0; font-size: 15.5px; font-weight: 750; line-height: 1.3; overflow-wrap: anywhere; }
.palette-control-slot { display: grid; min-height: 42px; place-items: center; margin: 0 7px 0 0; padding: 7px; border-left: 10px solid #FF8C1A; border-radius: 0 8px 0 0; color: #a45b11; background: #fff5e8; font-size: 12px; font-weight: 650; text-align: center; text-shadow: none; }
.palette-control-foot { height: 15px; margin-right: 7px; border-left: 10px solid #FF8C1A; border-bottom: 7px solid #FF8C1A; border-radius: 0 0 0 7px; }
.logic-block > small { padding: 4px 11px 9px; font-size: 12px; opacity: .9; }
.solution-dropzone {
  display: flex;
  min-height: 220px;
  flex-direction: column;
  flex-wrap: nowrap;
  align-content: flex-start;
  align-items: flex-start;
  gap: 0;
  padding: 17px;
  border: 2px dashed #cbd5e1;
  border-radius: 12px;
  background: #fbfdff;
  transition: border-color .16s ease, background .16s ease;
}
.solution-dropzone.dropzone-active { border-color: #818cf8; background: #f7f7ff; }
.solution-stack { display: flex; width: 100%; flex-direction: column; align-items: flex-start; gap: 0; }
.drop-placeholder { min-height: 180px; }
.drop-placeholder strong { font-size: 15px; }
.drop-placeholder small { font-size: 13px; }
.drop-end-marker { align-self: flex-start; margin-top: 10px; padding: 7px 10px; border: 1px dashed #cbd5e1; border-radius: 8px; color: #64748b; font-size: 12px; }
.exercise-feedback { font-size: 14px; }
.reset-blocks-button, .check-solution-button { font-size: 14px; }
.hint-link { font-size: 14px; }
.tutor-panel-head strong { font-size: 17px; }
.tutor-panel-head small { font-size: 12px; }
.chat-date small { font-size: 10px; }
.message-author { font-size: 13px; }
.message-bubble { font-size: 15.5px; }
.message-time { font-size: 11px; }
.typing-indicator small { font-size: 12px; }
.tutor-quick-questions button { padding: 8px 11px; font-size: 15.5px; }
.composer-tools { font-size: 12px; }
.composer-form { min-height: 48px; }
.composer-form input { height: 38px; font-size: 15.5px; }
.send-button { width: 38px; height: 38px; }

@media (max-width: 680px) {
  .challenge-exit { font-size: 14px; }
  .topbar-class-name { font-size: 15px; }
  .challenge-top-title > span:not(.topbar-class-name) { font-size: 11px; }
  .timer-pill { font-size: 14px; }
  .exercise-heading h1 { font-size: 23px; }
  .logic-block { min-width: 0; max-width: none; flex: 1 1 145px; }
  .exercise-prompt, .objective-note { font-size: 15px; }
  .message-bubble, .tutor-quick-questions button, .composer-form input { font-size: 15px; }
}
.completion-modal { width: min(100%, 560px); }
.completion-modal h2 { font-size: 2rem; font-weight: 800; line-height: 1.2; }
.completion-modal > p:not(.exercise-feedback) { font-size: 1.05rem; line-height: 1.5; }
.completion-modal > .completion-teacher-feedback { margin-top: 8px; color: #3f6b52; font-weight: 650; }
.completion-modal .final-grade strong { font-size: 2.25rem; font-weight: 800; }
.completion-modal .final-grade small { font-size: .95rem; font-weight: 750; }
.completion-modal .completion-stats strong { font-size: 1.15rem; }
.completion-modal .completion-stats span { font-size: .9rem; }
.completion-modal .completion-steps strong, .completion-modal .completion-steps small { font-size: .9rem; }
</style>