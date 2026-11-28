<script setup lang="ts">
import { ref } from 'vue'
import LoginView from './views/LoginView.vue'
import StudentDashboard from './views/StudentDashboard.vue'
import StudentChatView from './views/StudentChatView.vue'
import TeacherDashboard from './views/TeacherDashboard.vue'
import { clearAccessToken, mockApi, type Classroom, type User } from './services/api'

type Screen = 'login' | 'student-dashboard' | 'student-chat' | 'teacher-dashboard'

const screen = ref<Screen>('login')
const currentUser = ref<User | null>(null)
const classes = ref<Classroom[]>([])
const activeClass = ref<Classroom | null>(null)

async function signIn(user: User) {
  currentUser.value = user
  if (user.role === 'student') {
    screen.value = 'student-dashboard'
    classes.value = await mockApi.getStudentClasses(user.id)
  } else {
    screen.value = 'teacher-dashboard'
  }
}

function enterClass(classroom: Classroom) {
  activeClass.value = classroom
  screen.value = 'student-chat'
}

function leaveChat() {
  screen.value = 'student-dashboard'
}

function signOut() {
  clearAccessToken()
  currentUser.value = null
  activeClass.value = null
  screen.value = 'login'
}
</script>

<template>
  <LoginView v-if="screen === 'login'" @login="signIn" />
  <StudentDashboard
    v-else-if="screen === 'student-dashboard' && currentUser"
    :user="currentUser"
    :classes="classes"
    @open-class="enterClass"
    @logout="signOut"
  />
  <StudentChatView
    v-else-if="screen === 'student-chat' && currentUser && activeClass"
    :user="currentUser"
    :classroom="activeClass"
    @exit="leaveChat"
  />
  <TeacherDashboard
    v-else-if="screen === 'teacher-dashboard' && currentUser"
    :user="currentUser"
    @logout="signOut"
  />
</template>
