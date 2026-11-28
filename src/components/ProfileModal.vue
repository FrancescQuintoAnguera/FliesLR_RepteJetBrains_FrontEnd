<script setup lang="ts">
import { ref } from 'vue'
import { Check, LogOut, X } from 'lucide-vue-next'
import { authApi, type User } from '../services/api'

const props = defineProps<{ user: User }>()
const emit = defineEmits<{
  close: []
  logout: []
  updateName: [name: string]
}>()

const displayName = ref(props.user.name)
const saving = ref(false)
const message = ref('')

async function saveProfile() {
  const name = displayName.value.trim()
  if (!name || saving.value) return
  saving.value = true
  emit('updateName', name)
  try {
    await authApi.updateProfileName(name)
    message.value = 'Tu nombre se ha actualizado.'
  } catch {
    message.value = 'Nombre actualizado en esta sesión; el servidor no permite editar perfiles todavía.'
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div class="modal-backdrop" role="presentation" @click.self="emit('close')" @keydown.esc="emit('close')">
    <section class="account-modal" role="dialog" aria-modal="true" aria-labelledby="account-title">
      <button class="modal-close icon-button" type="button" aria-label="Cerrar" @click="emit('close')"><X :size="18" /></button>
      <span class="welcome-kicker">TU CUENTA</span>
      <h2 id="account-title">Mi Perfil</h2>
      <div class="account-identity"><span class="avatar avatar-lilac">{{ user.initials }}</span><div><strong>{{ user.name }}</strong><small>{{ user.email }}</small></div></div>
      <span class="account-role">{{ user.role === 'teacher' ? 'Profesor' : 'Alumno' }}</span>
      <form class="account-form" @submit.prevent="saveProfile">
        <label for="display-name">Nombre visible</label>
        <input id="display-name" v-model="displayName" maxlength="80" required />
        <p v-if="message" class="account-feedback" role="status">{{ message }}</p>
        <button class="button button-primary" type="submit" :disabled="saving || !displayName.trim()"><Check v-if="!saving" :size="16" />{{ saving ? 'Guardando...' : 'Guardar cambios' }}</button>
      </form>
      <button class="account-logout" type="button" @click="emit('logout')"><LogOut :size="16" /> Cerrar sesión</button>
    </section>
  </div>
</template>