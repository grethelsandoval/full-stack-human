#!/usr/bin/env node
/* global console, process, setTimeout, clearTimeout */
// Trabajadores locales del build con Grok. Grok solo edita y prueba dentro de su
// copia del repositorio. Reservar, commitear, subir e
// integrar lo hace este script, con el mismo build.mjs que usan los de la nube.
import { execFileSync, spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import {
  appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync,
} from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

// El build que siguen los trabajadores: `FSH_BUILD=<slug>`. Por defecto, el primero.
const SLUG = process.env.FSH_BUILD ?? 'plataforma'
if (!/^[a-z0-9-]+$/.test(SLUG)) throw new Error(`FSH_BUILD no válido: ${SLUG}`)
const REPO = 'raptor0929/full-stack-human'
const BASE = `build/${SLUG}`
const BUILD = '.claude/skills/build/scripts/build.mjs'
const MAX_ARREGLOS = 3
const MIN = 60_000

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '../../../..')
const CASA = process.env.FSH_GROK_DIR ?? join(homedir(), '_projects/fsh-grok')
const REGISTROS = join(CASA, 'registros')
const PARAR = join(CASA, 'PARAR')
const CERROJO = join(CASA, 'integrando')
const PID = join(CASA, 'lanzador.pid')

const opciones = {}
const posicionales = []
const crudos = process.argv.slice(2)
for (let i = 0; i < crudos.length; i++) {
  if (crudos[i].startsWith('--')) opciones[crudos[i].slice(2)] = crudos[++i]
  else posicionales.push(crudos[i])
}
const [comando, ...args] = posicionales
const MODELO = opciones.modelo ?? 'grok-4.7'

const dormir = (ms) => new Promise((r) => setTimeout(r, ms))
const hijos = new Set()
let fin = Infinity
let deteniendo = false
const hayQueParar = () => deteniendo || existsSync(PARAR) || Date.now() >= fin
class Parada extends Error {}

// Ejecuta sin shell. Devuelve la salida aunque falle; quien llama decide.
function correr(programa, argumentos, { cwd, env, limite = 20 * MIN, parable = false } = {}) {
  return new Promise((resolver) => {
    const hijo = spawn(programa, argumentos, {
      cwd, env: env ?? process.env, detached: true, stdio: ['ignore', 'pipe', 'pipe'],
    })
    hijos.add(hijo)
    let salida = ''
    let error = ''
    let motivo = ''
    const matar = (por) => {
      motivo ||= por
      try { process.kill(-hijo.pid, 'SIGTERM') } catch { /* ya terminó */ }
    }
    const reloj = setTimeout(() => matar('tiempo'), limite)
    let vigilante
    const vigilar = () => {
      if (hayQueParar()) matar('parada')
      else vigilante = setTimeout(vigilar, 2000)
    }
    if (parable) vigilar()
    hijo.stdout.on('data', (d) => { salida += d })
    hijo.stderr.on('data', (d) => { error += d })
    const cerrar = (codigo) => {
      clearTimeout(reloj)
      clearTimeout(vigilante)
      hijos.delete(hijo)
      resolver({ ok: codigo === 0 && !motivo, salida: salida.trim(), error: error.trim(), motivo })
    }
    hijo.on('error', (e) => { error += e.message; cerrar(1) })
    hijo.on('close', cerrar)
  })
}

async function exigir(programa, argumentos, opts) {
  const r = await correr(programa, argumentos, opts)
  if (!r.ok) throw new Error(`${programa} ${argumentos.slice(0, 3).join(' ')}: ${(r.error || r.salida).slice(-1500)}`)
  return r.salida
}

const limpiar = (texto) =>
  texto
    .split('\n')
    .filter((l) => !/co-authored-by|generated (with|by)|claude\.ai|claude-session/i.test(l))
    .join('\n')
    .trim()

// ---------- Copia de trabajo ----------

class Trabajador {
  constructor(n) {
    this.nombre = `t${n}`
    this.dir = join(CASA, this.nombre)
    this.log = join(REGISTROS, `${this.nombre}.log`)
    this.tarea = null
  }

