<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue'
import { ArrowLeft, Check, ChevronDown, CircleHelp, Clock3, Lightbulb, Send, Sparkles, WandSparkles } from 'lucide-vue-next'
import type { ChatMessage, Classroom, User } from '../services/api'
import { mockApi } from '../services/api'

const props = defineProps<{ user: User; classroom: Classroom }>()
const emit = defineEmits<{ exit: [] }>()

const challenges = [
  {
    title: 'El robot que nunca se detiene',
    prompt: 'El robot repite el movimiento sin parar. ¿Qué le falta al bloque para saber cuándo detenerse?',
    code: 'REPETIR MIENTRAS path_is_clear\n  avanzar 1 paso\n  girar a la derecha',
    hint: 'Fíjate en la condición del bucle. ¿Cómo sabe el robot si el camino está libre?',
  },
  {
    title: 'Una condición al revés',
    prompt: 'Julia quiere regar las plantas secas. ¿Qué símbolo debe ir en el espacio para que funcione el código?',
    code: 'SI plant_moisture __ 20\n  water_plant()',
    hint: '¿Quieres regar cuando la humedad sea baja o cuando ya sea alta?',
  },
  {
    title: '¿Qué aparecerá en pantalla?',
    prompt: 'Sigue el valor de «points» paso a paso. ¿Qué número verás al final?',
    code: 'points = 2\nREPETIR 3 veces\n  points = points + 2\nMOSTRAR points',
    hint: 'Empieza con 2 puntos. Añade 2 en cada una de las tres vueltas.',
  },
  {
    title: 'El camino correcto',
    prompt: 'Bit tiene que llegar a la bandera. ¿Cuál es el primer paso que debe seguir?',
    code: 'INICIO\n  avanzar 2 pasos\n  SI finds_rock\n    saltar\n  girar hacia la bandera',
    hint: 'Lee el programa de arriba abajo. ¿Qué ejecuta Bit justo después de empezar?',
  },
]

const challengeIndex = ref(0)
const elapsedSeconds = ref(0)
const timerLabel = computed(() => {
  const minutes = Math.floor(elapsedSeconds.value / 60).toString().padStart(2, '0')
  const seconds = (elapsedSeconds.value % 60).toString().padStart(2, '0')
  return `${minutes}:${seconds}`
})
const challenge = computed(() => challenges[challengeIndex.value]!)
const draft = ref('')
const messages = ref<ChatMessage[]>([
  { id: 'welcome', role: 'tutor', author: 'Aina · Tutora', content: `¡Hola, ${props.user.name.split(' ')[0]}! Hoy pondremos a prueba tus ideas. ¿Qué observas en el reto?`, time: 'Ahora' },
])
const sending = ref(false)
const showHint = ref(false)
const chatMessages = ref<HTMLElement | null>(null)
let timer: number | undefined

onMounted(() => {
  timer = window.setInterval(() => elapsedSeconds.value += 1, 1000)
})

onUnmounted(() => {
  if (timer !== undefined) window.clearInterval(timer)
})

async function scrollToLatest() {
  await nextTick()
  if (chatMessages.value) chatMessages.value.scrollTop = chatMessages.value.scrollHeight
}

async function sendMessage() {
  const content = draft.value.trim()
  if (!content || sending.value) return
  draft.value = ''
  sending.value = true
  messages.value.push(await mockApi.sendChatMessage({ classId: props.classroom.id, message: content }))
  await scrollToLatest()
  messages.value.push(await mockApi.getTutorReply(props.classroom.id, content))
  sending.value = false
  await scrollToLatest()
}

async function simulateCorrectAnswer() {
  if (sending.value) return
  sending.value = true
  messages.value.push(await mockApi.sendChatMessage({ classId: props.classroom.id, message: '¡Ya lo tengo! Ahora el robot comprueba si el camino está libre antes de continuar.' }))
  messages.value.push({
    id: `encert-${Date.now()}`,
    role: 'tutor',
    author: 'Aina · Tutora',
    content: '¡Exacto! Has encontrado la pista clave. Me encanta cómo has seguido el razonamiento paso a paso. ¿Preparado para el siguiente reto?',
    time: new Date().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }),
  })
  if (challengeIndex.value < challenges.length - 1) challengeIndex.value += 1
  sending.value = false
  await scrollToLatest()
}
</script>

