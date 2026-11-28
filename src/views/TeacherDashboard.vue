<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { Activity, ArrowDown, ArrowLeft, ArrowRight, Bell, BookOpen, Check, ChevronDown, CircleHelp, Clock3, Code2, GraduationCap, LogOut, MessageCircle, Plus, Search, Send, Settings2, Sparkles, Users, X } from 'lucide-vue-next'
import type { ChatMessage, ClassMonitor, MonitorStudent, StudentStatus, User } from '../services/api'
import { mockApi } from '../services/api'

defineProps<{ user: User }>()
const emit = defineEmits<{ logout: [] }>()

const groups = ['1.º ESO A', '1.º ESO B']
const selectedGroup = ref(groups[0]!)
const activeClassId = ref('loops-class')
const monitor = ref<ClassMonitor | null>(null)
const selectedStudentId = ref('student-1')
const interventionEnabled = ref(false)
const teacherDraft = ref('')
const sendingTeacherMessage = ref(false)
const showClassModal = ref(false)
const newClassTitle = ref('')
const newClassCourse = ref('')
const classCreated = ref(false)
const searchQuery = ref('')
const teacherMessages = ref<ChatMessage[]>([])
const newClasses = ref<{ id: string; title: string; course: string; code: string }[]>([])

const classroomOptions = [
  { id: 'loops-class', title: 'El misterio del bucle', subtitle: 'Bucles y repeticiones', code: '4829', icon: '↻' },
  { id: 'conditionals-class', title: 'Decisiones en el laboratorio', subtitle: 'Condicionales', code: '4829', icon: '◇' },
]
const activeClass = computed(() => classroomOptions.find((item) => item.id === activeClassId.value)
  ?? newClasses.value.find((item) => item.id === activeClassId.value)
  ?? classroomOptions[0]!)

const visibleStudents = computed<MonitorStudent[]>(() => {
  if (!monitor.value) return []
  const students = selectedGroup.value === '1.º ESO A'
    ? monitor.value.students
    : monitor.value.students.map((student, index) => {
      const names = [
        { name: 'Emma Vidal', initials: 'EV' },
        { name: 'Álvaro Costa', initials: 'AC' },
        { name: 'Berta Martín', initials: 'BM' },
        { name: 'Javier Soler', initials: 'JS' },
      ]
      const replacement = names[index]!
      return { ...student, ...replacement, id: `group-b-${index}`, group: '1.º ESO B' }
    })
  return students.filter((student) => `${student.name} ${student.lastMessage}`.toLowerCase().includes(searchQuery.value.toLowerCase()))
})
const selectedStudent = computed(() => visibleStudents.value.find((student) => student.id === selectedStudentId.value) ?? visibleStudents.value[0] ?? null)
const messages = computed(() => [...(selectedStudent.value?.messages ?? []), ...teacherMessages.value.filter((message) => message.id.startsWith(`${selectedStudentId.value}-`))])
const statusNames: Record<StudentStatus, string> = { active: 'En curso', thinking: 'Pensando', stuck: 'Atascado' }
const dateLabel = new Date().toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' })

onMounted(async () => {
  monitor.value = await mockApi.getClassMonitor(activeClassId.value)
})

function selectGroup(group: string) {
  selectedGroup.value = group
  selectedStudentId.value = group === '1.º ESO A' ? 'student-1' : 'group-b-0'
}

async function sendTeacherMessage() {
  const content = teacherDraft.value.trim()
  if (!content || !selectedStudent.value || sendingTeacherMessage.value) return
  sendingTeacherMessage.value = true
  const message = await mockApi.sendChatMessage({ classId: activeClassId.value, message: content, role: 'teacher' })
  teacherMessages.value.push({ ...message, id: `${selectedStudentId.value}-${message.id}` })
  teacherDraft.value = ''
  sendingTeacherMessage.value = false
}