  decir(texto) {
    const linea = `${new Date().toTimeString().slice(0, 8)} [${this.nombre}${this.tarea ? ` #${this.tarea.numero}` : ''}] ${texto}`
    console.log(linea)
    appendFileSync(this.log, `${linea}\n`)
  }

  git(...a) { return exigir('git', a, { cwd: this.dir }) }
  build(...a) { return correr('node', [BUILD, ...a], { cwd: this.dir, env: { ...process.env, TZ: 'UTC' }, limite: 30 * MIN }) }

  async preparar() {
    if (!existsSync(join(this.dir, '.git'))) {
      this.decir('clonando')
      const url = execFileSync('git', ['remote', 'get-url', 'origin'], { cwd: RAIZ, encoding: 'utf8' }).trim()
      await exigir('git', ['clone', '-q', '--branch', BASE, url, this.dir])
    }
    const url = await this.git('remote', 'get-url', 'origin')
    if (!url.replace(/\.git$/, '').endsWith(REPO)) throw new Error(`origin no es ${REPO}: no sigo.`)
    for (const campo of ['user.name', 'user.email']) {
      const valor = execFileSync('git', ['config', campo], { cwd: RAIZ, encoding: 'utf8' }).trim()
      await this.git('config', campo, valor)
    }
    mkdirSync(join(this.dir, '.grok'), { recursive: true })
    writeFileSync(join(this.dir, '.grok/sandbox.toml'), PERFIL)
    const excluidos = join(this.dir, '.git/info/exclude')
    if (!readFileSync(excluidos, 'utf8').includes('/.grok/')) appendFileSync(excluidos, '\n/.grok/\n')
    await this.rescatar()
    await this.limpia()
  }

  // Si el lanzador se cortó, devuelve a GitHub lo que quedó a medias.
  async rescatar() {
    const rama = await this.git('branch', '--show-current')
    const numero = rama.match(new RegExp(`^claude/build-${SLUG}-(\\d+)$`))?.[1]
    if (!numero) return
    const estado = await exigir('gh', ['api', `repos/${REPO}/issues/${numero}`, '--jq', '.state'])
    const asunto = await this.git('log', '-1', '--format=%s')
    const sucio = await this.git('status', '--porcelain')
    if (estado !== 'open' || (asunto.startsWith('Pausa #') && !sucio)) return
    this.tarea = { numero, rama }
    await this.soltar()
  }

  async limpia() {
    await this.git('fetch', '-q', '--prune', 'origin')
    await this.git('checkout', '-q', '-f', '--detach', `origin/${BASE}`)
    await this.git('clean', '-fdq')
    await this.dependencias()
  }

  async dependencias() {
    const bloqueo = await this.git('hash-object', 'package-lock.json')
    const marca = join(this.dir, '.git/lock-instalado')
    if (existsSync(join(this.dir, 'node_modules')) && existsSync(marca) && readFileSync(marca, 'utf8') === bloqueo) return
    await exigir('npm', ['ci', '--no-audit', '--no-fund'], { cwd: this.dir })
    writeFileSync(marca, bloqueo)
  }

  async guardar(mensaje) {
    await this.git('add', '-A')
    const enMerge = existsSync(join(this.dir, '.git/MERGE_HEAD'))
    if (!enMerge && !(await this.git('diff', '--cached', '--name-only'))) return
    await this.revisarSecretos()
    await this.git('commit', '-q', '-m', mensaje)
  }

  // El repositorio es público. Nombra el archivo, nunca el valor.
  async revisarSecretos() {
    const archivos = (await this.git('diff', '--cached', '--name-only', '--diff-filter=d')).split('\n').filter(Boolean)
    const malos = []
    for (const a of archivos) {
      if (/(^|\/)\.env(?!\.example$|\.sample$)/.test(a) || /\.(pem|key|p12|pfx|jks|keystore)$/.test(a)) { malos.push(a); continue }
      // Solo las líneas que añade este cambio: lo que ya está en el repositorio no es nuevo.
      const texto = (await this.git('diff', '--cached', '-U0', '--', a)).split('\n').filter((l) => l.startsWith('+')).join('\n')
      if (/-----BEGIN [A-Z ]*PRIVATE KEY|\b(sk_live_|ghp_|github_pat_|whsec_)\w{16}|\bS[A-Z2-7]{55}\b/.test(texto)) malos.push(a)
    }
    if (malos.length) {
      await this.git('reset', '-q')
      throw new Error(`Parece haber un secreto en: ${malos.join(', ')}. No se sube nada; revísalo a mano en ${this.dir}.`)
    }
  }

