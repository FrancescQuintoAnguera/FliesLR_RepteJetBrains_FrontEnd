<script setup lang="ts">
import { ref } from 'vue'
import { ArrowRight, BookOpen, GraduationCap, LockKeyhole, Sparkles, UserRound } from 'lucide-vue-next'
import { ApiError, RoleMismatchError, RoleVerificationError, authApi, mockApi, type User, type UserRole } from '../services/api'

const emit = defineEmits<{
  login: [user: User]
}>()

const role = ref<UserRole>('student')
const email = ref('')
const password = ref('')
const isSubmitting = ref(false)
const errorMessage = ref('')

async function signIn(demoRole?: UserRole) {
  if (isSubmitting.value) return
  if (demoRole) role.value = demoRole
  const credentials = {
    role: demoRole ?? role.value,
    email: demoRole ? (demoRole === 'student' ? 'joan@example.com' : 'ruben@example.com') : email.value.trim(),
    password: demoRole ? 'password' : password.value,
  }

  isSubmitting.value = true
  errorMessage.value = ''
  try {
    let user: User
    try {
      user = await authApi.login(credentials)
    } catch (error) {
      if (!demoRole || error instanceof RoleMismatchError || error instanceof RoleVerificationError) throw error
      user = await mockApi.login({ role: credentials.role, username: credentials.email, password: credentials.password })
    }
    emit('login', user)
  } catch (error) {
    if (error instanceof ApiError && [400, 401, 422].includes(error.status)) {
      errorMessage.value = 'Correo o contraseña incorrectos.'
    } else if (error instanceof ApiError) {
      errorMessage.value = error.message
    } else if (error instanceof TypeError) {
      errorMessage.value = 'No se pudo conectar con el servidor. Inténtalo de nuevo.'
    } else {
      errorMessage.value = 'No se pudo iniciar sesión. Inténtalo de nuevo.'
    }
  } finally {
    isSubmitting.value = false
  }
}
</script>

<template>
  <main class="login-page">
    <section class="login-intro">
      <a class="brand brand-on-dark" href="#" aria-label="Impuls, inicio">
        <span class="brand-mark"><Sparkles :size="19" /></span>
        <span>impuls<span class="brand-period">.</span></span>
      </a>
      <div class="intro-copy">
        <div class="eyebrow eyebrow-on-dark"><span class="pulse-dot"></span> APRENDER CON PROPÓSITO</div>
        <h1>Aprende a pensar.<br /><span>Crea el futuro.</span></h1>
        <p>Un espacio para explorar, equivocarse y descubrir que programar es mucho más que escribir código.</p>
        <div class="intro-art" aria-hidden="true">
          <div class="art-orbit orbit-one"></div>
          <div class="art-orbit orbit-two"></div>
          <div class="art-spark spark-one">✳</div>
          <div class="art-spark spark-two">✦</div>
          <div class="art-card"><span class="art-card-label">RETO DE HOY</span><strong>¿Cómo piensa<br />un ordenador?</strong><span class="art-card-bottom"><span class="art-mini-dot"></span> Explóralo a tu ritmo</span></div>
          <div class="art-chip chip-one">🔁 bucle</div>
          <div class="art-chip chip-two">si → entonces</div>
          <div class="art-orb"></div>
        </div>
      </div>
      <div class="intro-footer"><span>Hecho para aprender, no solo para programar.</span><span>© 2025 Impuls</span></div>
    </section>

    <section class="login-panel">
      <div class="login-form-wrap">
        <div class="mobile-brand brand"><span class="brand-mark"><Sparkles :size="18" /></span><span>impuls<span class="brand-period">.</span></span></div>
        <div class="form-heading">
          <span class="welcome-kicker">TU ESPACIO DE APRENDIZAJE</span>
          <h2>Hola de nuevo<span class="heading-period">.</span></h2>
          <p>Entra y continúa donde lo dejaste.</p>
        </div>

        <div class="role-picker" aria-label="Elige tu perfil">
          <button :class="['role-card', { selected: role === 'student' }]" type="button" @click="role = 'student'">
            <span class="role-icon student-icon"><BookOpen :size="19" /></span>
            <span class="role-copy"><strong>Soy Alumno</strong><small>Vengo a aprender y crear</small></span>
            <span class="role-radio"><span v-if="role === 'student'"></span></span>
          </button>
          <button :class="['role-card', { selected: role === 'teacher' }]" type="button" @click="role = 'teacher'">
            <span class="role-icon teacher-icon"><GraduationCap :size="20" /></span>
            <span class="role-copy"><strong>Soy Profesor</strong><small>Vengo a acompañar al grupo</small></span>
            <span class="role-radio"><span v-if="role === 'teacher'"></span></span>
          </button>
        </div>

        <form class="login-fields" @submit.prevent="signIn()">
          <label for="email">Correo electrónico</label>
          <div class="input-wrap"><UserRound :size="17" /><input id="email" v-model="email" type="email" autocomplete="email" placeholder="p. ej., joan@example.com" required /></div>
          <label for="password">Contraseña</label>
          <div class="input-wrap"><LockKeyhole :size="17" /><input id="password" v-model="password" autocomplete="current-password" type="password" placeholder="Escribe tu contraseña" required /></div>
          <p v-if="errorMessage" class="login-error" role="alert">{{ errorMessage }}</p>
          <button class="button button-primary login-submit" type="submit" :disabled="isSubmitting">{{ isSubmitting ? 'Entrando...' : 'Entrar en mi espacio' }} <ArrowRight :size="17" /></button>
        </form>

        <div class="divider"><span></span><small>O pruébalo ahora mismo</small><span></span></div>
        <div class="demo-actions">
          <button class="button demo-button" type="button" :disabled="isSubmitting" @click="signIn('student')"><span class="demo-avatar demo-student">JF</span> Entrar como Alumno Demo <ArrowRight :size="15" /></button>
          <button class="button demo-button" type="button" :disabled="isSubmitting" @click="signIn('teacher')"><span class="demo-avatar demo-teacher">RM</span> Entrar como Profesor Demo <ArrowRight :size="15" /></button>
        </div>
        <p class="login-note">Un entorno seguro para probar, jugar y crecer <span>✦</span></p>
      </div>
    </section>
  </main>
</template>