export type ScratchBlockShape = 'hat' | 'control' | 'motion' | 'coral' | 'amber' | 'sensing' | 'action'
export type ScratchBlockNode = { id: string; token?: string; label: string; hint: string; color: string; shape: ScratchBlockShape; children: ScratchBlockNode[]; customToken?: boolean }

type ScratchTokenDefinition = { label: string; hint: string; shape: ScratchBlockShape }
type RepresentationNode = { id: string; type: string; fields: Record<string, unknown>; source: Record<string, unknown> }
type RepresentationConnection = { source: string; target: string; sourcePort: string; targetPort: string }

const scratchTokenDefinitions: Record<string, ScratchTokenDefinition> = {
  start: { label: 'Al iniciar', hint: 'Punto de partida', shape: 'hat' },
  repeat: { label: 'Repetir 5 veces', hint: 'Un bucle con límite', shape: 'control' },
  obstacle: { label: 'Si hay obstáculo', hint: 'Una condición', shape: 'control' },
  turn: { label: 'Girar a la derecha', hint: 'Cambiar de dirección', shape: 'motion' },
  move: { label: 'Avanzar 1 paso', hint: 'Movimiento', shape: 'motion' },
  set: { label: 'Poner puntos a 2', hint: 'Valor inicial', shape: 'coral' },
  add: { label: 'Sumar 2 puntos', hint: 'Actualizar el valor', shape: 'coral' },
  show: { label: 'Mostrar los puntos', hint: 'Enseñar el resultado', shape: 'coral' },
  check: { label: 'Leer la humedad', hint: 'Observar un dato', shape: 'sensing' },
  dry: { label: 'Si la planta está seca', hint: 'Una condición', shape: 'control' },
  water: { label: 'Regar la planta', hint: 'Acción del sistema', shape: 'action' },
  wait: { label: 'Esperar 1 segundo', hint: 'Pausa', shape: 'amber' },
  point: { label: 'Sumar punto', hint: 'Actualizar el marcador', shape: 'coral' },
  jump: { label: 'Saltar la roca', hint: 'Evitar un obstáculo', shape: 'action' },
  condition: { label: 'Si se cumple la condición', hint: 'Una condición', shape: 'control' },
}

export const scratchBlockPalette = Object.entries(scratchTokenDefinitions).map(([id, definition]) => ({
  id,
  ...definition,
  color: definition.shape,
}))

const scratchTokenAliases: Record<string, string> = {
  al_iniciar: 'start',
  repetir_5_veces: 'repeat',
  si_hay_obstaculo: 'obstacle',
  girar_a_la_derecha: 'turn',
  avanzar_1_paso: 'move',
  poner_puntos_a_2: 'set',
  sumar_2_puntos: 'add',
  mostrar_los_puntos: 'show',
  leer_la_humedad: 'check',
  si_la_planta_esta_seca: 'dry',
  regar_la_planta: 'water',
  esperar_1_segundo: 'wait',
  sumar_punto: 'point',
  saltar_la_roca: 'jump',
  event_whenflagclicked: 'start',
  event_whenkeypressed: 'start',
  controls_repeat: 'repeat',
  controls_repeat_ext: 'repeat',
  controls_if: 'condition',
  motion_turnright: 'turn',
  motion_turnleft: 'turn',
  motion_movesteps: 'move',
  variables_set: 'set',
  operator_add: 'add',
  looks_show: 'show',
  controls_wait: 'wait',
  sensing_obstacle: 'obstacle',
}

function normalizedToken(token: string): string {
  return token.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[\s-]+/g, '_')
}

function canonicalScratchToken(token: string): string {
  const normalized = normalizedToken(token)
  return scratchTokenAliases[normalized] ?? normalized
}

export function getScratchBlockShape(blockId: string): ScratchBlockShape {
  return scratchTokenDefinitions[canonicalScratchToken(blockId)]?.shape ?? 'action'
}