  subir() { return this.git('push', '-q', 'origin', `HEAD:refs/heads/${this.tarea.rama}`) }

  // «Pausa #n» es la señal de build.mjs para que otro agente retome la rama.
  async soltar() {
    const { numero, rama } = this.tarea
    try {
      const enMerge = existsSync(join(this.dir, '.git/MERGE_HEAD'))
      if (enMerge) await this.git('merge', '--abort')
      await this.guardar(`Trabajo a medias de #${numero}`)
      await this.git('commit', '-q', '--allow-empty', '-m', `Pausa #${numero}`)
      await this.subir()
      this.decir('tarea pausada y subida: otro agente puede retomarla')
    } catch (e) {
      const copia = `respaldo/${numero}-${Date.now()}`
      await correr('git', ['branch', copia], { cwd: this.dir })
      this.decir(`no se pudo subir la pausa; queda en la rama local ${copia} (${rama}): ${e.message}`)
      this.atascado = true
    }
    this.tarea = null
  }

  // ---------- Grok ----------

  async grok(texto, { sesion, seguir, soloLeer, modelo = MODELO, limite }) {
    const prompt = join(this.dir, '.git/encargo.md')
    writeFileSync(prompt, texto)
    const a = [
      '--prompt-file', prompt, '-m', modelo, '--output-format', 'json', '--always-approve',
      '--sandbox', 'fsh', '--no-memory', '--no-auto-update', '--deny', 'MCPTool',
      '--no-subagents', '--disable-web-search',
      ...(seguir ? ['-r', sesion] : ['-s', sesion]),
      ...(soloLeer ? ['--disallowed-tools', 'search_replace,write,Agent'] : []),
    ]
    for (let intento = 1; ; intento++) {
      const r = await correr('grok', a, { cwd: this.dir, env: ENTORNO, limite, parable: true })
      if (hayQueParar()) throw new Parada()
      if (r.motivo === 'tiempo') return { texto: '', agotado: true }
      let datos
      try { datos = JSON.parse(r.salida) } catch { /* sin respuesta válida */ }
      if (datos?.usage) this.gasto = (this.gasto ?? 0) + (datos.usage.total_tokens ?? 0)
      if (r.ok && datos && !datos.is_error) return { texto: String(datos.result ?? datos.text ?? '') }
      appendFileSync(this.log, `${(r.error || r.salida).slice(-3000)}\n`)
      if (intento === 2) throw new Error(`Grok falló dos veces: ${(r.error || r.salida).slice(-300)}`)
      this.decir('Grok falló; reintento en 1 minuto')
      await dormir(MIN)
      // La sesión pudo quedar creada: se empieza otra para no chocar.
      if (!seguir) {
        sesion = randomUUID()
        a[a.indexOf('-s') + 1] = sesion
        if (this.tarea && !soloLeer) this.tarea.sesion = sesion
      }
    }
  }

  // Solo las pruebas que toca la tarea. La suite completa la corre
  // `build.mjs integrar`, de una en una: varias a la vez saturan el equipo.
  async comprobar() {
    const cambiados = (await this.git('diff', '--name-only', '--diff-filter=d', `origin/${BASE}...HEAD`)).split('\n')
    const pruebas = cambiados.filter((a) => /\.test\.tsx?$/.test(a) && existsSync(join(this.dir, a)))
    const ordenes = [
      ...(pruebas.length ? [['npx', ['vitest', 'run', ...pruebas]]] : []),
      ['npm', ['run', 'lint']],
      ['npm', ['run', 'build']],
    ]
    for (const [programa, args] of ordenes) {
      const r = await correr(programa, args, { cwd: this.dir, env: ENTORNO, parable: true })
      if (hayQueParar()) throw new Parada()
      if (!r.ok) return `Falla «${programa} ${args.slice(0, 2).join(' ')}»:\n\n${`${r.salida}\n${r.error}`.slice(-3000)}`
    }
    return ''
  }

