<script setup lang="ts">
import { ref } from 'vue'
import { ArrowDown, ArrowUp, GripVertical, X } from 'lucide-vue-next'
import type { ScratchBlockNode } from '../utils/scratchBlocks'

const props = defineProps<{
  block: ScratchBlockNode
  path: number[]
  parentPath: number[]
  index: number
  siblingCount: number
  locked: boolean
}>()

const emit = defineEmits<{
  dragStart: [event: DragEvent, path: number[]]
  dragEnd: []
  dropAt: [event: DragEvent, parentPath: number[], position: number]
  reorder: [path: number[], direction: number]
  remove: [path: number[]]
}>()

const activeSnap = ref<'before' | 'after' | 'inside' | null>(null)

function setSnap(event: DragEvent) {
  event.preventDefault()
  const element = event.currentTarget as HTMLElement
  activeSnap.value = event.clientY < element.getBoundingClientRect().top + element.offsetHeight / 2 ? 'before' : 'after'
}

function dropAt(event: DragEvent, position: number) {
  activeSnap.value = null
  emit('dropAt', event, props.parentPath, position)
}

function dropInside(event: DragEvent) {
  activeSnap.value = null
  emit('dropAt', event, props.path, props.block.children.length)
}

function dropOnBlock(event: DragEvent) {
  const element = event.currentTarget as HTMLElement
  const position = event.clientY < element.getBoundingClientRect().top + element.offsetHeight / 2 ? 'before' : 'after'
  dropAt(event, props.index + (position === 'after' ? 1 : 0))
}

function relayDropAt(event: DragEvent, parentPath: number[], position: number) {
  emit('dropAt', event, parentPath, position)
}

function relayDragStart(event: DragEvent, path: number[]) {
  emit('dragStart', event, path)
}

function relayReorder(path: number[], direction: number) {
  emit('reorder', path, direction)
}

function relayRemove(path: number[]) {
  emit('remove', path)
}
</script>

<template>
  <div class="scratch-script-entry">
    <div
      class="scratch-snap-marker"
      :class="{ 'is-active': activeSnap === 'before' }"
      aria-hidden="true"
      @dragover.stop.prevent="activeSnap = 'before'"
      @dragleave="activeSnap = null"
      @drop.stop="dropAt($event, index)"
    ></div>
    <div
      :class="['scratch-block-assembly', `scratch-${block.shape}`, { 'is-locked': locked }]"
      :draggable="!locked"
      @dragstart="emit('dragStart', $event, path)"
      @dragend="emit('dragEnd')"
      @dragover.prevent="setSnap"
      @drop.stop="dropOnBlock"
    >
      <template v-if="block.shape === 'control'">
        <div class="scratch-block-heading">
          <GripVertical :size="18" />
          <strong>{{ block.label }}</strong>
          <div class="scratch-block-controls" draggable="false">
            <button type="button" aria-label="Mover arriba" :disabled="locked || index === 0" @click.stop="emit('reorder', path, -1)"><ArrowUp :size="15" /></button>
            <button type="button" aria-label="Mover abajo" :disabled="locked || index === siblingCount - 1" @click.stop="emit('reorder', path, 1)"><ArrowDown :size="15" /></button>
            <button type="button" :aria-label="`Quitar ${block.label}`" :disabled="locked" @click.stop="emit('remove', path)"><X :size="15" /></button>
          </div>
        </div>
        <div
          class="scratch-control-slot"
          :class="{ 'is-active': activeSnap === 'inside' }"
          @dragover.stop.prevent="activeSnap = 'inside'"
          @dragleave="activeSnap = null"
          @drop.stop="dropInside"
        >
          <span v-if="!block.children.length" class="scratch-slot-hint">Arrastra bloques aquí dentro</span>
          <ScratchScriptBlock
            v-for="(child, childIndex) in block.children"
            :key="child.id"
            :block="child"
            :path="[...path, childIndex]"
            :parent-path="path"
            :index="childIndex"
            :sibling-count="block.children.length"
            :locked="locked"
            @drag-start="relayDragStart"
            @drag-end="emit('dragEnd')"
            @drop-at="relayDropAt"
            @reorder="relayReorder"
            @remove="relayRemove"
          />
          <div
            class="scratch-inner-end"
            :class="{ 'is-active': activeSnap === 'inside' }"
            @dragover.stop.prevent="activeSnap = 'inside'"
            @dragleave="activeSnap = null"
            @drop.stop="dropInside"
          >
            <span>Soltar dentro del bloque</span>
          </div>
        </div>
        <div class="scratch-control-foot"><span></span></div>
      </template>
      <template v-else>
        <div class="scratch-block-heading">
          <GripVertical :size="18" />
          <strong>{{ block.label }}</strong>
          <div class="scratch-block-controls" draggable="false">
            <button type="button" aria-label="Mover arriba" :disabled="locked || index === 0" @click.stop="emit('reorder', path, -1)"><ArrowUp :size="15" /></button>
            <button type="button" aria-label="Mover abajo" :disabled="locked || index === siblingCount - 1" @click.stop="emit('reorder', path, 1)"><ArrowDown :size="15" /></button>
            <button type="button" :aria-label="`Quitar ${block.label}`" :disabled="locked" @click.stop="emit('remove', path)"><X :size="15" /></button>
          </div>
        </div>
      </template>
    </div>
    <div
      class="scratch-snap-marker scratch-snap-after"
      :class="{ 'is-active': activeSnap === 'after' }"
      aria-hidden="true"
      @dragover.stop.prevent="activeSnap = 'after'"
      @dragleave="activeSnap = null"
      @drop.stop="dropAt($event, index + 1)"
    ></div>
  </div>
</template>

