/* global process */
// Anota el veredicto del revisor junto a la huella del cambio que revisó.
// `build.mjs integrar` lo exige, así que nadie integra sin una aprobación real.
// Según la versión, el informe llega por SubagentHandback o al detenerse.
import { readFileSync } from 'node:fs'
import { anotar } from '../skills/build/scripts/revisiones.mjs'

const evento = JSON.parse(readFileSync(0, 'utf8'))
if (evento.agent_type === 'build-reviewer') {
  const informe = evento.tool_input?.message ?? evento.last_assistant_message ?? ''
  const veredicto = String(informe).match(/VEREDICTO:[\s*]*(APROBADO|CAMBIOS)/)?.[1]
  if (evento.cwd) process.chdir(evento.cwd)
  if (veredicto) anotar(evento.agent_id, veredicto)
}