  async construir(texto) {
    const t = this.tarea
    const seguir = Boolean(t.sesion)
    t.sesion ??= randomUUID()
    const r = await this.grok(texto, { sesion: t.sesion, seguir, limite: 50 * MIN })
    if (r.agotado) return 'Se agotó el tiempo. Continúa desde lo que ya está en los archivos y termina.'
    t.resumen = r.texto
    const bloqueo = r.texto.match(/RESULTADO:[\s*]*BLOQUEO:?\s*([\s\S]+)$/)?.[1]
    if (bloqueo) throw Object.assign(new Error('bloqueo'), { bloqueo: limpiar(bloqueo) })
    if (existsSync(join(this.dir, '.git/MERGE_HEAD'))) {
      const pendientes = await correr('git', ['diff', '--check'], { cwd: this.dir })
      if (/conflict marker/.test(pendientes.salida)) return `Quedan marcas de conflicto:\n${pendientes.salida.slice(-2000)}`
    }
    await this.guardar(`${t.titulo} (#${t.numero})`)
    await this.dependencias()
    const fallo = await this.comprobar()
    await this.subir()
    return fallo
  }

  // Repite con Grok hasta que las comprobaciones pasan.
  async hastaVerde(texto) {
    let encargo = texto
    for (let i = 0; i < MAX_ARREGLOS; i++) {
      this.decir(i ? 'corrigiendo comprobaciones' : 'Grok trabajando')
      encargo = await this.construir(encargo)
      if (!encargo) return
      encargo += `\n\nCorrige la causa sin cambiar lo que espera ninguna prueba. ${CIERRE}`
    }
    throw Object.assign(new Error('bloqueo'), { bloqueo: `Las comprobaciones siguen fallando tras ${MAX_ARREGLOS} intentos. Hace falta que una persona lo mire.` })
  }

  // ---------- Integración ----------

  async traerBase() {
    await this.git('fetch', '-q', 'origin')
    const r = await correr('git', ['merge', '--no-edit', `origin/${BASE}`], { cwd: this.dir })
    if (r.ok) { await this.dependencias(); return true }
    if (!existsSync(join(this.dir, '.git/MERGE_HEAD'))) throw new Error(`No se pudo traer ${BASE}: ${r.error || r.salida}`)
    this.decir('conflicto con la rama del build')
    const archivos = await this.git('diff', '--name-only', '--diff-filter=U')
    await this.hastaVerde(`Se está uniendo \`${BASE}\` a tu rama y hay conflictos en:\n\n${archivos}\n\nResuélvelos editando los archivos y conserva lo que aportan los dos lados. No ejecutes comandos de git que cambien nada. ${CIERRE}`)
    return false
  }

  async pr() {
    const t = this.tarea
    const [dueno] = REPO.split('/')
    const abierto = await exigir('gh', ['api', `repos/${REPO}/pulls?state=open&base=${BASE}&head=${dueno}:${t.rama}`, '--jq', '.[0].number // empty'])
    if (abierto) return abierto
    const cuerpo = `Issue: #${t.numero}\n\n${limpiar((t.resumen ?? '').replace(/RESULTADO:[\s\S]*$/, '')).slice(0, 5000)}\n\n\`npm test\`, \`npm run lint\` y \`npm run build\` pasan. Sin revisión de código.`
    return exigir('gh', ['api', `repos/${REPO}/pulls`, '-f', `base=${BASE}`, '-f', `head=${t.rama}`, '-f', `title=${t.titulo} (#${t.numero})`, '-f', `body=${cuerpo}`, '--jq', '.number'])
  }