<style scoped>
.scratch-script-entry { position: relative; z-index: 1; width: min(100%, 410px); }
.scratch-script-entry + .scratch-script-entry { margin-top: -2px; }
.scratch-block-assembly { --block-fill: #4c97ff; --block-border: #3373cc; position: relative; z-index: 1; width: 100%; max-width: 100%; border: 2px solid var(--block-border); border-bottom-width: 3px; border-radius: 8px; color: #fff; background: var(--block-fill); box-shadow: 0 2px 0 #0f172a18; cursor: grab; text-shadow: 0 1px 1px rgba(0, 0, 0, .2); }
.scratch-block-assembly:active { cursor: grabbing; }
.scratch-block-assembly::before, .scratch-block-assembly::after { position: absolute; z-index: 2; left: 28px; width: 24px; height: 9px; content: ""; border: 2px solid var(--block-border); background: var(--block-fill); pointer-events: none; }
.scratch-block-assembly::before { top: -8px; border-bottom: 0; border-radius: 7px 7px 0 0; }
.scratch-block-assembly::after { bottom: -8px; border-top: 0; border-radius: 0 0 7px 7px; }
.scratch-block-assembly.scratch-hat { border-radius: 20px 20px 6px 6px; }
.scratch-block-assembly.scratch-hat::before { display: none; }
.scratch-block-assembly.scratch-hat .scratch-block-heading { min-height: 48px; padding-left: 18px; border-radius: 18px 18px 4px 4px; }
.scratch-block-assembly.scratch-control { --block-fill: #ff8c1a; --block-border: #db6e00; overflow: visible; border-left: 16px solid #ff8c1a; border-radius: 8px; }
.scratch-block-assembly.scratch-control::before { left: 24px; }
.scratch-block-assembly.scratch-control::after { left: 24px; }
.scratch-block-assembly.scratch-motion { --block-fill: #4c97ff; --block-border: #3373cc; }
.scratch-block-assembly.scratch-coral { --block-fill: #ff661a; --block-border: #cc4b00; }
.scratch-block-assembly.scratch-amber { --block-fill: #ffbf00; --block-border: #cc9900; }
.scratch-block-assembly.scratch-sensing { --block-fill: #0f9fbd; --block-border: #087c99; }
.scratch-block-assembly.scratch-action { --block-fill: #21a884; --block-border: #148467; }
.scratch-block-heading { position: relative; display: flex; min-height: 48px; align-items: center; gap: 9px; padding: 8px 10px 8px 13px; }
.scratch-block-heading > svg { flex: 0 0 auto; opacity: .8; }
.scratch-block-heading > strong { min-width: 0; flex: 1; font-size: 15.5px; font-weight: 750; line-height: 1.3; overflow-wrap: anywhere; }
.scratch-block-controls { display: flex; flex: 0 0 auto; gap: 2px; opacity: 0; transition: opacity .15s ease; }
.scratch-block-assembly:hover .scratch-block-controls, .scratch-block-assembly:focus-within .scratch-block-controls { opacity: 1; }
.scratch-block-controls button { display: grid; width: 26px; height: 26px; place-items: center; padding: 0; border: 1px solid #ffffff72; border-radius: 7px; color: #fff; background: #0000001b; cursor: pointer; }
.scratch-block-controls button:hover:not(:disabled) { background: #00000036; }
.scratch-block-controls button:disabled { opacity: .45; cursor: not-allowed; }
.scratch-control-slot { position: relative; display: flex; min-height: 60px; flex-direction: column; align-items: flex-start; gap: 0; margin: 0 7px 0 0; padding: 10px 10px 8px; border-left: 10px solid #ff8c1a; border-radius: 0 9px 0 0; background: #fff5e8; text-shadow: none; }
.scratch-slot-hint { display: grid; min-height: 42px; align-self: stretch; place-items: center; padding: 8px; border: 1px dashed #efad68; border-radius: 7px; color: #a45b11; font-size: 13px; font-weight: 650; text-align: center; }
.scratch-control-slot.is-active { background: #fff0d9; box-shadow: inset 0 0 0 2px #ffc36f; }
.scratch-control-foot { position: relative; height: 17px; margin-right: 7px; border-left: 10px solid #ff8c1a; border-bottom: 7px solid #ff8c1a; border-radius: 0 0 0 7px; }
.scratch-control-foot > span { position: absolute; right: 0; bottom: -7px; width: 48%; height: 7px; border-radius: 0 0 6px 0; background: #ff8c1a; }
.scratch-snap-marker { position: relative; z-index: 4; height: 0; margin: 0; border-top: 0 solid #a5b4fc; transition: height .12s ease, box-shadow .12s ease; }
.scratch-snap-marker.is-active { height: 6px; margin: 0 0 -4px; border: 0; border-radius: 99px; background: #a5b4fc; box-shadow: 0 0 0 3px #818cf866, 0 0 15px #6366f1; }
.scratch-snap-after.is-active { margin: -4px 0 0; }
.scratch-inner-end { position: relative; z-index: 3; display: grid; min-height: 8px; place-items: center; align-self: stretch; color: transparent; font-size: 0; }
.scratch-inner-end.is-active { min-height: 6px; border-radius: 99px; background: #818cf8; box-shadow: 0 0 0 3px #818cf866, 0 0 12px #6366f1; }
.scratch-block-assembly.is-locked { cursor: default; }

@media (max-width: 680px) {
  .scratch-script-entry { width: 100%; }
  .scratch-block-heading { min-height: 44px; gap: 6px; padding: 7px 7px 7px 10px; }
  .scratch-block-heading > strong { font-size: 14px; }
  .scratch-block-controls { opacity: 1; }
  .scratch-block-controls button { width: 24px; height: 24px; }
}
</style>