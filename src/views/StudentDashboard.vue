<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { ArrowRight, Bell, BookOpen, Check, ChevronDown, CircleHelp, Clock3, Code2, Sparkles, X } from 'lucide-vue-next'
import type { ClassRecord, Classroom, ClassStatus, User } from '../services/api'
import { ApiError, classApi, parseTaskDescription, taskApi, type Task, type TaskSubmission } from '../services/api'
import ProfileModal from '../components/ProfileModal.vue'

const props = defineProps<{ user: User }>()
const emit = defineEmits<{
  openClass: [classroom: Classroom]
  logout: []
  updateName: [name: string]
}>()

const selectedTab = ref<ClassStatus>('pending')
const classes = ref<Classroom[]>([])
const enrolledClasses = ref<ClassRecord[]>([])
const selectedSchoolClassId = ref('all')
const loading = ref(true)
const loadError = ref('')
const showProfile = ref(false)
const showNotifications = ref(false)
const showHelp = ref(false)
const showLearningTip = ref(true)
const showJoinClassModal = ref(false)
const joinClassName = ref('')
const joinClassPassword = ref('')
const classActionError = ref('')
const joiningClass = ref(false)
const leavingClass = ref(false)
const toastMessage = ref('')
const notificationItems = ref<{ id: string; title: string; detail: string; read: boolean }[]>([])
const visibleClasses = computed(() => classes.value.filter((classroom) => classroom.status === selectedTab.value && (selectedSchoolClassId.value === 'all' || classroom.classId === selectedSchoolClassId.value)))
const pendingClassCount = computed(() => classes.value.filter((classroom) => classroom.status === 'pending' && (selectedSchoolClassId.value === 'all' || classroom.classId === selectedSchoolClassId.value)).length)
const completedClassCount = computed(() => classes.value.filter((classroom) => classroom.status === 'completed' && (selectedSchoolClassId.value === 'all' || classroom.classId === selectedSchoolClassId.value)).length)
const unreadCount = computed(() => notificationItems.value.filter((item) => !item.read).length)
let submissionRefreshTimer: number | undefined
let isRefreshingSubmissions = false

onMounted(() => {
  void loadClasses()
  submissionRefreshTimer = window.setInterval(() => { void refreshCompletedSubmissions() }, 6000)
})

onUnmounted(() => {
  if (submissionRefreshTimer !== undefined) window.clearInterval(submissionRefreshTimer)
})

async function loadClasses() {
  loading.value = true
  loadError.value = ''
  try {
    const tasks = await taskApi.getTasks()
    try {
      enrolledClasses.value = await classApi.listClasses()
      if (selectedSchoolClassId.value !== 'all' && !enrolledClasses.value.some((schoolClass) => schoolClass.id === selectedSchoolClassId.value)) selectedSchoolClassId.value = 'all'
    } catch (error) {
      console.warn('Could not load student class memberships.', error)
      enrolledClasses.value = []
      selectedSchoolClassId.value = 'all'
    }
    const submissionsByTask = props.user.role === 'student' ? await Promise.all(tasks.map(async (task) => {
      try {
        return [task.id, await taskApi.getMySubmissions(task.id)] as const
      } catch (error) {
        console.warn(`Could not load submissions for task ${task.id}.`, error)
        return [task.id, [] as TaskSubmission[]] as const
      }
    })) : []
    const submissions = new Map(submissionsByTask)
    classes.value = tasks.map((task) => mapTaskToClassroom(task, submissions.get(task.id) ?? []))
    for (const task of tasks) {
      const taskSubmissions = submissions.get(task.id) ?? []
      const latestSubmission = getLatestSubmission(taskSubmissions)
      if (latestSubmission) updateGradeNotification(task.id, task.title, task.total_points, latestSubmission)
    }
  } catch (error) {
    console.error('Could not load student tasks.', error)
    loadError.value = 'No se pudieron cargar tus clases. Inténtalo de nuevo.'
  } finally {
    loading.value = false
  }
}