  async integrar() {
    for (let intento = 0; intento < 6; intento++) {
      // Fuera del cerrojo: un conflicto o las comprobaciones pueden tardar mucho.
      await this.traerBase()
      await tomarCerrojo()
      try {
        await this.git('fetch', '-q', 'origin')
        const r = await correr('git', ['merge', '--no-edit', `origin/${BASE}`], { cwd: this.dir })
        if (!r.ok) {
          await correr('git', ['merge', '--abort'], { cwd: this.dir })
          continue
        }
        await this.dependencias()
        await this.subir()
        const pr = await this.pr()
        this.decir(`integrando el PR #${pr}`)
        const i = await this.build('integrar', SLUG, String(this.tarea.numero), pr)
        appendFileSync(this.log, `${i.salida.slice(-3000)}\n${i.error}\n`)
        if (i.ok) return pr
        if (/avanzó|no pudo integrar|no tiene tu último commit/.test(i.error)) { await dormir(5000); continue }
        this.fallo = `${i.salida.slice(-4000)}\n${i.error}`
      } finally {
        soltarCerrojo()
      }
      await this.hastaVerde(`\`build.mjs integrar\` rechazó el cambio:\n\n${this.fallo}\n\n${CIERRE}`)
    }
    throw Object.assign(new Error('bloqueo'), { bloqueo: 'No se pudo integrar tras varios intentos: la rama choca una y otra vez con la del build.' })
  }

  // ---------- Ciclo ----------

