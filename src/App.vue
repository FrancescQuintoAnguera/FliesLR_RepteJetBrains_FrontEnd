<script setup lang="ts">
import { ref } from 'vue'
import LoginView from './views/LoginView.vue'
import StudentDashboard from './views/StudentDashboard.vue'
import StudentChatView from './views/StudentChatView.vue'
import TeacherDashboard from './views/TeacherDashboard.vue'
import { clearAccessToken, getUserSession, saveUserSession, type Classroom, type User } from './services/api'

type Screen = 'login' | 'student-dashboard' | 'student-chat' | 'teacher-dashboard'

const currentUser = ref<User | null>(getUserSession())
const screen = ref<Screen>(currentUser.value ? currentUser.value.role === 'student' ? 'student-dashboard' : 'teacher-dashboard' : 'login')
const activeClass = ref<Classroom | null>(null)

function signIn(user: User) {
  currentUser.value = user
  saveUserSession(user)
  screen.value = user.role === 'student' ? 'student-dashboard' : 'teacher-dashboard'
}

function enterClass(classroom: Classroom) {
  activeClass.value = classroom
  screen.value = 'student-chat'
}

function leaveChat() {
  screen.value = 'student-dashboard'
}

function finishClass() {
  activeClass.value = null
  screen.value = 'student-dashboard'
}

function signOut() {
  clearAccessToken()
  currentUser.value = null
  activeClass.value = null
  screen.value = 'login'
}

function updateUserName(name: string) {
  if (!currentUser.value) return
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]!.toLocaleUpperCase()).join('')
  currentUser.value = { ...currentUser.value, name, initials }
  saveUserSession(currentUser.value)
}
</script>

<template>
  <LoginView v-if="screen === 'login'" @login="signIn" />
  <StudentDashboard
    v-else-if="screen === 'student-dashboard' && currentUser"
    :user="currentUser"
    @open-class="enterClass"
    @logout="signOut"
    @update-name="updateUserName"
  />
  <StudentChatView
    v-else-if="screen === 'student-chat' && currentUser && activeClass"
    :user="currentUser"
    :classroom="activeClass"
    @exit="leaveChat"
    @complete="finishClass"
    @logout="signOut"
    @update-name="updateUserName"
  />
  <TeacherDashboard
    v-else-if="screen === 'teacher-dashboard' && currentUser"
    :user="currentUser"
    @logout="signOut"
    @update-name="updateUserName"
  />
</template>
