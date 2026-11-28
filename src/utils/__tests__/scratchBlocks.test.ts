import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  flattenBlocks,
  findLastOpenControl,
  insertBlockAtPath,
  moveBlockAtPath,
  removeBlockAtPath,
  reorderBlockAtPath,
  type ScratchBlockNode,
} from '../scratchBlocks.ts'

function block(id: string, shape: ScratchBlockNode['shape'] = 'motion', children: ScratchBlockNode[] = []): ScratchBlockNode {
  return { id, label: id, hint: id, color: 'blue', shape, children }
}

test('flattens nested blocks in top-to-bottom execution order', () => {
  const script = [block('start', 'hat'), block('repeat', 'control', [block('move'), block('if', 'control', [block('turn')])]), block('wait', 'amber')]
  assert.deepEqual(flattenBlocks(script).map(({ id }) => id), ['start', 'repeat', 'move', 'if', 'turn', 'wait'])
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