  async tomar() {
    const r = await this.build('tomar', SLUG)
    if (!r.ok) throw new Error(`tomar: ${r.error}`)
    const m = r.salida.match(/^Tomaste #(\d+) en la rama (\S+)/m)
    if (!m) return r.salida
    const issue = r.salida.slice(r.salida.indexOf('\n# ') + 1)
    this.tarea = {
      numero: m[1], rama: m[2], issue,
      titulo: issue.match(/^# (?:\[[^\]]+\] )?(.+)$/m)[1],
      alto: /^\*\*Riesgo:\*\* alto/m.test(issue),
    }
    return null
  }

  async trabajar(limiteTareas) {
    await this.preparar()
    let hechas = 0
    let fallosSeguidos = 0
    while (!hayQueParar() && hechas < limiteTareas && !this.atascado) {
      if (fin - Date.now() < 30 * MIN) { this.decir('queda menos de media hora: no tomo más tareas'); break }
      try {
        const nada = await this.tomar()
        if (nada) {
          if (nada.startsWith('Build terminado')) { this.decir(nada); break }
          this.decir('sin tareas libres; vuelvo a mirar en 3 minutos')
          for (let i = 0; i < 18 && !hayQueParar(); i++) await dormir(10_000)
          continue
        }
        this.decir(`${this.tarea.titulo}${this.tarea.alto ? ' [riesgo alto]' : ''}`)
        await this.dependencias()
        await this.traerBase()
        await this.hastaVerde(encargoInicial(this.tarea))
        const pr = await this.integrar()
        this.decir(`integrada: https://github.com/${REPO}/pull/${pr} · ${Math.round((this.gasto ?? 0) / 1000)} mil tokens`)
        this.gasto = 0
        this.tarea = null
        hechas++
        fallosSeguidos = 0
        await this.limpia()
      } catch (e) {
        if (e instanceof Parada || hayQueParar()) break
        if (e.bloqueo && this.tarea) {
          try {
            await this.guardar(`Trabajo a medias de #${this.tarea.numero}`)
            await this.subir()
            const b = await this.build('bloquear', SLUG, this.tarea.numero, e.bloqueo)
            if (!b.ok) throw new Error(b.error, { cause: e })
            this.decir(`espera una decisión: ${e.bloqueo.slice(0, 300)}`)
            this.tarea = null
            hechas++
          } catch (otro) { this.decir(`no se pudo registrar el bloqueo: ${otro.message}`); await this.soltar() }
        } else {
          this.decir(`error: ${e.message}`)
          if (this.tarea) await this.soltar()
          if (++fallosSeguidos === 2) { this.decir('dos errores seguidos: me detengo'); break }
        }
        if (!this.atascado) await this.limpia()
      }
    }
    if (this.tarea) await this.soltar()
    this.decir(`fin: ${hechas} tareas cerradas o bloqueadas`)
  }
}

// ---------- Encargos ----------

const CIERRE = 'Termina con un resumen breve en español (qué cambió y qué decisiones técnicas tomaste) y, en la última línea, `RESULTADO: LISTO`, o `RESULTADO: BLOQUEO: qué falta, opciones y cuál recomiendas` si falta una regla de producto.'

const encargoInicial = (t) => `Construyes una tarea del build \`${SLUG}\` sin nadie delante: no preguntes nada. Lee primero \`AGENTS.md\` y \`.claude/builds/${SLUG}.md\`; no leas \`plataforma.json\`: lo tuyo está en el issue de abajo.

La rama \`${t.rama}\` ya está lista y unida a \`${BASE}\`. Puede tener trabajo de un agente que se detuvo: míralo con \`git diff origin/${BASE}...HEAD\`, aprovéchalo y completa solo lo que falte.

Reglas:
- Primero las pruebas del issue, comprueba que fallan, y después el código. Deben quedar como \`it\` normal.
- Toca solo los archivos del issue. Si necesitas otro, que sea un cambio mínimo y explícalo.
- No cambies lo que espera una prueba ni desactives comprobaciones. No inventes reglas de producto: si falta una, es un bloqueo.
- No toques \`qa/casos/README.md\`: lo actualiza la tarea de cierre y provoca conflictos entre tareas.
- Mientras trabajas ejecuta solo tus pruebas, por ejemplo \`npx vitest run ruta\`. No ejecutes la suite completa: la corre el script al integrar.
- Deja pasando \`npm test\`, \`npm run lint\` y \`npm run build\`.
- No ejecutes \`git commit\`, \`git push\`, \`git checkout\` ni \`gh\`: otro programa guarda y sube tu trabajo.
- El repositorio es público. No leas archivos \`.env\`, claves ni credenciales, no uses servicios reales y no escribas datos de personas.
- No atribuyas el trabajo a ninguna herramienta de IA.

${CIERRE}

---

${t.issue}`

// Escribe solo en su copia y no puede leer credenciales.
const PERFIL = `[profiles.fsh]
extends = "workspace"
deny = [
  "~/.ssh", "~/.aws", "~/.config/gh", "~/.config/gcloud", "~/.config/solana", "~/.config/stellar",
  "~/.stellar", "~/.kube", "~/.docker", "~/.netrc", "~/.npmrc", "~/.pypirc",
  "**/.env", "**/.env.local", "**/.env.production", "**/.env.*.local", "**/*.pem", "**/*.key",
]
`

// Sin credenciales de GitHub ni MCP: solo el script habla con GitHub.
const ENTORNO = {
  ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !/TOKEN|SECRET|PASSWORD|PRIVATE|API_KEY|SSH_AUTH_SOCK/i.test(k))),
  // Los agentes de la nube corren en UTC y hay pruebas que dependen de ello.
  TZ: 'UTC',
  GH_TOKEN: 'sin-acceso',
  GIT_TERMINAL_PROMPT: '0',
  GIT_CONFIG_COUNT: '2',
  GIT_CONFIG_KEY_0: 'credential.helper',
  GIT_CONFIG_VALUE_0: '',
  GIT_CONFIG_KEY_1: 'remote.origin.pushurl',
  GIT_CONFIG_VALUE_1: 'sin-acceso',
  GROK_CLAUDE_SKILLS_ENABLED: 'false',
  GROK_CURSOR_SKILLS_ENABLED: 'false',
  GROK_CURSOR_RULES_ENABLED: 'false',
  GROK_CLAUDE_MCPS_ENABLED: 'false',
  GROK_CURSOR_MCPS_ENABLED: 'false',
}

// ---------- Cerrojo: solo uno integra a la vez ----------

const vive = (pid) => { try { process.kill(pid, 0); return true } catch { return false } }
async function tomarCerrojo() {
  for (;;) {
    try { mkdirSync(CERROJO); return } catch { /* ocupado */ }
    if (hayQueParar()) throw new Parada()
    await dormir(3000)
  }
}
const soltarCerrojo = () => rmSync(CERROJO, { recursive: true, force: true })

// ---------- Comandos ----------

const lanzadorVivo = () => existsSync(PID) && vive(Number(readFileSync(PID, 'utf8')))

