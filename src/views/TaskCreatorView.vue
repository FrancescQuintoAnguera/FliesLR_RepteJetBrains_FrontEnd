<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { ArrowLeft, Check, GripVertical, Plus, Trash2, X } from 'lucide-vue-next'
import type { ClassRecord, ProgramRepresentation, Task, TaskExerciseInput, TaskWritePayload } from '../services/api'
import { classApi, serializeTaskDescription, taskApi } from '../services/api'
import ScratchScriptBlock from '../components/ScratchScriptBlock.vue'
import {
  createScratchBlockNode,
  createScratchBlockRepresentation,
  findLastOpenControl,
  getChildrenAtPath,
  insertBlockAtPath,
  moveBlockAtPath,
  removeBlockAtPath,
  reorderBlockAtPath,
  scratchBlockPalette,
  type ScratchBlockNode,
} from '../utils/scratchBlocks'

type ExerciseDraft = {
  title: string
  objective: string
  prompt: string
  solution: ScratchBlockNode[]
  availableBlocks: string[]
}
type DragItem = { kind: 'palette'; blockId: string } | { kind: 'solution'; path: number[] }

const props = defineProps<{ initialClassId: string }>()
const emit = defineEmits<{
  back: []
  created: [task: Task]
}>()

const classrooms = ref<ClassRecord[]>([])
const classId = ref(props.initialClassId)
const title = ref('')
const course = ref('')
const statement = ref('')
const questions = ref<ExerciseDraft[]>([createQuestion()])
const activeQuestionIndex = ref(0)
const questionCount = computed({
  get: () => questions.value.length,
  set: (value: number) => resizeQuestions(value),
})
const activeQuestion = computed(() => questions.value[activeQuestionIndex.value]!)
const loading = ref(true)
const saving = ref(false)
const loadError = ref('')
const saveError = ref('')
const draggedItem = ref<DragItem | null>(null)
let blockInstanceId = 0

function createQuestion(): ExerciseDraft {
  return {
    title: '',
    objective: '',
    prompt: '',
    solution: [],
    availableBlocks: scratchBlockPalette.map(({ id }) => id),
  }
}

onMounted(async () => {
  try {
    classrooms.value = await classApi.listClasses()
    if (!classrooms.value.some((classroom) => classroom.id === classId.value)) classId.value = classrooms.value[0]?.id ?? ''
  } catch (error) {
    console.error('Could not load classrooms for task creation.', error)
    loadError.value = 'No se pudieron cargar las clases. Vuelve al panel e inténtalo de nuevo.'
  } finally {
    loading.value = false
  }
})

function resizeQuestions(value: number) {
  const count = Number.isFinite(value) ? Math.max(1, Math.floor(value)) : 1
  while (questions.value.length < count) questions.value.push(createQuestion())
  if (questions.value.length > count) questions.value.splice(count)
  activeQuestionIndex.value = Math.min(activeQuestionIndex.value, count - 1)
}

function addQuestion() {
  questions.value.push(createQuestion())
  activeQuestionIndex.value = questions.value.length - 1
}

function removeQuestion(index: number) {
  if (questions.value.length <= 1) return
  questions.value.splice(index, 1)
  if (activeQuestionIndex.value >= questions.value.length) activeQuestionIndex.value = questions.value.length - 1
}

function isBlockAvailable(blockId: string): boolean {
  return activeQuestion.value.availableBlocks.includes(blockId)
}

function toggleAvailableBlock(blockId: string, event: Event) {
  const input = event.target as HTMLInputElement
  const available = activeQuestion.value.availableBlocks
  if (!input.checked && activeQuestion.value.solution.some((block) => containsToken(block, blockId))) {
    input.checked = true
    return
  }
  activeQuestion.value.availableBlocks = input.checked
    ? [...new Set([...available, blockId])]
    : available.filter((entry) => entry !== blockId)
}

function containsToken(block: ScratchBlockNode, token: string): boolean {
  return block.token === token || block.children.some((child) => containsToken(child, token))
}

function createBlock(blockId: string): ScratchBlockNode {
  blockInstanceId += 1
  return createScratchBlockNode(blockId, `teacher-block-${blockInstanceId}`)
}