function mapTaskToClassroom(task: Task, submissions: TaskSubmission[]): Classroom {
  const latestSubmission = getLatestSubmission(submissions)
  const grade = latestSubmission ? getSubmissionGrade(latestSubmission, task.total_points) : null
  const description = parseTaskDescription(task.description)
  const objective = description.course || task.exercises[0]?.learning_objective || 'Programación'
  return {
    id: task.id,
    classId: task.class_id,
    title: task.title,
    subtitle: description.statement,
    course: objective,
    status: submissions.length ? 'completed' : 'pending',
    progress: submissions.length ? 100 : 0,
    duration: `${task.exercises.length} retos`,
    category: objective,
    ...(grade === null ? {} : { grade }),
    ...(latestSubmission?.grading_status ? { gradingStatus: latestSubmission.grading_status.toLowerCase() } : {}),
    ...((latestSubmission?.comment ?? latestSubmission?.feedback) ? { teacherComment: latestSubmission.comment ?? latestSubmission.feedback ?? undefined } : {}),
    ...(latestSubmission?.graded_at ? { gradedAt: latestSubmission.graded_at } : {}),
    totalPoints: task.total_points,
    dueAt: task.due_at,
    exercises: task.exercises,
    ...(description.exercise_metadata ? { exerciseMetadata: description.exercise_metadata } : {}),
  }
}

function getClassActionError(error: unknown, action: 'join' | 'leave' = 'join'): string {
  if (error instanceof ApiError) {
    if (action === 'join') return error.message
    if (error.status === 401) return 'Tu sesión ha caducado. Vuelve a iniciar sesión.'
    if (error.status === 404) return 'No se ha encontrado la clase o ya no estás inscrito.'
    if (error.status === 409) return 'No se ha podido salir de la clase en este momento.'
    if (error.status === 422) return 'No se ha podido procesar la solicitud. Inténtalo de nuevo.'
  }
  return 'No se pudo completar la operación. Inténtalo de nuevo.'
}

function parseClassAccessText(value: string): { name: string; password: string } | null {
  const text = value.replace(/\r\n?/g, '\n').trim()
  const name = /(?:^|[\n|;])\s*(?:Nombre\s+de\s+la\s+clase|Clase)\s*:\s*([^\n|;]+)/i.exec(text)?.[1]?.trim()
  const password = /(?:^|[\n|;])\s*(?:Contraseña(?:\s+de\s+la\s+clase)?|Password|Clave)\s*:\s*([^\n|;]+)/i.exec(text)?.[1]?.trim()
  return name && password ? { name, password } : null
}

function handleJoinClassPaste(event: ClipboardEvent) {
  const access = parseClassAccessText(event.clipboardData?.getData('text') ?? '')
  if (!access) return
  event.preventDefault()
  joinClassName.value = access.name
  joinClassPassword.value = access.password
  classActionError.value = ''
}

async function joinEnrolledClass() {
  classActionError.value = ''
  const name = joinClassName.value.trim()
  if (!name || !joinClassPassword.value) {
    classActionError.value = 'Escribe el nombre de la clase y su contraseña.'
    return
  }
  if (joiningClass.value) return
  joiningClass.value = true
  try {
    const joined = await classApi.joinClass({ name, password: joinClassPassword.value })
    await loadClasses()
    selectedSchoolClassId.value = enrolledClasses.value.some((schoolClass) => schoolClass.id === joined.id) ? joined.id : 'all'
    joinClassName.value = ''
    joinClassPassword.value = ''
    showJoinClassModal.value = false
    showToast(`Te has unido a «${joined.name}».`)
  } catch (error) {
    classActionError.value = getClassActionError(error)
  } finally {
    joiningClass.value = false
  }
}

async function leaveEnrolledClass(schoolClass: ClassRecord) {
  if (leavingClass.value || !window.confirm(`¿Seguro que quieres salir de la clase «${schoolClass.name}»?`)) return
  leavingClass.value = true
  classActionError.value = ''
  try {
    await classApi.leaveClass(schoolClass.id)
    if (selectedSchoolClassId.value === schoolClass.id) selectedSchoolClassId.value = 'all'
    await loadClasses()
    showToast(`Has salido de «${schoolClass.name}».`)
  } catch (error) {
    classActionError.value = getClassActionError(error, 'leave')
    showToast(classActionError.value)
  } finally {
    leavingClass.value = false
  }
}

function getLatestSubmission(submissions: TaskSubmission[]): TaskSubmission | undefined {
  return [...submissions].sort((first, second) => Date.parse(second.submitted_at) - Date.parse(first.submitted_at))[0]
}

function getSubmissionGrade(submission: TaskSubmission, totalPoints: number): number | null {
  if (submission.grade !== null && submission.grade !== undefined && Number.isFinite(submission.grade)) return submission.grade
  if (submission.status !== 'graded' && submission.grading_status.toLowerCase() !== 'graded') return null
  const score = submission.score_points
  return score !== null && totalPoints > 0 ? Number((score / totalPoints * 10).toFixed(1)) : null
}