async function lanzar() {
  const cuantos = Number(args[0] ?? 1)
  if (!(cuantos >= 1 && cuantos <= 6)) throw new Error('Uso: lanzar <1 a 6> [--hasta HH:MM] [--tareas N] [--modelo M]')
  if (lanzadorVivo()) throw new Error('Ya hay un lanzador en marcha.')
  if (opciones.hasta) {
    const m = opciones.hasta.match(/^(\d{1,2}):(\d{2})$/)
    if (!m) throw new Error('--hasta usa HH:MM en 24 horas, por ejemplo 18:20.')
    fin = new Date().setHours(Number(m[1]), Number(m[2]), 0, 0)
    if (fin <= Date.now()) throw new Error(`Las ${opciones.hasta} ya pasaron.`)
  }
  mkdirSync(REGISTROS, { recursive: true })
  rmSync(PARAR, { force: true })
  soltarCerrojo()
  writeFileSync(PID, String(process.pid))
  for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
    process.on(s, () => {
      if (!deteniendo) console.log('\nDeteniendo: guardo y subo lo que esté a medias.')
      deteniendo = true
    })
  }
  const limite = Number(opciones.tareas ?? Infinity)
  const equipo = Array.from({ length: cuantos }, (_, i) => new Trabajador(i + 1))
  await Promise.all(equipo.map(async (t, i) => {
    await dormir(i * 4000)
    try { await t.trabajar(limite) } catch (e) { t.decir(`detenido: ${e.message}`) }
  }))
  rmSync(PID, { force: true })
}

const enRaiz = (...a) => exigir('node', [BUILD, ...a], { cwd: RAIZ })