export function createScratchBlockRepresentation(blocks: ScratchBlockNode[]) {
  const nodes: { id: string; type: string; fields: Record<string, unknown> }[] = []
  const connections: { id: string; source: string; target: string; source_port: string; target_port: string }[] = []
  let nodeIndex = 0
  let connectionIndex = 0

  const appendStack = (stack: ScratchBlockNode[]): string | null => {
    let firstNodeId: string | null = null
    let previousNodeId: string | null = null

    for (const block of stack) {
      const nodeId = `block-${++nodeIndex}`
      nodes.push({ id: nodeId, type: block.token ?? block.id, fields: {} })
      firstNodeId ??= nodeId

      if (previousNodeId) {
        connections.push({
          id: `connection-${++connectionIndex}`,
          source: previousNodeId,
          target: nodeId,
          source_port: 'next',
          target_port: 'previous',
        })
      }

      if (block.children.length) {
        const firstChildId = appendStack(block.children)
        if (firstChildId) {
          connections.push({
            id: `connection-${++connectionIndex}`,
            source: nodeId,
            target: firstChildId,
            source_port: 'SUBSTACK',
            target_port: 'previous',
          })
        }
      }

      previousNodeId = nodeId
    }

    return firstNodeId
  }

  appendStack(blocks)
  return { version: '1', nodes, connections }
}

function readField(fields: Record<string, unknown>, ...keys: string[]): string | null {
  for (const key of keys) {
    const value = fields[key]
    if (value !== null && value !== undefined && String(value).trim()) return String(value).trim()
  }
  return null
}

function makeScratchBlock(token: string, id: string, fields: Record<string, unknown> = {}, children: ScratchBlockNode[] = []): ScratchBlockNode {
  const canonical = canonicalScratchToken(token)
  const definition = scratchTokenDefinitions[canonical]
  let label = definition?.label ?? token.trim().replace(/[_-]+/g, ' ')

  if (canonical === 'repeat') {
    const count = readField(fields, 'TIMES', 'COUNT', 'REPEAT_COUNT', 'NUM')
    if (count) label = `Repetir ${count} veces`
  } else if (canonical === 'move') {
    const steps = readField(fields, 'STEPS', 'NUM', 'DISTANCE')
    if (steps) label = `Avanzar ${steps} ${steps === '1' ? 'paso' : 'pasos'}`
  } else if (canonical === 'wait') {
    const seconds = readField(fields, 'SECS', 'SECONDS', 'TIME')
    if (seconds) label = `Esperar ${seconds} ${seconds === '1' ? 'segundo' : 'segundos'}`
  } else if (canonical === 'set') {
    const value = readField(fields, 'VALUE', 'NUM', 'NUMBER')
    if (value) label = `Poner puntos a ${value}`
  } else if (canonical === 'add') {
    const amount = readField(fields, 'VALUE', 'NUM', 'AMOUNT')
    const first = readField(fields, 'NUM1')
    const second = readField(fields, 'NUM2')
    if (amount) label = `Sumar ${amount} puntos`
    else if (first && second) label = `Sumar ${first} + ${second}`
  }

  return {
    id,
    token: canonical,
    label: label || 'Bloque personalizado',
    hint: definition?.hint ?? 'Bloque personalizado enviado por el alumno',
    color: definition?.shape ?? 'action',
    shape: definition?.shape ?? 'action',
    children,
    ...(!definition ? { customToken: true } : {}),
  }
}

export function createScratchBlockNode(token: string, id: string): ScratchBlockNode {
  return makeScratchBlock(token, id)
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null
}

function asString(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null
}

function parseTokenSequence(tokens: string[]): ScratchBlockNode[] {
  return tokens.map((token, index) => makeScratchBlock(token, `${normalizedToken(token) || 'block'}-${index + 1}`))
}