function formatGrade(grade: number): string {
  return Number.isInteger(grade) ? String(grade) : grade.toFixed(1)
}

function updateGradeNotification(taskId: string, taskTitle: string, totalPoints: number, submission: TaskSubmission) {
  const grade = getSubmissionGrade(submission, totalPoints)
  const comment = submission.comment ?? submission.feedback ?? null
  if (grade === null && !comment) return

  const id = `${taskId}:${submission.id}`
  const existing = notificationItems.value.find((item) => item.id === id)
  const details = [grade === null ? null : `${formatGrade(grade)} / 10`, comment ? `«${comment}»` : null]
    .filter((detail): detail is string => detail !== null)
  notificationItems.value = [
    {
      id,
      title: grade === null ? `Comentario recibido en ${taskTitle}` : `Calificación recibida en ${taskTitle}`,
      detail: details.join(' — '),
      read: existing?.read ?? false,
    },
    ...notificationItems.value.filter((item) => item.id !== id),
  ].slice(0, 20)
}

async function refreshCompletedSubmissions() {
  if (props.user.role !== 'student') return
  const completedClasses = classes.value.filter((classroom) => classroom.status === 'completed')
  if (!completedClasses.length || isRefreshingSubmissions) return

  isRefreshingSubmissions = true
  try {
    const refreshed = await Promise.all(completedClasses.map(async (classroom) => {
      try {
        return [classroom, await taskApi.getMySubmissions(classroom.id)] as const
      } catch (error) {
        console.warn(`Could not refresh submissions for task ${classroom.id}.`, error)
        return [classroom, null] as const
      }
    }))

    for (const [classroom, submissions] of refreshed) {
      if (!submissions?.length) continue
      const latestSubmission = getLatestSubmission(submissions)
      if (!latestSubmission) continue
      const grade = getSubmissionGrade(latestSubmission, classroom.totalPoints ?? 0)
      const comment = latestSubmission.comment ?? latestSubmission.feedback ?? undefined
      classes.value = classes.value.map((current) => current.id !== classroom.id ? current : {
        ...current,
        ...(grade === null ? { grade: undefined } : { grade }),
        gradingStatus: latestSubmission.grading_status.toLowerCase(),
        teacherComment: comment ?? undefined,
        gradedAt: latestSubmission.graded_at ?? undefined,
      })
      updateGradeNotification(classroom.id, classroom.title, classroom.totalPoints ?? 0, latestSubmission)
    }
  } finally {
    isRefreshingSubmissions = false
  }
}

function showToast(message: string) {
  toastMessage.value = message
  window.setTimeout(() => { toastMessage.value = '' }, 2800)
}

function markNotificationsRead() {
  notificationItems.value = notificationItems.value.map((item) => ({ ...item, read: true }))
}

function goHome() {
  selectedTab.value = 'pending'
  window.scrollTo({ top: 0, behavior: 'smooth' })
}
</script>