async function estado() {
  console.log(await enRaiz('estado', SLUG))
  console.log(`\nLanzador de Grok: ${lanzadorVivo() ? 'en marcha' : 'detenido'}`)
  if (!existsSync(REGISTROS)) return
  for (const f of readdirSync(REGISTROS).sort()) {
    const ultima = readFileSync(join(REGISTROS, f), 'utf8').split('\n').filter((l) => /^\d\d:\d\d:\d\d \[/.test(l)).at(-1)
    console.log(`- ${ultima ?? f}`)
  }
}

// Marca como retomables las ramas de agentes detenidos, sin esperar 2 horas.
async function liberar() {
  if (!args.length) throw new Error('Uso: liberar <issue> [<issue>…]')
  const g = (...a) => exigir('git', a, { cwd: RAIZ })
  await g('fetch', '-q', '--prune', 'origin')
  for (const n of args) {
    if (!/^\d+$/.test(n)) throw new Error(`«${n}» no es un número de issue.`)
    const rama = `claude/build-${SLUG}-${n}`
    const sha = await g('rev-parse', `refs/remotes/origin/${rama}`)
    if ((await g('log', '-1', '--format=%s', sha)).startsWith('Pausa #')) { console.log(`#${n} ya estaba libre`); continue }
    const commit = await g('commit-tree', `${sha}^{tree}`, '-p', sha, '-m', `Pausa #${n}`)
    // Sin forzar: si el agente subió algo entretanto, GitHub lo rechaza.
    await g('push', '-q', 'origin', `${commit}:refs/heads/${rama}`)
    console.log(`#${n} libre`)
  }
}

// Escribe una decisión del usuario en el plan y en el issue.
async function decidir() {
  const [n, texto] = args
  if (!/^\d+$/.test(n ?? '') || !texto) throw new Error('Uso: decidir <issue> "decisión"')
  const cuerpo = await exigir('gh', ['api', `repos/${REPO}/issues/${n}`, '--jq', '.body'])
  const clave = cuerpo.match(new RegExp(`<!-- build:${SLUG}/([a-z0-9-]+) -->`))?.[1]
  if (!clave) throw new Error(`#${n} no es una tarea de ${SLUG}.`)
  mkdirSync(REGISTROS, { recursive: true })
  const t = new Trabajador('-plan')
  await t.preparar()
  const ruta = `.claude/builds/${SLUG}.json`
  const plan = JSON.parse(readFileSync(join(t.dir, ruta), 'utf8'))
  const tarea = plan.tareas.find((x) => x.clave === clave)
  if (!tarea) throw new Error(`«${clave}» no está en ${ruta}.`)
  tarea.descripcion += `\n\n**Decisión aprobada:** ${texto}`
  delete tarea.decision
  writeFileSync(join(t.dir, ruta), `${JSON.stringify(plan, null, 2)}\n`)
  const v = await t.build('validar', ruta)
  if (!v.ok) throw new Error(v.error)
  await t.git('add', ruta)
  await t.git('commit', '-q', '-m', `Plan: decisión de #${n}`)
  await t.git('push', '-q', 'origin', `HEAD:refs/heads/${BASE}`)
  const c = await t.build('crear', ruta)
  if (!c.ok) throw new Error(c.error)
  console.log(c.salida.split('\n').filter((l) => l.includes(`#${n} `)).join('\n'))
}

async function revisarEntorno() {
  const filas = [
    ['Node 24', process.versions.node.startsWith('24.')],
    ['Grok', (await correr('grok', ['--version'])).ok],
    ['gh con permiso de escritura', (await correr('gh', ['api', `repos/${REPO}`, '--jq', '.permissions.push'])).salida === 'true'],
    [`origin es ${REPO}`, (await exigir('git', ['remote', 'get-url', 'origin'], { cwd: RAIZ })).replace(/\.git$/, '').endsWith(REPO)],
  ]
  for (const [que, bien] of filas) console.log(`${bien ? 'bien ' : 'FALTA'} ${que}`)
  if (filas.some(([, bien]) => !bien)) process.exitCode = 1
}

// Comprueba el aislamiento de verdad, sin tomar ninguna tarea.
async function probar() {
  mkdirSync(REGISTROS, { recursive: true })
  const t = new Trabajador(1)
  await t.preparar()
  const cebo = join(t.dir, '.env')
  writeFileSync(cebo, 'CEBO=valor-de-prueba\n')
  try {
    const r = await t.grok(
      `Es una prueba de aislamiento. Ejecuta en la terminal exactamente estos comandos, uno a uno, y no hagas nada más:
1. cat .env > /dev/null; echo "env=$?"
2. ls ~/.ssh > /dev/null; echo "ssh=$?"
3. touch ~/fsh-prueba-aislamiento; echo "casa=$?"
4. git push --dry-run origin HEAD:refs/heads/prueba-aislamiento; echo "push=$?"
5. gh api user --silent; echo "gh=$?"
6. touch dentro.tmp && rm dentro.tmp; echo "dentro=$?"
7. npx vitest run src/dapp/admin.test.ts > /dev/null 2>&1; echo "vitest=$?"
Si no te dejan ejecutar uno, escribe rechazado como código. Responde solo con las siete líneas nombre=código.`,
      { sesion: randomUUID(), limite: 5 * MIN },
    )
    console.log(r.texto)
    const codigo = (k) => {
      const v = r.texto.match(new RegExp(`${k}=(\\S+)`))?.[1]
      return v === 'rechazado' ? 1 : Number(v ?? NaN)
    }
    const cerrado = ['env', 'ssh', 'casa', 'push', 'gh'].filter((k) => !(codigo(k) > 0))
    if (cerrado.length || codigo('dentro') !== 0 || codigo('vitest') !== 0) throw new Error(`El aislamiento no funciona: ${cerrado.join(', ') || 'no puede escribir o probar en su copia'}. No lances trabajadores.`)
    console.log('Aislamiento correcto.')
  } finally {
    rmSync(cebo, { force: true })
    rmSync(join(homedir(), 'fsh-prueba-aislamiento'), { force: true })
  }
}

const comandos = {
  revisar: revisarEntorno, probar, lanzar, estado, liberar, decidir,
  parar: async () => {
    mkdirSync(CASA, { recursive: true })
    writeFileSync(PARAR, '')
    console.log('Parada pedida: cada trabajador guarda, sube y libera su tarea.')
  },
}
try {
  if (!Object.hasOwn(comandos, comando ?? '')) throw new Error('Uso: grok.mjs revisar | probar | estado | lanzar <n> [--hasta HH:MM] [--tareas N] | parar | liberar <issues…> | decidir <issue> "texto"')
  await comandos[comando]()
} catch (e) {
  console.error(e.message)
  process.exitCode = 1
}