function addBlock(blockId: string) {
  if (!isBlockAvailable(blockId)) return
  const parentPath = findLastOpenControl(activeQuestion.value.solution) ?? []
  const destination = getChildrenAtPath(activeQuestion.value.solution, parentPath)
  if (!destination) return
  const inserted = insertBlockAtPath(activeQuestion.value.solution, parentPath, destination.length, createBlock(blockId))
  if (inserted) activeQuestion.value.solution = inserted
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
      const item = JSON.parse(encoded) as DragItem
      if (item.kind === 'palette' && typeof item.blockId === 'string') return item
      if (item.kind === 'solution' && Array.isArray(item.path)) return item
    } catch {
      return draggedItem.value
    }
  }
  return draggedItem.value
}

function dropBlock(event: DragEvent, targetParentPath: number[] = [], targetIndex = activeQuestion.value.solution.length) {
  event.preventDefault()
  const item = readDragItem(event)
  if (!item) return
  if (item.kind === 'palette') {
    if (!isBlockAvailable(item.blockId)) return
    const next = insertBlockAtPath(activeQuestion.value.solution, targetParentPath, targetIndex, createBlock(item.blockId))
    if (next) activeQuestion.value.solution = next
  } else {
    const next = moveBlockAtPath(activeQuestion.value.solution, item.path, targetParentPath, targetIndex)
    if (next) activeQuestion.value.solution = next
  }
  draggedItem.value = null
}

function finishDrag() {
  draggedItem.value = null
}

function removeBlock(path: number[]) {
  const next = removeBlockAtPath(activeQuestion.value.solution, path)
  if (next) activeQuestion.value.solution = next
}

function moveBlock(path: number[], direction: number) {
  const next = reorderBlockAtPath(activeQuestion.value.solution, path, direction)
  if (next) activeQuestion.value.solution = next
}

function addToEnd(event: DragEvent) {
  dropBlock(event, [], activeQuestion.value.solution.length)
}

function clearSolution() {
  activeQuestion.value.solution = []
}

function validateForm(): string | null {
  if (!classId.value || !classrooms.value.some((classroom) => classroom.id === classId.value)) return 'Selecciona la clase donde se publicará el reto.'
  if (!title.value.trim() || !course.value.trim() || !statement.value.trim()) return 'Completa el título, la categoría y el enunciado general.'
  for (const [index, question] of questions.value.entries()) {
    if (!question.title.trim() || !question.objective.trim() || !question.prompt.trim()) return `Completa el título, el objetivo y las instrucciones de la pregunta ${index + 1}.`
    if (!question.solution.length) return `Añade una solución de bloques a la pregunta ${index + 1}.`
    const usedBlocks = new Set(question.solution.flatMap((block) => collectTokens(block)))
    if ([...usedBlocks].some((blockId) => !question.availableBlocks.includes(blockId))) return `La caja de herramientas de la pregunta ${index + 1} debe incluir todos los bloques de su solución.`
  }
  return null
}

function collectTokens(block: ScratchBlockNode): string[] {
  return [block.token ?? block.id, ...block.children.flatMap(collectTokens)]
}

