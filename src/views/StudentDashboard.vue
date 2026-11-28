<script setup lang="ts">
import { computed, ref } from 'vue'
import { ArrowRight, BookOpen, Check, ChevronDown, Clock3, Code2, LogOut, LockKeyhole, Sparkles, X } from 'lucide-vue-next'
import type { Classroom, ClassStatus, User } from '../services/api'
import { mockApi } from '../services/api'

const props = defineProps<{ user: User; classes: Classroom[] }>()
const emit = defineEmits<{
  openClass: [classroom: Classroom]
  logout: []
}>()

const selectedTab = ref<ClassStatus>('pending')
const selectedClass = ref<Classroom | null>(null)
const accessCode = ref('')
const codeError = ref('')
const checkingCode = ref(false)
const visibleClasses = computed(() => props.classes.filter((classroom) => classroom.status === selectedTab.value))

function openCodeModal(classroom: Classroom) {
  selectedClass.value = classroom
  accessCode.value = ''
  codeError.value = ''
}

async function validateCode() {
  const classroom = selectedClass.value
  if (!classroom) return
  checkingCode.value = true
  codeError.value = ''
  const valid = await mockApi.validateAccessCode(classroom.id, accessCode.value)
  checkingCode.value = false
  if (valid) emit('openClass', classroom)
  else codeError.value = 'Este código no es correcto. ¡Inténtalo de nuevo!'
}
</script>

<template>
  <main class="student-shell">
    <header class="topbar student-topbar">
      <a class="brand" href="#" aria-label="Impuls, inicio"><span class="brand-mark"><Sparkles :size="17" /></span><span>impuls<span class="brand-period">.</span></span></a>
      <div class="topbar-right"><span class="student-class-label"><span class="class-label-dot"></span>{{ user.group }}</span><button class="icon-button" type="button" aria-label="Cerrar sesión" title="Cerrar sesión" @click="emit('logout')"><LogOut :size="18" /></button><div class="avatar avatar-lilac">{{ user.initials }}</div></div>
    </header>

    <section class="student-content">
      <div class="student-greeting">
        <div><span class="welcome-kicker">TU RINCÓN CREATIVO</span><h1>Hola, {{ user.name.split(' ')[0] }}<span class="heading-period">.</span> <span class="wave">✳</span></h1><p>Hoy es un buen día para tener una idea y descubrir adónde te lleva.</p></div>
        <div class="streak-card"><span class="streak-icon">✦</span><span><strong>3 días</strong><small>de curiosidad sin parar</small></span></div>
      </div>

      <div class="student-section-heading"><div><span class="welcome-kicker">TU CAMINO</span><h2>Tus clases</h2></div><div class="class-count"><BookOpen :size="16" /> {{ classes.length }} clases</div></div>
      <div class="tabs student-tabs" role="tablist" aria-label="Clases">
        <button :class="['tab-button', { active: selectedTab === 'pending' }]" type="button" role="tab" :aria-selected="selectedTab === 'pending'" @click="selectedTab = 'pending'">Clases pendientes <span>{{ classes.filter((item) => item.status === 'pending').length }}</span></button>
        <button :class="['tab-button', { active: selectedTab === 'completed' }]" type="button" role="tab" :aria-selected="selectedTab === 'completed'" @click="selectedTab = 'completed'">Clases completadas <span>{{ classes.filter((item) => item.status === 'completed').length }}</span></button>
      </div>

      <div v-if="visibleClasses.length" class="student-class-grid">
        <article v-for="(classroom, index) in visibleClasses" :key="classroom.id" :class="['student-class-card', `class-art-${index + 1}`, { 'is-completed': classroom.status === 'completed' }]">
          <div class="class-card-visual"><div class="visual-shape shape-back"></div><div class="visual-shape shape-front"></div><div class="visual-icon"><Code2 v-if="index === 0" :size="29" /><span v-else-if="classroom.status === 'completed'">✦</span><span v-else>↗</span></div><span class="visual-chip">{{ classroom.category }}</span><span v-if="classroom.status === 'completed'" class="completed-stamp"><Check :size="15" /></span><span v-else class="visual-stars">✦ &nbsp;·&nbsp; ✦</span></div>
          <div class="class-card-content"><div class="class-card-meta"><span>{{ classroom.course }}</span><span><Clock3 :size="13" /> {{ classroom.duration }}</span></div><h3>{{ classroom.title }}</h3><p>{{ classroom.subtitle }}</p><div v-if="classroom.status === 'completed'" class="completed-progress"><span><span></span></span><small>Completado</small></div><button v-else class="class-card-cta" type="button" @click="openCodeModal(classroom)">Ver el reto <ArrowRight :size="16" /></button></div>
        </article>
      </div>
      <div v-else class="empty-state"><span class="empty-icon">✦</span><h3>¡Pronto habrá nuevos retos!</h3><p>Has completado todas las clases de esta sección. ¡Bien hecho!</p></div>

      <div class="student-bottom-note"><div class="note-star">✳</div><div><strong>El mejor código empieza con una pregunta.</strong><p>No tengas miedo de equivocarte: cada intento te acerca un poco más a la respuesta.</p></div><ChevronDown class="note-chevron" :size="17" /></div>
    </section>

    <footer class="student-footer"><span>© 2025 Impuls · Aprender haciendo</span><span>Hecho con curiosidad <span class="footer-heart">♥</span></span></footer>

    <div v-if="selectedClass" class="modal-backdrop" role="presentation" @click.self="selectedClass = null" @keydown.esc="selectedClass = null">
      <section class="access-modal" role="dialog" aria-modal="true" aria-labelledby="code-modal-title">
        <button class="modal-close icon-button" type="button" aria-label="Cerrar" @click="selectedClass = null"><X :size="18" /></button>
        <div class="modal-art"><div class="lock-orbit"></div><div class="lock-tile"><LockKeyhole :size="27" /></div><span class="modal-art-spark">✦</span></div>
        <span class="welcome-kicker">UNA CLAVE Y EMPEZAMOS</span><h2 id="code-modal-title">Introduce el código<br />de acceso de la clase</h2><p>Pídeselo a tu profesor y entra en el reto <strong>{{ selectedClass.title }}</strong>.</p>
        <form class="code-form" @submit.prevent="validateCode"><label for="access-code">CÓDIGO DE ACCESO</label><input id="access-code" v-model="accessCode" class="code-input" inputmode="numeric" maxlength="4" placeholder="····" autocomplete="one-time-code" autofocus /><small v-if="codeError" class="field-error">{{ codeError }}</small><button class="button button-primary" type="submit" :disabled="checkingCode || accessCode.length < 4">{{ checkingCode ? 'Comprobando...' : 'Entrar al reto' }} <ArrowRight :size="16" /></button></form>
        <div class="code-hint"><span>✦</span> Para probarlo, utiliza el código <strong>4829</strong></div>
      </section>
    </div>
  </main>
</template>