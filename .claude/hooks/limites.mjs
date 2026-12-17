/* global console, process */
// Hook PreToolUse: frena lo que no se puede deshacer. Salir con 2 bloquea la
// acción y Claude recibe el motivo. Es un freno ante errores, no una barrera
// contra alguien que quiera saltárselo.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

function ramaActual() {
  try {
    return execFileSync('git', ['branch', '--show-current'], { encoding: 'utf8', stdio: 'pipe' }).trim()
  } catch {
    return ''
  }
}

function motivoDeBloqueo({ tool_name: herramienta = '', tool_input: entrada = {} }) {
  // Las sesiones cloud trabajan sin nadie delante; en local decide el usuario.
  const nube = process.env.CLAUDE_CODE_REMOTE === 'true'
  const integrar = 'En la nube se integra con `build.mjs integrar`, y en main con `build.mjs publicar`: ejecutan las comprobaciones antes.'

  if (herramienta.startsWith('mcp__')) {
    if (!nube) return null
    if (/merge_pull_request|auto_merge/.test(herramienta)) return integrar
    if (entrada.branch === 'main' && /push|create_or_update|delete_file/.test(herramienta)) {
      return 'Un agente cloud no escribe en main: se publica en producción.'
    }
    return null
  }

  const comando = entrada.command ?? ''
  if (`${comando} ${entrada.file_path ?? ''}`.includes('build-revisiones')) {
    return 'El registro de revisiones lo escribe solo el hook del revisor.'
  }
  if (nube && /pulls\/[^\s/]+\/merge\b|\bgh\s+pr\s+merge\b|mergePullRequest/.test(comando)) return integrar

  for (const parte of comando.split(/[;&|\n]+/)) {
    const push = parte.match(/\bgit\b.*?\spush\b(.*)/)?.[1]
    if (push === undefined) continue
    const aMain = /[\s:/+]main(?=["'\s]|$)/.test(push)
    if (/\s(--force(?=\s|$)|--mirror\b|-[a-zA-Z]*f[a-zA-Z]*(?=\s|$)|["']?\+\S)/.test(push)) {
      return 'Un push forzado puede borrar el trabajo de otro agente. Trae los cambios e intégralos.'
    }
    if (aMain && /\s(--force|--delete|-d\b|["']?:)/.test(push)) return 'No se reescribe ni se borra main.'
    if (nube && (aMain || ramaActual() === 'main')) {
      return 'Un agente cloud no sube a main directamente. Trabaja en tu rama y usa `build.mjs publicar` al final.'
    }
  }
  return null
}

let motivo
try {
  motivo = motivoDeBloqueo(JSON.parse(readFileSync(0, 'utf8')))
} catch (e) {
  motivo = `No se pudo revisar la acción: ${e.message}`
}
if (motivo) {
  console.error(motivo)
  process.exitCode = 2
}