async function saveTask() {
  if (saving.value) return
  saveError.value = validateForm() ?? ''
  if (saveError.value) return

  saving.value = true
  try {
    const exerciseMetadata = questions.value.map((question) => ({
      available_blocks: [...question.availableBlocks],
      expected_blocks: createScratchBlockRepresentation(question.solution) as ProgramRepresentation,
    }))
    const exercises: TaskExerciseInput[] = questions.value.map((question) => ({
      title: question.title.trim(),
      learning_objective: question.objective.trim(),
      prompt: question.prompt.trim(),
      reference_representation: createScratchBlockRepresentation(question.solution) as ProgramRepresentation,
    }))
    const payload: TaskWritePayload = {
      class_id: classId.value,
      title: title.value.trim(),
      description: serializeTaskDescription({
        course: course.value.trim(),
        statement: statement.value.trim(),
        exercise_metadata: exerciseMetadata,
      }),
      due_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
      exercises,
    }
    const task = await taskApi.createTask(payload)
    emit('created', task)
  } catch (error) {
    console.error('Could not create task.', error)
    saveError.value = error instanceof Error ? error.message : 'No se pudo guardar el reto. Revisa los datos e inténtalo de nuevo.'
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <main class="task-creator-page">
    <header class="creator-topbar">
      <button class="back-button" type="button" @click="emit('back')"><ArrowLeft :size="17" /> Volver al panel</button>
      <span class="creator-brand">impuls<span>.</span></span>
      <button class="publish-button" type="button" :disabled="saving || loading" @click="saveTask"><Check :size="17" /> {{ saving ? 'Guardando reto...' : 'Guardar y publicar' }}</button>
    </header>

    <div class="creator-content">
      <div class="creator-heading"><div><span class="creator-eyebrow">DISEÑA UNA ACTIVIDAD</span><h1>Nuevo reto</h1><p>Prepara las preguntas y construye las soluciones con bloques visuales.</p></div><span class="creator-step">ACTIVIDAD · {{ questions.length }} {{ questions.length === 1 ? 'PREGUNTA' : 'PREGUNTAS' }}</span></div>

      <form class="creator-form" @submit.prevent="saveTask">
        <section class="creator-card metadata-card">
          <div class="card-heading"><span class="card-icon">01</span><div><h2>Información del reto</h2><p>Indica a qué clase pertenece y qué aprenderá el alumnado.</p></div></div>
          <div class="metadata-grid">
            <label class="creator-field" for="target-class"><span>CLASE DESTINATARIA</span><select id="target-class" v-model="classId" required :disabled="loading"><option value="" disabled>Selecciona una clase</option><option v-for="classroom in classrooms" :key="classroom.id" :value="classroom.id">{{ classroom.name }}</option></select></label>
            <label class="creator-field" for="task-category"><span>CATEGORÍA O ASIGNATURA</span><input id="task-category" v-model="course" maxlength="120" required placeholder="Por ejemplo, Programación" /></label>
            <label class="creator-field field-wide" for="task-title"><span>TÍTULO DEL RETO</span><input id="task-title" v-model="title" maxlength="160" required placeholder="Por ejemplo, El robot explorador" /></label>
            <label class="creator-field field-wide" for="task-statement"><span>ENUNCIADO GENERAL E INSTRUCCIONES</span><textarea id="task-statement" v-model="statement" rows="4" maxlength="8000" required placeholder="Explica el propósito del reto, sus reglas y qué debe conseguir el alumnado..."></textarea></label>
          </div>
        </section>

        <section class="creator-card questions-card">
          <div class="card-heading question-heading"><span class="card-icon">02</span><div><h2>Preguntas y soluciones</h2><p>Añade tantas preguntas como necesite la actividad.</p></div><label class="count-control" for="question-count"><span>NÚMERO DE PREGUNTAS</span><input id="question-count" v-model.number="questionCount" type="number" min="1" step="1" /></label></div>

          <div class="question-tabs" role="tablist" aria-label="Preguntas del reto">
            <button v-for="(question, index) in questions" :key="index" :class="['question-tab', { active: activeQuestionIndex === index }]" type="button" role="tab" :aria-selected="activeQuestionIndex === index" @click="activeQuestionIndex = index">Pregunta {{ index + 1 }}<span v-if="questions.length > 1" class="remove-question" :aria-label="`Eliminar pregunta ${index + 1}`" @click.stop="removeQuestion(index)"><X :size="13" /></span></button>
            <button class="add-question-button" type="button" @click="addQuestion"><Plus :size="15" /> Añadir pregunta</button>
          </div>

          <template v-if="activeQuestion">
            <div class="question-fields">
              <label class="creator-field" :for="`question-title-${activeQuestionIndex}`"><span>TÍTULO</span><input :id="`question-title-${activeQuestionIndex}`" v-model="activeQuestion.title" maxlength="160" required placeholder="Nombre de la pregunta" /></label>
              <label class="creator-field" :for="`question-objective-${activeQuestionIndex}`"><span>OBJETIVO DE APRENDIZAJE</span><input :id="`question-objective-${activeQuestionIndex}`" v-model="activeQuestion.objective" maxlength="1000" required placeholder="¿Qué habilidad pondrá en práctica?" /></label>
              <label class="creator-field field-wide" :for="`question-prompt-${activeQuestionIndex}`"><span>INSTRUCCIONES PARA EL ALUMNADO</span><textarea :id="`question-prompt-${activeQuestionIndex}`" v-model="activeQuestion.prompt" rows="3" maxlength="4000" required placeholder="Describe el problema que debe resolver con los bloques..."></textarea></label>
            </div>

            <div class="builder-heading"><div><h3>Solución esperada</h3><p>Pulsa un bloque para añadirlo; arrástralo para reordenar o anidar dentro de un bloque de control.</p></div><button class="clear-solution-button" type="button" :disabled="!activeQuestion.solution.length" @click="clearSolution"><Trash2 :size="15" /> Vaciar solución</button></div>
            <div class="builder-columns">
              <section class="builder-section"><h4>Bloques disponibles</h4><div class="creator-palette"><button v-for="block in scratchBlockPalette" v-show="isBlockAvailable(block.id)" :key="block.id" :class="['creator-palette-block', `scratch-${block.shape}`]" type="button" :draggable="true" @click="addBlock(block.id)" @dragstart="startPaletteDrag($event, block.id)" @dragend="finishDrag"><span class="palette-block-heading"><GripVertical :size="16" /><strong>{{ block.label }}</strong></span><span v-if="block.shape === 'control'" class="palette-control-slot">Bloques anidados aquí</span><small>{{ block.hint }}</small><span v-if="block.shape === 'control'" class="palette-control-foot"></span></button></div></section>
              <section class="builder-section toolbox-section"><h4>Caja de herramientas del alumnado</h4><p>Selecciona qué bloques podrá utilizar en esta pregunta.</p><div class="toolbox-options"><label v-for="block in scratchBlockPalette" :key="block.id" :class="['toolbox-option', { selected: isBlockAvailable(block.id) }]"><input type="checkbox" :checked="isBlockAvailable(block.id)" @change="toggleAvailableBlock(block.id, $event)" /><span>{{ block.label }}</span></label></div></section>
            </div>
            <section class="builder-section solution-section"><div class="solution-heading"><h4>Secuencia correcta</h4><span>{{ activeQuestion.solution.length }} bloques principales</span></div><div class="solution-dropzone" :class="{ 'dropzone-active': draggedItem !== null }" @dragover.prevent @drop="addToEnd"><div v-if="activeQuestion.solution.length" class="solution-stack"><ScratchScriptBlock v-for="(block, index) in activeQuestion.solution" :key="block.id" :block="block" :path="[index]" :parent-path="[]" :index="index" :sibling-count="activeQuestion.solution.length" :locked="false" @drag-start="startSolutionDrag" @drag-end="finishDrag" @drop-at="dropBlock" @reorder="moveBlock" @remove="removeBlock" /><div class="drop-end-marker" @dragover.prevent @drop.stop="addToEnd">Suelta aquí para añadir al final</div></div><div v-else class="drop-placeholder"><span class="drop-placeholder-icon">＋</span><strong>Construye la solución esperada</strong><small>Elige bloques de la paleta o arrástralos a esta zona.</small></div></div></section>
          </template>
        </section>

        <p v-if="loadError" class="creator-error" role="alert">{{ loadError }}</p>
        <p v-if="saveError" class="creator-error" role="alert">{{ saveError }}</p>
        <footer class="creator-footer"><button class="back-button" type="button" @click="emit('back')">Cancelar</button><button class="publish-button" type="submit" :disabled="saving || loading || !!loadError || !classrooms.length"><Check :size="17" /> {{ saving ? 'Guardando reto...' : 'Guardar y publicar reto' }}</button></footer>
      </form>
    </div>
  </main>
</template>

<style scoped>
.task-creator-page { min-height: 100vh; color: var(--text); background: var(--canvas); font-family: "Inter", "JetBrains Sans", ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
.task-creator-page button, .task-creator-page input, .task-creator-page textarea, .task-creator-page select { font: inherit; }
.creator-topbar { position: sticky; z-index: 5; top: 0; display: grid; height: 68px; grid-template-columns: 1fr auto 1fr; align-items: center; padding: 0 clamp(18px, 4vw, 56px); border-bottom: 1px solid var(--line); background: var(--surface); }
.creator-brand { color: var(--text); font-size: 22px; font-weight: 850; letter-spacing: -1.2px; }.creator-brand span { color: var(--primary-ink); }
.back-button, .publish-button { display: inline-flex; min-height: 42px; align-items: center; justify-content: center; gap: 8px; padding: 0 15px; border: 1px solid var(--line); border-radius: 11px; color: color-mix(in srgb, var(--text) 70%, transparent); background: var(--surface); font-size: 14px; font-weight: 700; cursor: pointer; }
.creator-topbar .back-button { justify-self: start; }.publish-button { justify-self: end; border-color: var(--primary); color: var(--text); background: color-mix(in srgb, var(--primary) 28%, var(--surface)); box-shadow: 0 5px 12px color-mix(in srgb, var(--primary) 16%, transparent); }.publish-button:hover:not(:disabled) { background: color-mix(in srgb, var(--primary) 40%, var(--surface)); }.publish-button:disabled { opacity: .6; cursor: wait; }
.creator-content { width: min(1120px, calc(100% - 36px)); margin: 0 auto; padding: 38px 0 56px; }
.creator-heading { display: flex; align-items: flex-end; justify-content: space-between; gap: 20px; margin-bottom: 25px; }.creator-eyebrow { color: var(--primary-ink); font-size: 11px; font-weight: 800; letter-spacing: 1.2px; }.creator-heading h1 { margin: 8px 0 5px; font-size: clamp(30px, 4vw, 40px); letter-spacing: -1.4px; }.creator-heading p { margin: 0; color: color-mix(in srgb, var(--text) 70%, transparent); font-size: 15px; }.creator-step { padding: 9px 12px; border: 1px solid var(--line); border-radius: 999px; color: var(--primary-ink); background: var(--surface); font-size: 11px; font-weight: 800; white-space: nowrap; }
.creator-form { display: grid; gap: 20px; }.creator-card { padding: clamp(19px, 3vw, 29px); border: 1px solid var(--line); border-radius: 18px; background: var(--surface); box-shadow: 0 5px 18px color-mix(in srgb, var(--text) 3%, transparent); }.card-heading { display: flex; align-items: center; gap: 14px; margin-bottom: 23px; }.card-icon { display: grid; width: 42px; height: 42px; flex: 0 0 auto; place-items: center; border-radius: 13px; color: var(--primary-ink); background: var(--surface); font-size: 13px; font-weight: 800; }.card-heading h2 { margin: 0; font-size: 19px; letter-spacing: -.3px; }.card-heading p { margin: 4px 0 0; color: color-mix(in srgb, var(--text) 70%, transparent); font-size: 13px; }.metadata-grid, .question-fields { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 17px; }.field-wide { grid-column: 1 / -1; }.creator-field { display: grid; min-width: 0; gap: 8px; }.creator-field > span, .count-control > span { color: color-mix(in srgb, var(--text) 70%, transparent); font-size: 10px; font-weight: 800; letter-spacing: .8px; }.creator-field input, .creator-field textarea, .creator-field select, .count-control input { width: 100%; min-height: 45px; box-sizing: border-box; padding: 11px 13px; border: 1px solid var(--line); border-radius: 10px; outline: none; color: var(--text); background: var(--surface); font-size: 14px; }.creator-field textarea { min-height: auto; resize: vertical; line-height: 1.55; }.creator-field input:focus, .creator-field textarea:focus, .creator-field select:focus, .count-control input:focus { border-color: var(--primary); box-shadow: 0 0 0 3px color-mix(in srgb, var(--primary) 24%, transparent); }
.question-heading { margin-bottom: 19px; }.count-control { display: grid; width: 160px; gap: 6px; margin-left: auto; }.count-control input { min-height: 39px; }
.question-tabs { display: flex; align-items: center; gap: 8px; overflow-x: auto; padding: 0 0 17px; border-bottom: 1px solid var(--line); }.question-tab, .add-question-button { display: inline-flex; min-height: 38px; flex: 0 0 auto; align-items: center; gap: 8px; padding: 0 12px; border: 1px solid var(--line); border-radius: 10px; color: color-mix(in srgb, var(--text) 70%, transparent); background: var(--surface); font-size: 13px; font-weight: 700; cursor: pointer; }.question-tab.active { border-color: var(--line); color: var(--primary-ink); background: var(--surface); }.remove-question { display: grid; width: 19px; height: 19px; place-items: center; border-radius: 6px; color: color-mix(in srgb, var(--text) 70%, transparent); background: color-mix(in srgb, var(--text) 65%, transparent); }.remove-question:hover { color: var(--secondary-ink); background: var(--surface); }.add-question-button { border-style: dashed; color: var(--primary-ink); }
.question-fields { padding: 22px 0; }.builder-heading, .solution-heading { display: flex; align-items: center; justify-content: space-between; gap: 15px; }.builder-heading { margin: 2px 0 16px; }.builder-heading h3 { margin: 0; font-size: 17px; }.builder-heading p, .toolbox-section > p { margin: 5px 0 0; color: color-mix(in srgb, var(--text) 70%, transparent); font-size: 12px; line-height: 1.5; }.clear-solution-button { display: inline-flex; min-height: 35px; align-items: center; gap: 6px; padding: 0 10px; border: 1px solid var(--line); border-radius: 9px; color: color-mix(in srgb, var(--text) 70%, transparent); background: var(--surface); font-size: 12px; font-weight: 650; cursor: pointer; }.clear-solution-button:disabled { opacity: .45; cursor: default; }
.builder-columns { display: grid; grid-template-columns: minmax(0, 1.2fr) minmax(260px, .8fr); gap: 18px; }.builder-section { min-width: 0; padding: 17px; border: 1px solid var(--line); border-radius: 13px; background: var(--surface); }.builder-section h4 { margin: 0; color: var(--primary-ink); font-size: 13px; }.creator-palette { display: flex; flex-wrap: wrap; align-items: flex-start; gap: 10px; margin-top: 13px; }.creator-palette-block { --block-fill: color-mix(in srgb, var(--primary) 36%, var(--surface)); --block-border: color-mix(in srgb, var(--primary) 68%, var(--surface)); position: relative; display: flex; min-width: 155px; max-width: 230px; flex: 1 1 175px; flex-direction: column; overflow: visible; padding: 0; border: 2px solid var(--block-border); border-bottom-width: 3px; border-radius: 9px; color: var(--text); background: var(--block-fill); text-align: left; text-shadow: 0 1px 1px color-mix(in srgb, var(--text) 20%, transparent); cursor: grab; }.creator-palette-block::before, .creator-palette-block::after { position: absolute; z-index: 2; left: 28px; width: 24px; height: 9px; content: ""; border: 2px solid var(--block-border); background: var(--block-fill); pointer-events: none; }.creator-palette-block::before { top: -8px; border-bottom: 0; border-radius: 7px 7px 0 0; }.creator-palette-block::after { bottom: -8px; border-top: 0; border-radius: 0 0 7px 7px; }.creator-palette-block.scratch-hat { --block-fill: color-mix(in srgb, var(--secondary) 36%, var(--surface)); --block-border: color-mix(in srgb, var(--secondary) 68%, var(--surface)); border-radius: 20px 20px 6px 6px; }.creator-palette-block.scratch-hat::before { display: none; }.creator-palette-block.scratch-control { --block-fill: color-mix(in srgb, var(--secondary) 36%, var(--surface)); --block-border: color-mix(in srgb, var(--secondary) 68%, var(--surface)); border-left: 14px solid color-mix(in srgb, var(--secondary) 30%, transparent); }.creator-palette-block.scratch-control::before, .creator-palette-block.scratch-control::after { left: 23px; }.creator-palette-block.scratch-motion { --block-fill: color-mix(in srgb, var(--primary) 36%, var(--surface)); --block-border: color-mix(in srgb, var(--primary) 68%, var(--surface)); }.creator-palette-block.scratch-coral { --block-fill: color-mix(in srgb, var(--secondary) 36%, var(--surface)); --block-border: color-mix(in srgb, var(--secondary) 68%, var(--surface)); }.creator-palette-block.scratch-amber { --block-fill: color-mix(in srgb, var(--secondary) 36%, var(--surface)); --block-border: color-mix(in srgb, var(--secondary) 68%, var(--surface)); }.creator-palette-block.scratch-sensing { --block-fill: color-mix(in srgb, var(--primary) 36%, var(--surface)); --block-border: color-mix(in srgb, var(--primary) 68%, var(--surface)); }.creator-palette-block.scratch-action { --block-fill: color-mix(in srgb, var(--primary) 36%, var(--surface)); --block-border: color-mix(in srgb, var(--primary) 68%, var(--surface)); }.creator-palette-block:hover { z-index: 3; box-shadow: 0 8px 16px color-mix(in srgb, var(--text) 14%, transparent); transform: translateY(-2px); }.palette-block-heading { display: flex; min-height: 43px; align-items: center; gap: 7px; padding: 7px 9px; }.palette-block-heading > svg { flex: 0 0 auto; opacity: .8; }.palette-block-heading strong { font-size: 13px; line-height: 1.3; }.creator-palette-block small { padding: 2px 9px 8px; font-size: 10px; opacity: .9; }.palette-control-slot { display: grid; min-height: 36px; place-items: center; margin-right: 6px; border-left: 9px solid color-mix(in srgb, var(--secondary) 30%, transparent); border-radius: 0 7px 0 0; color: var(--secondary-ink); background: var(--surface); font-size: 10px; text-shadow: none; }.palette-control-foot { height: 12px; margin-right: 6px; border-left: 9px solid color-mix(in srgb, var(--secondary) 30%, transparent); border-bottom: 6px solid color-mix(in srgb, var(--secondary) 30%, transparent); border-radius: 0 0 0 6px; }
.toolbox-section > p { margin: 5px 0 12px; }.toolbox-options { display: grid; max-height: 310px; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; overflow: auto; }.toolbox-option { display: flex; min-width: 0; align-items: flex-start; gap: 7px; padding: 8px; border: 1px solid var(--line); border-radius: 8px; color: color-mix(in srgb, var(--text) 70%, transparent); background: var(--surface); font-size: 11px; line-height: 1.35; cursor: pointer; }.toolbox-option.selected { border-color: var(--line); color: var(--primary-ink); background: var(--surface); }.toolbox-option input { flex: 0 0 auto; margin: 1px 0 0; accent-color: var(--primary); }.toolbox-option span { overflow-wrap: anywhere; }
.solution-section { margin-top: 16px; }.solution-heading { margin-bottom: 12px; }.solution-heading span { color: color-mix(in srgb, var(--text) 70%, transparent); font-size: 11px; }.solution-dropzone { display: flex; min-height: 190px; flex-direction: column; align-items: flex-start; padding: 15px; border: 2px dashed var(--line); border-radius: 12px; background: var(--surface); }.solution-dropzone.dropzone-active { border-color: color-mix(in srgb, var(--primary) 30%, transparent); background: var(--surface); }.solution-stack { display: flex; width: 100%; flex-direction: column; align-items: flex-start; gap: 0; }.drop-end-marker { align-self: flex-start; margin-top: 10px; padding: 7px 10px; border: 1px dashed var(--line); border-radius: 8px; color: color-mix(in srgb, var(--text) 70%, transparent); font-size: 11px; }.drop-placeholder { display: flex; width: 100%; min-height: 155px; flex-direction: column; align-items: center; justify-content: center; gap: 8px; color: color-mix(in srgb, var(--text) 70%, transparent); text-align: center; }.drop-placeholder-icon { display: grid; width: 35px; height: 35px; place-items: center; border-radius: 10px; color: var(--primary-ink); background: var(--surface); font-size: 22px; }.drop-placeholder strong { color: color-mix(in srgb, var(--text) 70%, transparent); font-size: 14px; }.drop-placeholder small { font-size: 12px; }
.creator-error { margin: 0; padding: 12px 14px; border: 1px solid var(--line); border-radius: 10px; color: var(--text); background: var(--surface); font-size: 13px; }.creator-footer { display: flex; justify-content: space-between; gap: 12px; padding-top: 4px; }.creator-footer .publish-button { justify-self: auto; }
@media (max-width: 760px) { .creator-content { padding-top: 25px; }.creator-heading { align-items: flex-start; flex-direction: column; }.metadata-grid, .question-fields, .builder-columns { grid-template-columns: minmax(0, 1fr); }.field-wide { grid-column: auto; }.question-heading { flex-wrap: wrap; }.count-control { margin-left: 55px; }.creator-topbar { grid-template-columns: 1fr auto; }.creator-brand { display: none; }.creator-topbar .publish-button { grid-column: 2; grid-row: 1; }.creator-topbar .back-button { grid-column: 1; grid-row: 1; }.toolbox-options { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (max-width: 480px) { .creator-topbar { height: 60px; padding: 0 12px; }.creator-topbar .back-button, .creator-topbar .publish-button { min-height: 38px; padding: 0 9px; font-size: 12px; }.creator-content { width: calc(100% - 24px); }.creator-card { padding: 16px; }.creator-footer { flex-direction: column-reverse; }.creator-footer > button { width: 100%; }.count-control { width: 130px; }.builder-heading { align-items: flex-start; flex-direction: column; }.creator-palette-block { min-width: 130px; } }
</style>