<template>
  <main class="student-shell">
    <header class="topbar student-topbar">
      <a class="brand" href="#" aria-label="Impuls, inicio" @click.prevent="goHome"><span class="brand-mark"><Sparkles :size="17" /></span><span>impuls<span class="brand-period">.</span></span></a>
      <div class="topbar-right"><span class="student-class-label"><span class="class-label-dot"></span>{{ user.group }}</span><button class="icon-button student-help-button" type="button" aria-label="Centro de ayuda" title="Centro de ayuda" @click="showHelp = true"><CircleHelp :size="18" /></button><div class="popover-anchor"><button class="icon-button notification-button" type="button" aria-label="Notificaciones" :aria-expanded="showNotifications" @click="showNotifications = !showNotifications"><Bell :size="18" /><i v-if="unreadCount" class="notification-badge">{{ unreadCount }}</i></button><div v-if="showNotifications" class="ui-popover notification-popover"><div class="popover-heading"><strong>Notificaciones</strong><button type="button" @click="markNotificationsRead">Marcar todas como leídas</button></div><p v-if="!notificationItems.length" class="notification-empty">No tienes notificaciones nuevas.</p><button v-for="item in notificationItems" :key="item.id" :class="['notification-item', { read: item.read }]" type="button"><span></span><span><strong>{{ item.title }}</strong><small>{{ item.detail }}</small></span></button></div></div><button class="topbar-avatar-button avatar avatar-lilac" type="button" aria-label="Mi perfil" @click="showProfile = true">{{ user.initials }}</button></div>
    </header>

    <section class="student-content">
      <div class="student-greeting">
        <div><span class="welcome-kicker">TU RINCÓN CREATIVO</span><h1>Hola, {{ user.name.split(' ')[0] }}<span class="heading-period">.</span> <span class="wave">✳</span></h1><p>Hoy es un buen día para tener una idea y descubrir adónde te lleva.</p></div>
        <div class="streak-card"><span class="streak-icon">✦</span><span><strong>{{ classes.filter((item) => item.status === 'completed').length }} retos</strong><small>entregados</small></span></div>
      </div>

      <div class="student-section-heading"><div><span class="welcome-kicker">TU CAMINO</span><h2>Tus clases</h2></div><div class="student-heading-actions"><div class="class-count"><BookOpen :size="16" /> {{ enrolledClasses.length }} clases</div><button class="button button-primary" type="button" @click="showJoinClassModal = true; classActionError = ''"><BookOpen :size="15" /> Unirse a una clase</button></div></div>
      <section class="student-enrollment-card" aria-label="Clases inscritas"><div class="student-enrollment-heading"><div><strong>Mis clases inscritas</strong><small>Filtra los retos por clase o únete a un grupo nuevo.</small></div></div><div class="enrolled-class-filters"><button :class="['enrolled-class-chip', { active: selectedSchoolClassId === 'all' }]" type="button" @click="selectedSchoolClassId = 'all'">Todas las clases</button><div v-for="schoolClass in enrolledClasses" :key="schoolClass.id" class="enrolled-class-item"><button :class="['enrolled-class-chip', { active: selectedSchoolClassId === schoolClass.id }]" type="button" @click="selectedSchoolClassId = schoolClass.id">{{ schoolClass.name }}</button><button class="leave-enrolled-class" type="button" :aria-label="`Salir de la clase ${schoolClass.name}`" :disabled="leavingClass" @click="leaveEnrolledClass(schoolClass)">{{ leavingClass ? 'Saliendo...' : 'Salir de la clase' }}</button></div><span v-if="!enrolledClasses.length" class="enrolled-class-empty">Todavía no estás inscrito en ninguna clase.</span></div><p v-if="classActionError && !showJoinClassModal" class="class-form-error" role="alert">{{ classActionError }}</p></section>
      <div class="tabs student-tabs" role="tablist" aria-label="Clases">
        <button :class="['tab-button', { active: selectedTab === 'pending' }]" type="button" role="tab" :aria-selected="selectedTab === 'pending'" @click="selectedTab = 'pending'">Clases pendientes <span>{{ pendingClassCount }}</span></button>
        <button :class="['tab-button', { active: selectedTab === 'completed' }]" type="button" role="tab" :aria-selected="selectedTab === 'completed'" @click="selectedTab = 'completed'">Clases completadas <span>{{ completedClassCount }}</span></button>
      </div>

      <p v-if="loadError" class="empty-state" role="alert">{{ loadError }}</p>
      <p v-else-if="loading" class="empty-state" role="status">Cargando tus clases...</p>
      <div v-else-if="visibleClasses.length" class="student-class-grid">
        <article v-for="(classroom, index) in visibleClasses" :key="classroom.id" :class="['student-class-card', `class-art-${index + 1}`, { 'is-completed': classroom.status === 'completed' }]">
          <div class="class-card-visual"><div class="visual-shape shape-back"></div><div class="visual-shape shape-front"></div><div class="visual-icon"><Code2 v-if="index === 0" :size="29" /><span v-else-if="classroom.status === 'completed'">✦</span><span v-else>↗</span></div><span class="visual-chip">{{ classroom.category }}</span><span v-if="classroom.status === 'completed'" class="completed-stamp"><Check :size="15" /></span><span v-else class="visual-stars">✦ &nbsp;·&nbsp; ✦</span></div>
          <div class="class-card-content"><div class="class-card-meta"><span>{{ classroom.course }}</span><span><Clock3 :size="13" /> {{ classroom.duration }}</span></div><h3>{{ classroom.title }}</h3><p>{{ classroom.subtitle }}</p><footer v-if="classroom.status === 'completed'" class="class-card-footer"><div class="completed-progress"><span><span></span></span><small v-if="classroom.grade !== undefined && classroom.grade !== null || classroom.gradingStatus === 'graded'" :class="['grade-badge', { 'is-failing': classroom.grade !== undefined && classroom.grade !== null && Number(classroom.grade) < 5 }]">Nota: {{ classroom.grade === undefined || classroom.grade === null ? '—' : formatGrade(classroom.grade) }} / 10</small><small v-else>Pendiente de evaluación</small></div><p v-if="classroom.teacherComment" class="class-grade-comment">«{{ classroom.teacherComment }}»</p></footer><button v-else class="class-card-cta" type="button" @click="emit('openClass', classroom)">Ver el reto <ArrowRight :size="16" /></button></div>
        </article>
      </div>
      <div v-else-if="!loadError && !loading" class="empty-state"><span class="empty-icon">✦</span><h3>{{ selectedTab === 'pending' ? 'No tienes retos pendientes' : 'Aún no has entregado ningún reto' }}</h3><p>{{ selectedTab === 'pending' ? 'Cuando tu profesor publique una actividad, aparecerá aquí.' : 'Tus entregas y notas aparecerán aquí.' }}</p></div>

      <div class="student-bottom-note"><div class="note-star">✳</div><div><strong>El mejor código empieza con una pregunta.</strong><p v-if="showLearningTip">No tengas miedo de equivocarte: cada intento te acerca un poco más a la respuesta.</p></div><button class="icon-button note-chevron" type="button" :aria-label="showLearningTip ? 'Ocultar consejo' : 'Mostrar consejo'" @click="showLearningTip = !showLearningTip"><ChevronDown :size="17" /></button></div>
    </section>

    <footer class="student-footer"><span>© 2025 Impuls · Aprender haciendo</span><button class="popover-link" type="button" @click="showHelp = true">Centro de ayuda</button><span>Hecho con curiosidad <span class="footer-heart">♥</span></span></footer>

    <div v-if="showJoinClassModal" class="modal-backdrop" role="presentation" @click.self="showJoinClassModal = false"><section class="utility-modal school-class-modal" role="dialog" aria-modal="true" aria-labelledby="join-school-class-title"><button class="modal-close icon-button" type="button" aria-label="Cerrar" @click="showJoinClassModal = false"><X :size="18" /></button><span class="welcome-kicker">APRENDE EN EQUIPO</span><h2 id="join-school-class-title">Unirse a una clase</h2><p>Pide a tu profesor el nombre exacto de la clase y su contraseña.</p><form class="school-class-form" @submit.prevent="joinEnrolledClass"><label for="join-school-class-name">Nombre de la clase</label><input id="join-school-class-name" v-model="joinClassName" autocomplete="off" required placeholder="Escribe el nombre de la clase" @paste="handleJoinClassPaste" /><label for="join-school-class-password">Contraseña de la clase</label><input id="join-school-class-password" v-model="joinClassPassword" type="password" autocomplete="current-password" required placeholder="Contraseña de acceso" @paste="handleJoinClassPaste" /><p class="form-hint">También puedes pegar aquí las instrucciones que te ha enviado tu profesor.</p><p v-if="classActionError" class="class-form-error" role="alert">{{ classActionError }}</p><div class="utility-actions"><button class="button button-secondary" type="button" @click="showJoinClassModal = false">Cancelar</button><button class="button button-primary" type="submit" :disabled="joiningClass">{{ joiningClass ? 'Uniéndote...' : 'Unirme' }}</button></div></form></section></div>
    <ProfileModal v-if="showProfile" :user="user" @close="showProfile = false" @logout="emit('logout')" @update-name="emit('updateName', $event)" />
    <div v-if="showHelp" class="modal-backdrop" role="presentation" @click.self="showHelp = false"><section class="utility-modal" role="dialog" aria-modal="true" aria-labelledby="student-help-title"><button class="modal-close icon-button" type="button" aria-label="Cerrar" @click="showHelp = false"><X :size="18" /></button><span class="welcome-kicker">ESTAMOS CONTIGO</span><h2 id="student-help-title">Centro de Ayuda</h2><p>Elige una clase pendiente y explora el reto a tu ritmo.</p><ul class="utility-list"><li>Usa las pistas de Aina para pensar paso a paso, sin recibir la solución directamente.</li><li>Si te atascas, cuéntale qué has probado para recibir una orientación útil.</li><li>Tus entregas y notas se consultan desde el servidor.</li></ul><div class="utility-actions"><button class="button button-primary" type="button" @click="showHelp = false">¡Entendido!</button></div></section></div>
    <div v-if="toastMessage" class="toast-message" role="status">{{ toastMessage }}</div>
  </main>
</template>

<style scoped>
.grade-badge.is-failing {
  color: #991b1b;
  background: #fef2f2;
  border-color: #fecaca;
}
</style>