<template>
  <main class="chat-page">
    <header class="topbar chat-topbar">
      <button class="back-link" type="button" @click="emit('exit')"><ArrowLeft :size="17" /> Mis clases</button>
      <a class="brand chat-brand" href="#" aria-label="Impuls"><span class="brand-mark"><Sparkles :size="16" /></span><span>impuls<span class="brand-period">.</span></span></a>
      <div class="chat-top-meta"><span class="timer-pill"><span class="timer-dot"></span><Clock3 :size="15" /> {{ timerLabel }}</span><div class="avatar avatar-lilac">{{ user.initials }}</div></div>
    </header>

    <div class="chat-workspace">
      <section class="challenge-column">
        <div class="challenge-heading"><span class="challenge-label"><span class="challenge-label-dot"></span> {{ classroom.course }}</span><div class="challenge-progress-copy"><span>RETO {{ challengeIndex + 1 }} DE 4</span><strong>{{ challengeIndex + 1 }}<small> / 4</small></strong></div></div>
        <div class="progress-track"><span :style="{ width: `${((challengeIndex + 1) / challenges.length) * 100}%` }"></span></div>
        <div class="challenge-card">
          <div class="challenge-card-top"><span class="challenge-category"><WandSparkles :size="14" /> RETO DE LÓGICA</span><span class="challenge-index">0{{ challengeIndex + 1 }}</span></div>
          <h1>{{ challenge.title }}</h1><p class="challenge-prompt">{{ challenge.prompt }}</p>
          <div class="pseudocode-card"><div class="pseudo-title"><span class="code-window-dots"><i></i><i></i><i></i></span><span>EL PROGRAMA</span><span class="pseudo-tag">BLOQUES</span></div><pre><code>{{ challenge.code }}</code></pre></div>
          <div class="hint-box"><div class="hint-icon"><Lightbulb :size="17" /></div><div><strong>Una pista, si la necesitas</strong><p v-if="showHint">{{ challenge.hint }}</p><p v-else>A veces, mirar el problema desde otro ángulo lo cambia todo.</p></div><button type="button" :aria-label="showHint ? 'Ocultar la pista' : 'Mostrar la pista'" @click="showHint = !showHint"><ChevronDown :size="17" /></button></div>
        </div>
        <div class="challenge-footnote"><CircleHelp :size="16" /><span>No hay prisa. Pensar con calma también es avanzar.</span><span class="footnote-asterisk">✳</span></div>
      </section>

      <section class="tutor-panel" aria-label="Chat con la tutora">
        <div class="tutor-panel-head"><div class="tutor-avatar"><Sparkles :size="19" /></div><div><strong>Aina <span>· Tutora IA</span></strong><small><span class="online-dot"></span> Aquí para ayudarte a pensar</small></div><button class="tutor-more" type="button" aria-label="Más opciones">···</button></div>
        <div ref="chatMessages" class="chat-messages">
          <div class="chat-date"><span></span><small>HOY</small><span></span></div>
          <div v-for="message in messages" :key="message.id" :class="['chat-message', `message-${message.role}`]">
            <div v-if="message.role === 'tutor'" class="message-avatar"><Sparkles :size="13" /></div>
            <div class="message-stack"><span v-if="message.role !== 'student'" class="message-author">{{ message.author }}</span><div class="message-bubble">{{ message.content }}</div><small class="message-time">{{ message.time }}</small></div>
          </div>
          <div v-if="sending" class="typing-indicator"><span></span><span></span><span></span><small>Aina está pensando...</small></div>
        </div>
        <div class="chat-composer">
          <div class="composer-tools"><span>Tus ideas son importantes</span><button type="button" title="Insertar una pista" aria-label="Insertar una pista" @click="draft += 'Necesito una pista.'"><Lightbulb :size="15" /></button></div>
          <form class="composer-form" @submit.prevent="sendMessage"><input v-model="draft" aria-label="Escribe tu mensaje" placeholder="Escribe lo que estás pensando..." :disabled="sending" /><button class="send-button" type="submit" aria-label="Enviar el mensaje" :disabled="!draft.trim() || sending"><Send :size="17" /></button></form>
          <button class="simulate-button" type="button" :disabled="sending" @click="simulateCorrectAnswer"><Check :size="15" /> Simular respuesta correcta</button>
        </div>
      </section>
    </div>
    <footer class="chat-footer"><span>Un paso cada vez, {{ user.name.split(' ')[0] }}.</span><span>RETO {{ challengeIndex + 1 }} <span class="footer-dot">·</span> {{ timerLabel }}</span></footer>
  </main>
</template>