function createClass() {
  if (!newClassTitle.value.trim()) return
  const id = `new-${Date.now()}`
  newClasses.value.push({ id, title: newClassTitle.value.trim(), course: newClassCourse.value.trim() || 'Nuevo reto', code: String(Math.floor(1000 + Math.random() * 9000)) })
  activeClassId.value = id
  newClassTitle.value = ''
  newClassCourse.value = ''
  classCreated.value = true
  window.setTimeout(() => {
    classCreated.value = false
    showClassModal.value = false
  }, 900)
}

function statusClass(status: StudentStatus) {
  return `status-${status}`
}
</script>

<template>
  <main class="teacher-app">
    <aside class="teacher-sidebar">
      <div class="sidebar-brand-row"><a class="brand" href="#" aria-label="Impuls"><span class="brand-mark"><Sparkles :size="16" /></span><span>impuls<span class="brand-period">.</span></span></a><button class="sidebar-collapse" type="button" aria-label="Contraer menú"><ArrowLeft :size="15" /></button></div>
      <div class="workspace-switch"><div class="school-mark"><GraduationCap :size="18" /></div><div><strong>Instituto Montserrat</strong><small>Espacio del profesorado</small></div><ChevronDown :size="15" /></div>
      <div class="sidebar-section-label">MIS CLASES <button type="button" aria-label="Opciones de las clases"><Settings2 :size="14" /></button></div>
      <div class="group-select-wrap"><label for="group-select">GRUPO</label><div class="group-select"><Users :size="15" /><select id="group-select" :value="selectedGroup" @change="selectGroup(($event.target as HTMLSelectElement).value)"><option v-for="group in groups" :key="group" :value="group">{{ group }}</option></select><ChevronDown :size="14" /></div></div>
      <div class="sidebar-class-list">
        <button v-for="item in classroomOptions" :key="item.id" :class="['sidebar-class', { selected: item.id === activeClassId }]" type="button" @click="activeClassId = item.id"><span class="sidebar-class-icon">{{ item.icon }}</span><span class="sidebar-class-copy"><strong>{{ item.title }}</strong><small>{{ item.subtitle }}</small></span><span v-if="item.id === activeClassId" class="sidebar-active-mark"></span></button>
        <button v-for="item in newClasses" :key="item.id" :class="['sidebar-class', { selected: item.id === activeClassId }]" type="button" @click="activeClassId = item.id"><span class="sidebar-class-icon">✦</span><span class="sidebar-class-copy"><strong>{{ item.title }}</strong><small>{{ item.course }}</small></span><span v-if="item.id === activeClassId" class="sidebar-active-mark"></span></button>
      </div>
      <button class="new-class-button" type="button" @click="showClassModal = true"><Plus :size="16" /> Nueva Clase / Reto</button>
      <div class="access-code-card"><div class="access-card-top"><span class="access-card-icon"><Code2 :size="16" /></span><span>CÓDIGO DE ACCESO</span><button type="button" aria-label="Más opciones"><ArrowDown :size="14" /></button></div><strong>{{ activeClass.code }}</strong><small>Compártelo con la clase</small><div class="access-card-footer"><span class="live-mini-dot"></span> Clase lista <span>·</span> <span>Hoy</span></div></div>
      <div class="sidebar-bottom"><button type="button"><CircleHelp :size="16" /> Centro de ayuda <ArrowRight :size="13" /></button><div class="teacher-profile"><div class="avatar avatar-coral">{{ user.initials }}</div><span><strong>{{ user.name }}</strong><small>Profesora</small></span><button type="button" aria-label="Cerrar sesión" title="Cerrar sesión" @click="emit('logout')"><LogOut :size="16" /></button></div></div>
    </aside>

    <section class="teacher-main">
      <header class="teacher-topbar"><div class="breadcrumb"><span>Mis clases</span><ArrowRight :size="13" /><strong>{{ activeClass.title }}</strong></div><div class="teacher-top-actions"><span class="topbar-date">{{ dateLabel }}</span><button class="notification-button" type="button" aria-label="Notificaciones"><Bell :size="17" /><i></i></button><div class="avatar avatar-coral">{{ user.initials }}</div></div></header>
      <div class="teacher-content">
        <div class="teacher-title-row"><div><div class="live-eyebrow"><span class="live-dot"></span> SESIÓN EN DIRECTO</div><h1>La clase está en marcha<span class="heading-period">.</span></h1><p>Una mirada a lo que ocurre mientras aprenden.</p></div><button class="button class-action-button" type="button"><span>◉</span> Compartir código <ArrowRight :size="15" /></button></div>

        <section class="live-alert-banner"><div class="live-stats"><div class="live-stat"><span class="stat-icon stat-violet"><Users :size="17" /></span><span><strong>{{ monitor?.activeStudents ?? 18 }}</strong><small>alumnos activos</small></span><span class="stat-up">+2</span></div><div class="live-stat"><span class="stat-icon stat-mint"><Clock3 :size="17" /></span><span><strong>{{ monitor?.averageTime ?? '08:42' }}</strong><small>tiempo medio</small></span></div><div class="live-stat"><span class="stat-icon stat-blue"><Activity :size="17" /></span><span><strong>76%</strong><small>participación</small></span></div></div><div class="stuck-alert"><span class="alert-icon"><MessageCircle :size="17" /></span><div><span class="alert-eyebrow">PATRÓN DETECTADO · RETO 2</span><strong>{{ monitor?.stuckPattern ?? '3 alumnos atascados en el Reto 2: confunden la condición de salida del bucle' }}</strong><small>Una intervención a tiempo puede cambiarlo todo.</small></div><button type="button" @click="selectedStudentId = 'student-1'; selectedGroup = '1.º ESO A'">Ver <ArrowRight :size="14" /></button></div></section>

        <section class="monitor-card">
          <div class="monitor-card-header"><div><h2>Una ventana al aula</h2><p>Sigue el proceso de cada alumno mientras explora.</p></div><div class="monitor-tools"><div class="search-box"><Search :size="15" /><input v-model="searchQuery" placeholder="Buscar alumno..." aria-label="Buscar alumno" /></div><button class="filter-button" type="button"><span class="filter-dot"></span> Todos los estados <ChevronDown :size="14" /></button></div></div>
          <div class="monitor-split">
            <section class="student-list-panel"><div class="student-list-heading"><span>{{ selectedGroup }} <span>· {{ visibleStudents.length }} alumnos</span></span><button type="button" aria-label="Ordenar alumnos"><ArrowDown :size="14" /></button></div><div class="student-list">
              <button v-for="student in visibleStudents" :key="student.id" :class="['monitor-student-row', { selected: selectedStudent?.id === student.id }]" type="button" @click="selectedStudentId = student.id"><span :class="['status-indicator', statusClass(student.status)]"><i></i></span><span :class="['avatar', student.status === 'stuck' ? 'avatar-amber' : 'avatar-lilac']">{{ student.initials }}</span><span class="monitor-student-copy"><strong>{{ student.name }}</strong><small><span :class="['student-status-text', statusClass(student.status)]">{{ statusNames[student.status] }}</span><span>· Reto {{ student.challenge }}</span></small><span class="student-last-message">{{ student.lastMessage }}</span></span><span class="student-elapsed"><Clock3 :size="12" /> {{ student.elapsed }}</span></button>
              <div v-if="visibleStudents.length === 0" class="no-students">No se ha encontrado ningún alumno.</div>
            </div><div class="student-list-footer"><span class="status-legend"><i class="status-active"></i> En curso</span><span class="status-legend"><i class="status-thinking"></i> Pensando</span><span class="status-legend"><i class="status-stuck"></i> Atascado</span></div></section>

            <section class="student-conversation"><template v-if="selectedStudent"><div class="conversation-header"><div class="conversation-person"><span :class="['avatar', selectedStudent.status === 'stuck' ? 'avatar-amber' : 'avatar-lilac']">{{ selectedStudent.initials }}</span><span><strong>{{ selectedStudent.name }}</strong><small><i :class="['status-indicator', statusClass(selectedStudent.status)]"><i></i></i> {{ statusNames[selectedStudent.status] }} <span>· Reto {{ selectedStudent.challenge }}</span></small></span></div><div class="conversation-actions"><span class="conversation-timer"><Clock3 :size="13" /> {{ selectedStudent.elapsed }}</span><button type="button" aria-label="Más opciones"><span>···</span></button></div></div>
              <div class="conversation-context"><span class="context-spark">✦</span><span><strong>El misterio del bucle</strong><small>Revisión privada del chat · solo tú y {{ selectedStudent.name.split(' ')[0] }}</small></span><button type="button" aria-label="Más información"><CircleHelp :size="15" /></button></div>
              <div class="conversation-messages"><div class="conversation-day"><span></span><small>HOY · {{ selectedStudent.group }}</small><span></span></div><div v-for="message in messages" :key="message.id" :class="['conversation-message', `conversation-${message.role}`]"><span v-if="message.role === 'tutor'" class="conversation-bot-avatar"><Sparkles :size="12" /></span><span v-else-if="message.role === 'teacher'" class="conversation-teacher-avatar">{{ user.initials }}</span><div class="conversation-message-body"><span v-if="message.role !== 'student'" class="conversation-author">{{ message.role === 'teacher' ? 'Tú · Profesora' : message.author }}</span><div class="conversation-bubble">{{ message.content }}</div><small>{{ message.time }}</small></div></div></div>
              <div v-if="interventionEnabled" class="intervention-composer"><div class="intervention-composer-heading"><span class="intervention-note"><span class="live-mini-dot"></span> Escribes como profesora</span><button type="button" @click="interventionEnabled = false">Dejar que la tutora continúe</button></div><form @submit.prevent="sendTeacherMessage"><input v-model="teacherDraft" aria-label="Escribe un mensaje para el alumno" placeholder="Escribe un mensaje para el alumno..." :disabled="sendingTeacherMessage" /><button type="submit" aria-label="Enviar como profesor" :disabled="!teacherDraft.trim() || sendingTeacherMessage"><Send :size="16" /><span>Enviar como profesor</span></button></form></div>
              <div v-else class="intervention-prompt"><span><Sparkles :size="15" /> La tutora acompaña a {{ selectedStudent.name.split(' ')[0] }}.</span><button type="button" @click="interventionEnabled = true">Intervenir en el chat <ArrowRight :size="14" /></button></div>
            </template><div v-else class="no-student-selected"><span>✦</span><strong>Elige un alumno para ver la conversación</strong></div></section>
          </div>
          <div class="monitor-card-footer"><span><span class="footer-live-dot"></span> Datos actualizados hace un momento</span><button type="button"><ArrowDown :size="13" /> Exportar resumen</button></div>
        </section>
        <footer class="teacher-footer"><span>Hecho con cariño para quienes acompañan <span>✦</span></span><span>Privacidad en el aula <span>·</span> Ayuda</span></footer>
      </div>
    </section>

    <div v-if="showClassModal" class="modal-backdrop" role="presentation" @click.self="showClassModal = false">
      <section class="new-class-modal" role="dialog" aria-modal="true" aria-labelledby="new-class-title"><button class="modal-close icon-button" type="button" aria-label="Cerrar" @click="showClassModal = false"><X :size="18" /></button><div class="new-class-art"><BookOpen :size="23" /></div><span class="welcome-kicker">UN NUEVO ESPACIO PARA APRENDER</span><h2 id="new-class-title">Crea una clase<span class="heading-period">.</span></h2><p>Ponle un nombre y prepara un reto para tu grupo.</p><form class="new-class-form" @submit.prevent="createClass"><label for="class-title">NOMBRE DE LA CLASE</label><input id="class-title" v-model="newClassTitle" placeholder="p. ej., La aventura de los bucles" required /><label for="class-course">TEMA O ÁREA</label><input id="class-course" v-model="newClassCourse" placeholder="p. ej., Pensamiento lógico" /><button class="button button-primary" type="submit"><Check v-if="classCreated" :size="16" /><Plus v-else :size="16" /> {{ classCreated ? '¡Clase creada!' : 'Crear clase' }}</button></form><div class="new-class-code-hint"><span>✦</span> Te daremos un código de acceso para compartir.</div></section>
    </div>
  </main>
</template>