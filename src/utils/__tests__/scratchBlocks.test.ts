import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  flattenBlocks,
  flattenBlockTokens,
  createScratchBlockNode,
  createScratchBlockRepresentation,
  findLastOpenControl,
  getScratchBlockShape,
  insertBlockAtPath,
  moveBlockAtPath,
  parseScratchBlockAnswer,
  removeBlockAtPath,
  reorderBlockAtPath,
  type ScratchBlockNode,
} from '../scratchBlocks'

function block(id: string, shape: ScratchBlockNode['shape'] = 'motion', children: ScratchBlockNode[] = []): ScratchBlockNode {
  return { id, label: id, hint: id, color: 'blue', shape, children }
}

test('flattens nested blocks in top-to-bottom execution order', () => {
  const script = [block('start', 'hat'), block('repeat', 'control', [block('move'), block('if', 'control', [block('turn')])]), block('wait', 'amber')]
  assert.deepEqual(flattenBlocks(script).map(({ id }) => id), ['start', 'repeat', 'move', 'if', 'turn', 'wait'])
})

test('preserves canonical palette tokens while flattening teacher-built nested solutions', () => {
  const script = [
    createScratchBlockNode('start', 'start-instance'),
    createScratchBlockNode('repeat', 'repeat-instance'),
  ]
  const nested = insertBlockAtPath(script, [1], 0, createScratchBlockNode('obstacle', 'obstacle-instance'))
  assert.ok(nested)
  const withChild = insertBlockAtPath(nested, [1, 0], 0, createScratchBlockNode('turn', 'turn-instance'))
  assert.ok(withChild)

  assert.deepEqual(flattenBlockTokens(withChild), ['start', 'repeat', 'obstacle', 'turn'])
  assert.deepEqual(flattenBlocks(withChild).map(({ id }) => id), ['start-instance', 'repeat-instance', 'obstacle-instance', 'turn-instance'])
})

test('inserts a palette block into a C-block child stack', () => {
  const script = [block('start', 'hat'), block('repeat', 'control')]
  const next = insertBlockAtPath(script, [1], 0, block('move'))
  assert.ok(next)
  assert.deepEqual(flattenBlocks(next).map(({ id }) => id), ['start', 'repeat', 'move'])
  assert.equal(script[1]?.children.length, 0)
})

test('finds the deepest open C-block for click-to-add', () => {
  const script = [block('start', 'hat'), block('repeat', 'control', [block('move'), block('if', 'control')])]
  assert.deepEqual(findLastOpenControl(script), [1, 1])
})

test('moves a top-level block into a later control block after its index shifts', () => {
  const script = [block('start', 'hat'), block('wait', 'amber'), block('repeat', 'control')]
  const next = moveBlockAtPath(script, [1], [2], 0)
  assert.ok(next)
  assert.deepEqual(flattenBlocks(next).map(({ id }) => id), ['start', 'repeat', 'wait'])
})

test('reorders siblings and removes a complete nested block subtree', () => {
  const script = [block('start', 'hat'), block('repeat', 'control', [block('move'), block('turn')])]
  const reordered = reorderBlockAtPath(script, [1, 1], -1)
  assert.ok(reordered)
  assert.deepEqual(flattenBlocks(reordered).map(({ id }) => id), ['start', 'repeat', 'turn', 'move'])
  const removed = removeBlockAtPath(reordered, [1])
  assert.ok(removed)
  assert.deepEqual(flattenBlocks(removed).map(({ id }) => id), ['start'])
})

test('rejects dropping a block into itself without mutating the source script', () => {
  const script = [block('repeat', 'control', [block('move')])]
  assert.equal(moveBlockAtPath(script, [0], [0], 1), null)
  assert.deepEqual(flattenBlocks(script).map(({ id }) => id), ['repeat', 'move'])
})

test('parses API block types and connection ports into nested Scratch blocks', () => {
  const parsed = parseScratchBlockAnswer({
    nodes: [
      { id: 'start-1', type: 'event_whenflagclicked', fields: {} },
      { id: 'repeat-1', type: 'controls_repeat_ext', fields: { TIMES: 3 } },
      { id: 'obstacle-1', type: 'obstacle', fields: {} },
      { id: 'turn-1', type: 'turn', fields: {} },
      { id: 'move-1', type: 'move', fields: {} },
      { id: 'wait-1', type: 'wait', fields: {} },
    ],
    connections: [
      { source: 'start-1', target: 'repeat-1', source_port: 'next', target_port: 'previous' },
      { source: 'repeat-1', target: 'obstacle-1', source_port: 'SUBSTACK', target_port: 'previous' },
      { source: 'obstacle-1', target: 'turn-1', source_port: 'SUBSTACK', target_port: 'previous' },
      { source: 'turn-1', target: 'move-1', source_port: 'next', target_port: 'previous' },
      { source: 'repeat-1', target: 'wait-1', source_port: 'next', target_port: 'previous' },
    ],
  })

  assert.deepEqual(flattenBlocks(parsed).map(({ id }) => id), ['start-1', 'repeat-1', 'obstacle-1', 'turn-1', 'move-1', 'wait-1'])
  assert.equal(parsed[0]?.label, 'Al iniciar')
  assert.equal(parsed[1]?.label, 'Repetir 3 veces')
  assert.equal(parsed[1]?.children[0]?.children[0]?.shape, 'motion')
})

test('parses token strings and retains custom blocks as fallback pills', () => {
  const parsed = parseScratchBlockAnswer('Al iniciar → Repetir 5 veces → token_personalizado')

  assert.deepEqual(parsed.map(({ label }) => label), ['Al iniciar', 'Repetir 5 veces', 'token personalizado'])
  assert.equal(parsed[2]?.customToken, true)
  assert.equal(getScratchBlockShape('obstacle'), 'control')
})

test('preserves nested children and custom fields from block arrays', () => {
  const parsed = parseScratchBlockAnswer([
    { id: 'repeat-1', type: 'repeat', fields: { TIMES: 2 }, children: ['move'] },
  ])

  assert.equal(parsed[0]?.label, 'Repetir 2 veces')
  assert.equal(parsed[0]?.children[0]?.label, 'Avanzar 1 paso')
})

test('round-trips submitted nested control blocks without moving them outside their containers', () => {
  const script = [
    block('start', 'hat'),
    block('repeat', 'control', [
      block('check', 'sensing'),
      block('dry', 'control', [block('water', 'action')]),
      block('wait', 'amber'),
    ]),
    block('show', 'coral'),
  ]

  const parsed = parseScratchBlockAnswer(createScratchBlockRepresentation(script))

  assert.deepEqual(parsed.map(({ label }) => label), ['Al iniciar', 'Repetir 5 veces', 'Mostrar los puntos'])
  assert.deepEqual(parsed[1]?.children.map(({ label }) => label), ['Leer la humedad', 'Si la planta está seca', 'Esperar 1 segundo'])
  assert.deepEqual(parsed[1]?.children[1]?.children.map(({ label }) => label), ['Regar la planta'])
})