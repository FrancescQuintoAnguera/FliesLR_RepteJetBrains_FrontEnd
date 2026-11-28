export type ScratchBlockShape = 'hat' | 'control' | 'motion' | 'coral' | 'amber' | 'sensing' | 'action'
export type ScratchBlockNode = { id: string; label: string; hint: string; color: string; shape: ScratchBlockShape; children: ScratchBlockNode[] }

export function flattenBlocks(blocks: ScratchBlockNode[]): ScratchBlockNode[] {
  return blocks.flatMap((block) => [block, ...flattenBlocks(block.children)])
}

export function cloneBlocks(blocks: ScratchBlockNode[]): ScratchBlockNode[] {
  return blocks.map((block) => ({ ...block, children: cloneBlocks(block.children) }))
}

export function getBlockAtPath(blocks: ScratchBlockNode[], path: number[]): ScratchBlockNode | null {
  let current = blocks
  let block: ScratchBlockNode | undefined
  for (const index of path) {
    block = current[index]
    if (!block) return null
    current = block.children
  }
  return block ?? null
}

export function getChildrenAtPath(blocks: ScratchBlockNode[], path: number[]): ScratchBlockNode[] | null {
  let current = blocks
  for (const index of path) {
    const block = current[index]
    if (!block || block.shape !== 'control') return null
    current = block.children
  }
  return current
}

function isPathPrefix(prefix: number[], path: number[]): boolean {
  return prefix.length <= path.length && prefix.every((index, position) => path[position] === index)
}

export function findLastOpenControl(blocks: ScratchBlockNode[], path: number[] = []): number[] | null {
  for (let index = blocks.length - 1; index >= 0; index -= 1) {
    const block = blocks[index]!
    const blockPath = [...path, index]
    if (block.shape === 'control') return findLastOpenControl(block.children, blockPath) ?? blockPath
    const nestedPath = findLastOpenControl(block.children, blockPath)
    if (nestedPath) return nestedPath
  }
  return null
}

export function insertBlockAtPath(blocks: ScratchBlockNode[], parentPath: number[], position: number, block: ScratchBlockNode): ScratchBlockNode[] | null {
  const next = cloneBlocks(blocks)
  const destination = getChildrenAtPath(next, parentPath)
  if (!destination) return null
  const index = Math.max(0, Math.min(position, destination.length))
  destination.splice(index, 0, { ...block, children: cloneBlocks(block.children) })
  return next
}

export function moveBlockAtPath(blocks: ScratchBlockNode[], sourcePath: number[], targetParentPath: number[], targetPosition: number): ScratchBlockNode[] | null {
  if (!sourcePath.length || isPathPrefix(sourcePath, targetParentPath)) return null
  const next = cloneBlocks(blocks)
  const movingBlock = getBlockAtPath(next, sourcePath)
  const sourceParentPath = sourcePath.slice(0, -1)
  const sourceIndex = sourcePath[sourcePath.length - 1]
  if (!movingBlock || sourceIndex === undefined) return null
  const source = getChildrenAtPath(next, sourceParentPath)
  if (!source) return null
  source.splice(sourceIndex, 1)

  const destinationPath = [...targetParentPath]
  let insertionIndex = targetPosition
  if (isPathPrefix(sourceParentPath, destinationPath) && destinationPath.length > sourceParentPath.length) {
    const shiftedIndex = destinationPath[sourceParentPath.length]!
    if (sourceIndex < shiftedIndex) destinationPath[sourceParentPath.length] = shiftedIndex - 1
  }
  const sameList = sourceParentPath.length === destinationPath.length
    && sourceParentPath.every((index, position) => destinationPath[position] === index)
  if (sameList && sourceIndex < insertionIndex) insertionIndex -= 1

  const destination = getChildrenAtPath(next, destinationPath)
  if (!destination) return null
  destination.splice(Math.max(0, Math.min(insertionIndex, destination.length)), 0, movingBlock)
  return next
}

export function removeBlockAtPath(blocks: ScratchBlockNode[], path: number[]): ScratchBlockNode[] | null {
  if (!path.length) return null
  const next = cloneBlocks(blocks)
  const parent = getChildrenAtPath(next, path.slice(0, -1))
  const index = path[path.length - 1]
  if (!parent || index === undefined || !parent[index]) return null
  parent.splice(index, 1)
  return next
}

export function reorderBlockAtPath(blocks: ScratchBlockNode[], path: number[], direction: number): ScratchBlockNode[] | null {
  if (!path.length || ![-1, 1].includes(direction)) return null
  const next = cloneBlocks(blocks)
  const parent = getChildrenAtPath(next, path.slice(0, -1))
  const index = path[path.length - 1]
  const targetIndex = index === undefined ? -1 : index + direction
  if (!parent || index === undefined || targetIndex < 0 || targetIndex >= parent.length) return null
  const [block] = parent.splice(index, 1)
  if (block) parent.splice(targetIndex, 0, block)
  return next
}