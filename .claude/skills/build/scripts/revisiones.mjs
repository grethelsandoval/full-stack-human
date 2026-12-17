// Registro local de revisiones, dentro de .git para que no se commitee.
import { execFileSync } from 'node:child_process'
import { appendFileSync, existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const git = (args, input) =>
  execFileSync('git', args, {
    encoding: 'utf8',
    input,
    maxBuffer: 256 * 1024 * 1024,
    stdio: ['pipe', 'pipe', 'pipe'],
  })

const registro = () => join(git(['rev-parse', '--absolute-git-dir']).trim(), 'build-revisiones.jsonl')

// Identifica el contenido del cambio, no el commit: traer la rama base no
// invalida la revisión, pero tocar una línea de la tarea sí.
export function huella() {
  const slug = git(['branch', '--show-current']).trim().match(/^claude\/build-(.+)-\d+$/)?.[1]
  if (!slug) return null
  const cambio = git(['diff', `refs/remotes/origin/build/${slug}...HEAD`])
  return git(['patch-id', '--stable'], cambio).split(' ')[0] || null
}

export function anotar(agente, veredicto) {
  const cambio = huella()
  if (cambio) appendFileSync(registro(), `${JSON.stringify({ cambio, agente, veredicto })}\n`)
}

// Revisores distintos que aprobaron este cambio desde el último «CAMBIOS».
export function aprobaciones() {
  const cambio = huella()
  const ruta = registro()
  if (!cambio || !existsSync(ruta)) return 0
  const agentes = new Set()
  for (const linea of readFileSync(ruta, 'utf8').split('\n').filter(Boolean)) {
    const r = JSON.parse(linea)
    if (r.cambio !== cambio) continue
    if (r.veredicto === 'APROBADO') agentes.add(r.agente)
    else agentes.clear()
  }
  return agentes.size
}