function parseRepresentationNodes(value: Record<string, unknown>): ScratchBlockNode[] {
  if (!Array.isArray(value.nodes)) return []

  const nodes: RepresentationNode[] = value.nodes.flatMap((entry, index) => {
    const record = asRecord(entry)
    const type = asString(record?.type)
    if (!record || !type) return []
    const fields = asRecord(record.fields) ?? {}
    return [{ id: asString(record.id) ?? `${normalizedToken(type) || 'block'}-${index + 1}`, type, fields, source: record }]
  })
  if (!nodes.length) return []

  const nodeById = new Map(nodes.map((node) => [node.id, node]))
  const connections: RepresentationConnection[] = Array.isArray(value.connections)
    ? value.connections.flatMap((entry) => {
      const record = asRecord(entry)
      const source = asString(record?.source)
      const target = asString(record?.target)
      if (!source || !target || !nodeById.has(source) || !nodeById.has(target)) return []
      return [{ source, target, sourcePort: asString(record?.source_port) ?? '', targetPort: asString(record?.target_port) ?? '' }]
    })
    : []
  const nextBySource = new Map<string, string>()
  const childrenBySource = new Map<string, string[]>()
  const incomingNext = new Set<string>()
  const connectionChildren = new Set<string>()

  for (const connection of connections) {
    const sourcePort = normalizedToken(connection.sourcePort)
    const targetPort = normalizedToken(connection.targetPort)
    const isNextConnection = sourcePort
      ? sourcePort === 'next' || sourcePort === 'next_statement'
      : targetPort
        ? targetPort === 'previous' || targetPort === 'prev'
        : true
    if (isNextConnection) {
      if (!nextBySource.has(connection.source)) nextBySource.set(connection.source, connection.target)
      incomingNext.add(connection.target)
    } else if (getScratchBlockShape(nodeById.get(connection.source)!.type) === 'control') {
      const children = childrenBySource.get(connection.source) ?? []
      children.push(connection.target)
      childrenBySource.set(connection.source, children)
      connectionChildren.add(connection.target)
    }
  }

  const visited = new Set<string>()
  const buildChain = (firstIds: string[]): ScratchBlockNode[] => {
    const result: ScratchBlockNode[] = []
    for (const firstId of firstIds) {
      let currentId: string | undefined = firstId
      while (currentId && !visited.has(currentId)) {
        const node = nodeById.get(currentId)
        if (!node) break
        visited.add(currentId)
        const childIds = childrenBySource.get(currentId) ?? []
        const nestedChildren = buildChain(childIds)
        const explicitChildren = Array.isArray(node.source.children)
          ? node.source.children.flatMap((child, index) => {
            if (typeof child === 'string') return parseTokenSequence([child]).map((block) => ({ ...block, id: `${currentId}-child-${index + 1}` }))
            const childRecord = asRecord(child)
            const childType = asString(childRecord?.type)
            if (!childRecord || !childType) return []
            const childFields = asRecord(childRecord.fields) ?? {}
            return [makeScratchBlock(childType, asString(childRecord.id) ?? `${currentId}-child-${index + 1}`, childFields)]
          })
          : []
        const nestedIds = new Set(nestedChildren.map((child) => child.id))
        const children = [...nestedChildren, ...explicitChildren.filter((child) => !nestedIds.has(child.id))]
        result.push(makeScratchBlock(node.type, node.id, node.fields, children))
        currentId = nextBySource.get(currentId)
      }
    }
    return result
  }

  const rootIds = nodes.filter((node) => !incomingNext.has(node.id) && !connectionChildren.has(node.id)).map((node) => node.id)
  const roots = buildChain(rootIds)
  const remaining = buildChain(nodes.filter((node) => !visited.has(node.id)).map((node) => node.id))
  return [...roots, ...remaining]
}

export function parseScratchBlockAnswer(value: unknown): ScratchBlockNode[] {
  if (typeof value === 'string') {
    try {
      return parseScratchBlockAnswer(JSON.parse(value) as unknown)
    } catch {
      const tokens = value.split(/\s*(?:→|->|,|;|\r?\n)\s*/).filter(Boolean)
      return parseTokenSequence(tokens)
    }
  }

  if (Array.isArray(value)) {
    const nodes = value.flatMap((entry, index) => {
      if (typeof entry === 'string') return [{ id: `answer-${index + 1}`, type: entry, fields: {} }]
      const record = asRecord(entry)
      if (!record) return []
      const type = asString(record?.type) ?? asString(record?.token) ?? asString(record?.id)
      return type ? [{ ...record, id: asString(record.id) ?? `answer-${index + 1}`, type }] : []
    })
    return parseRepresentationNodes({ nodes })
  }

  const record = asRecord(value)
  return record ? parseRepresentationNodes(record) : []
}

export function flattenBlocks(blocks: ScratchBlockNode[]): ScratchBlockNode[] {
  return blocks.flatMap((block) => [block, ...flattenBlocks(block.children)])
}

export function flattenBlockTokens(blocks: ScratchBlockNode[]): string[] {
  return blocks.flatMap((block) => [block.token ?? block.id, ...flattenBlockTokens(block.children)])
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