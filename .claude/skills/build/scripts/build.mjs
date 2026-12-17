#!/usr/bin/env node
/* global console, process */
// Herramienta del skill build. Usa solo `gh api` (REST): en las sesiones cloud
// el proxy de GitHub rechaza GraphQL, que es lo que usan `gh issue` y `gh pr`.
import { execFileSync, execSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { aprobaciones } from './revisiones.mjs'

const HORAS_ABANDONO = 2
const DECISION = 'build:decision'
const EN_CURSO = 'build:en-curso'
const RIESGO_ALTO = 'riesgo:alto'
const DE_CONFIANZA = ['OWNER', 'MEMBER', 'COLLABORATOR']
const ID = /^[a-z0-9]+(-[a-z0-9]+)*$/

class ErrorDeUso extends Error {}
const fallar = (mensaje) => {
  throw new ErrorDeUso(mensaje)
}

function ejecutar(programa, args, input) {
  return execFileSync(programa, args, {
    encoding: 'utf8',
    input,
    maxBuffer: 64 * 1024 * 1024,
    stdio: ['pipe', 'pipe', 'pipe'],
  }).trim()
}
const git = (...args) => ejecutar('git', args)

let repoEnCache
function repo() {
  if (!repoEnCache) {
    // Sirve para SSH con alias, HTTPS y la URL del proxy de las sesiones cloud.
    const partes = git('remote', 'get-url', 'origin').match(/([^/:]+)\/([^/]+?)(?:\.git)?\/?$/)
    if (!partes) fallar('No se reconoce el repositorio en el remoto origin.')
    repoEnCache = `${partes[1]}/${partes[2]}`
  }
  return repoEnCache
}

function api(metodo, ruta, cuerpo) {
  const args = ['api', '-X', metodo, `repos/${repo()}/${ruta}`]
  if (cuerpo) args.push('--input', '-')
  const salida = ejecutar('gh', args, cuerpo && JSON.stringify(cuerpo))
  return salida ? JSON.parse(salida) : null
}

function listar(ruta) {
  const todo = []
  for (let pagina = 1; ; pagina++) {
    const lote = api('GET', `${ruta}${ruta.includes('?') ? '&' : '?'}per_page=100&page=${pagina}`)
    todo.push(...lote)
    if (lote.length < 100) return todo
  }
}

// ---------- Validación ----------

function leerPlan(ruta) {
  if (!ruta) fallar('Falta la ruta del JSON de tareas.')
  return JSON.parse(readFileSync(ruta, 'utf8'))
}

function revisarPlan(plan) {
  const errores = []
  const texto = (valor) => typeof valor === 'string' && valor.trim() !== ''
  if (!ID.test(plan.slug ?? '')) errores.push('slug: usa minúsculas, números y guiones.')
  const tareas = Array.isArray(plan.tareas) ? plan.tareas : []
  if (plan.automerge !== undefined && typeof plan.automerge !== 'boolean') {
    errores.push('automerge: usa true o false.')
  }
  if (tareas.length === 0) errores.push('tareas: no hay ninguna.')

  const porClave = new Map()
  tareas.forEach((t, i) => {
    const error = (mensaje) => errores.push(`${t.clave ?? `tarea ${i + 1}`}: ${mensaje}`)
    if (!ID.test(t.clave ?? '')) error('clave no válida.')
    if (porClave.has(t.clave)) error('clave repetida.')
    porClave.set(t.clave, t)
    for (const campo of ['titulo', 'definicion', 'descripcion']) {
      if (!texto(t[campo])) error(`falta ${campo}.`)
    }
    if (!['normal', 'alto'].includes(t.riesgo)) error('riesgo debe ser «normal» o «alto».')
    const listas = ['dependencias', 'archivos', 'referencias', 'pruebas']
    const malas = listas.filter((campo) => !Array.isArray(t[campo]))
    if (malas.length) {
      error(`debe ser una lista: ${malas.join(', ')}.`)
      return
    }
    if ('decision' in t && !texto(t.decision)) {
      error('decision está vacía: escribe la pregunta o quita el campo.')
    }
    if (t.archivos.length === 0) error('indica los archivos que toca.')
    for (const archivo of t.archivos) {
      if (!texto(archivo) || /[*\\]|^\.?\//.test(archivo)) {
        error(`archivo «${archivo}»: usa una ruta exacta desde la raíz, con / y sin comodines.`)
      }
    }
    for (const r of t.referencias) {
      if (!texto(r.nombre) || !texto(r.detalle)) error('cada referencia necesita nombre y detalle.')
    }
    if (t.pruebas.length === 0) error('necesita al menos una prueba unitaria.')
    for (const p of t.pruebas) {
      if (!texto(p.archivo) || !texto(p.espera)) error('cada prueba necesita archivo y espera.')
      else if (!/\.(test|spec)\.[cm]?[jt]sx?$/.test(p.archivo)) {
        error(`${p.archivo} no se ejecuta con npm test: usa .test.ts o .test.tsx.`)
      } else if (!t.archivos.includes(p.archivo)) error(`la prueba ${p.archivo} no figura en archivos.`)
    }
    if (/[\w.+-]+@[\w-]+\.\w{2,}/.test(JSON.stringify(t))) {
      error('contiene un correo y el issue es público.')
    }
  })
  if (errores.length) return { errores, oleadas: [] }

  for (const t of tareas) {
    for (const d of t.dependencias) {
      if (!porClave.has(d)) errores.push(`${t.clave}: la dependencia «${d}» no existe.`)
    }
  }
  if (errores.length) return { errores, oleadas: [] }

  const oleadas = []
  const hechas = new Set()
  while (hechas.size < tareas.length) {
    const oleada = tareas.filter(
      (t) => !hechas.has(t.clave) && t.dependencias.every((d) => hechas.has(d)),
    )
    if (oleada.length === 0) {
      const resto = tareas.filter((t) => !hechas.has(t.clave)).map((t) => t.clave)
      return { errores: [`Hay un ciclo de dependencias entre: ${resto.join(', ')}.`], oleadas: [] }
    }
    oleada.forEach((t) => hechas.add(t.clave))
    oleadas.push(oleada)
  }

  // Dos tareas pueden coincidir en el tiempo si ninguna depende de la otra.
  const previas = new Map()
  for (const t of oleadas.flat()) {
    previas.set(t.clave, new Set(t.dependencias.flatMap((d) => [d, ...previas.get(d)])))
  }
  tareas.forEach((a, i) => {
    for (const b of tareas.slice(i + 1)) {
      if (previas.get(a.clave).has(b.clave) || previas.get(b.clave).has(a.clave)) continue
      const comunes = a.archivos.filter((f) => b.archivos.includes(f))
      if (comunes.length) {
        errores.push(`${a.clave} y ${b.clave} irían en paralelo y ambas tocan: ${comunes.join(', ')}.`)
      }
    }
  })
  return { errores, oleadas }
}

function validar(ruta) {
  const plan = leerPlan(ruta)
  const { errores, oleadas } = revisarPlan(plan)
  if (errores.length) fallar(`El plan tiene errores:\n- ${errores.join('\n- ')}`)
  const afk = plan.tareas.filter((t) => t.dependencias.length === 0)
  const ancho = Math.max(...oleadas.map((o) => o.length))
  console.log(
    `${plan.tareas.length} tareas · ${afk.length} AFK · ${oleadas.length} oleadas · máximo ${ancho} en paralelo`,
  )
  oleadas.forEach((oleada, i) => {
    console.log(`\nOleada ${i + 1} (${oleada.length})`)
    for (const t of oleada) {
      const deps = t.dependencias.length ? `depende de ${t.dependencias.join(', ')}` : 'AFK'
      const avisos = `${t.riesgo === 'alto' ? ' [RIESGO ALTO]' : ''}${t.decision ? ' [ESPERA DECISIÓN]' : ''}`
      console.log(`- ${t.clave}: ${t.titulo} [${deps}]${avisos}`)
    }
  })
  console.log(`\nAl terminar: ${plan.automerge === false ? 'deja abierto el PR a main' : 'se publica solo en main'}`)
  return { plan, oleadas }
}

// ---------- Issues ----------

const marca = (slug, clave) => `<!-- build:${slug}/${clave} -->`
const etiquetaPlan = (slug) => `build:${slug}`
const tieneEtiqueta = (issue, nombre) => issue.labels.some((l) => l.name === nombre)

function cuerpoDelIssue(slug, t, numeros) {
  const deps = t.dependencias.length
    ? t.dependencias.map((d) => `- [ ] #${numeros.get(d)}`).join('\n')
    : '**AFK**: no depende de ninguna tarea.'
  const referencias = t.referencias.length
    ? t.referencias
        .map((r) => `- **${r.enlace ? `[${r.nombre}](${r.enlace})` : r.nombre}**: ${r.detalle}`)
        .join('\n')
    : 'Sin interfaz.'
  const pruebas = t.pruebas
    .map((p) => `- [ ] ${p.caso ? `**${p.caso}** · ` : ''}\`${p.archivo}\`: ${p.espera}`)
    .join('\n')
  const archivos = t.archivos.map((a) => `\`${a}\``).join(', ')
  return [
    marca(slug, t.clave),
    ...(t.decision ? [`> **Espera una decisión:** ${t.decision.replaceAll('\n', '\n> ')}`] : []),
    `## Definición\n\n${t.definicion}`,
    `## Dependencias\n\n${deps}`,
    `## Descripción\n\n${t.descripcion}\n\n**Archivos:** ${archivos}\n\n**Riesgo:** ${t.riesgo}`,
    `## Referencias de diseño\n\n${referencias}`,
    `## Pruebas unitarias\n\n${pruebas}`,
  ].join('\n\n')
}

function dependenciasDe(issue) {
  const cuerpo = issue.body.replaceAll('\r', '')
  const seccion = cuerpo.match(/## Dependencias\n([\s\S]*?)(?=\n## |$)/)?.[1] ?? ''
  return [...seccion.matchAll(/^- \[[ x]\] #(\d+)/gm)].map((m) => Number(m[1]))
}

// Solo cuentan los issues de personas con permiso en el repositorio.
function issuesDelPlan(slug) {
  if (!ID.test(slug ?? '')) fallar('Falta el slug del build.')
  const etiqueta = encodeURIComponent(etiquetaPlan(slug))
  return listar(`issues?state=all&labels=${etiqueta}`).filter(
    (i) =>
      !i.pull_request &&
      DE_CONFIANZA.includes(i.author_association) &&
      i.body?.includes(`<!-- build:${slug}/`),
  )
}

function asegurarEtiquetas(slug) {
  const existentes = new Set(listar('labels').map((l) => l.name))
  const etiquetas = [
    [etiquetaPlan(slug), '1d76db', `Tareas del build ${slug}`],
    [DECISION, 'd93f0b', 'Espera una decisión del usuario'],
    [RIESGO_ALTO, 'b60205', 'Necesita dos revisiones independientes'],
    [EN_CURSO, 'fbca04', 'Un agente la está construyendo'],
  ]
  for (const [name, color, description] of etiquetas) {
    if (!existentes.has(name)) api('POST', 'labels', { name, color, description })
  }
}

function quitarEtiqueta(numero, nombre) {
  try {
    api('DELETE', `issues/${numero}/labels/${encodeURIComponent(nombre)}`)
  } catch (e) {
    if (!String(e.stderr).includes('404')) throw e
  }
}

function crear(ruta) {
  const { plan, oleadas } = validar(ruta)
  const { slug } = plan
  asegurarEtiquetas(slug)
  const publicados = issuesDelPlan(slug)
  const numeros = new Map()
  console.log('\nPublicando')
  // Por oleadas: las AFK salen primero y cada dependencia ya tiene número.
  for (const t of oleadas.flat()) {
    const previo = publicados.find((i) => i.body.includes(marca(slug, t.clave)))
    const title = `[${slug}] ${t.titulo}`
    const body = cuerpoDelIssue(slug, t, numeros)
    if (!previo) {
      const labels = [etiquetaPlan(slug)]
      if (t.riesgo === 'alto') labels.push(RIESGO_ALTO)
      if (t.decision) labels.push(DECISION)
      const { number, html_url } = api('POST', 'issues', { title, body, labels })
      numeros.set(t.clave, number)
      console.log(`- #${number} creado: ${t.clave} ${html_url}`)
      continue
    }
    numeros.set(t.clave, previo.number)
    if (previo.state === 'closed') {
      console.log(`- #${previo.number} ya completado: ${t.clave}`)
      continue
    }
    const cambio = previo.title !== title || previo.body.replaceAll('\r', '') !== body
    if (cambio) api('PATCH', `issues/${previo.number}`, { title, body })
    if (t.riesgo === 'alto' && !tieneEtiqueta(previo, RIESGO_ALTO)) {
      api('POST', `issues/${previo.number}/labels`, { labels: [RIESGO_ALTO] })
    }
    if (t.riesgo !== 'alto' && tieneEtiqueta(previo, RIESGO_ALTO)) quitarEtiqueta(previo.number, RIESGO_ALTO)
    if (t.decision && !tieneEtiqueta(previo, DECISION)) {
      api('POST', `issues/${previo.number}/labels`, { labels: [DECISION] })
    }
    // Sin cambios en el JSON, la decisión pudo pedirla un trabajador: se conserva.
    if (!t.decision && cambio && tieneEtiqueta(previo, DECISION)) {
      quitarEtiqueta(previo.number, DECISION)
    }
    console.log(`- #${previo.number} ${cambio ? 'actualizado' : 'sin cambios'}: ${t.clave}`)
  }
}

// ---------- Estado y reserva ----------

const ramaDe = (slug, numero) => `claude/build-${slug}-${numero}`
const PAUSA = 'Pausa #'

function ramasReservadas(slug) {
  const prefijo = `refs/remotes/origin/claude/build-${slug}-`
  git('fetch', '--prune', 'origin')
  const formato = '%(refname) %(objectname) %(committerdate:unix) %(contents:subject)'
  const salida = git('for-each-ref', `--format=${formato}`, 'refs/remotes/origin/claude/')
  const ramas = new Map()
  for (const linea of salida.split('\n')) {
    const [ref, sha, fecha, ...asunto] = linea.split(' ')
    const numero = ref.startsWith(prefijo) ? ref.slice(prefijo.length) : ''
    if (!/^\d+$/.test(numero)) continue
    const horas = (Date.now() / 1000 - fecha) / 3600
    const libre = horas >= HORAS_ABANDONO || asunto.join(' ').startsWith(PAUSA)
    ramas.set(Number(numero), { sha, horas, libre })
  }
  return ramas
}

function calcularEstado(slug) {
  const issues = issuesDelPlan(slug)
  if (issues.length === 0) fallar(`No hay issues del build «${slug}».`)
  const cerrados = new Set(issues.filter((i) => i.state === 'closed').map((i) => i.number))
  const abiertos = issues.filter((i) => i.state === 'open')
  const ramas = ramasReservadas(slug)
  const grupos = { disponibles: [], enCurso: [], decision: [], esperan: [], cerrados, abiertos }
  for (const i of abiertos) {
    const rama = ramas.get(i.number)
    const faltan = dependenciasDe(i).filter((d) => !cerrados.has(d))
    const tarea = { numero: i.number, titulo: i.title, body: i.body, rama, faltan }
    if (tieneEtiqueta(i, DECISION)) grupos.decision.push(tarea)
    else if (faltan.length) grupos.esperan.push(tarea)
    else if (rama && !rama.libre) grupos.enCurso.push(tarea)
    else grupos.disponibles.push(tarea)
  }
  // Primero lo que encabeza la cadena más larga: es lo que más trabajo desbloquea.
  const largo = new Map()
  const cadena = (numero) => {
    if (!largo.has(numero)) {
      const hijos = abiertos.filter((i) => dependenciasDe(i).includes(numero))
      largo.set(numero, 1 + Math.max(0, ...hijos.map((h) => cadena(h.number))))
    }
    return largo.get(numero)
  }
  grupos.disponibles.sort((a, b) => cadena(b.numero) - cadena(a.numero) || a.numero - b.numero)
  return grupos
}

function estado(slug) {
  const g = calcularEstado(slug)
  console.log(
    `${g.cerrados.size} completadas · ${g.disponibles.length} disponibles · ${g.enCurso.length} en curso · ` +
      `${g.esperan.length} con dependencias pendientes · ${g.decision.length} en decisión`,
  )
  const mostrar = (nombre, tareas, nota) => {
    if (tareas.length) console.log(`\n${nombre}`)
    for (const t of tareas) console.log(`- #${t.numero} ${t.titulo}${nota(t)}`)
  }
  mostrar('Disponibles', g.disponibles, (t) => (t.rama ? ' (retoma trabajo previo)' : ''))
  mostrar('En curso', g.enCurso, (t) => ` (último commit hace ${t.rama.horas.toFixed(1)} h)`)
  mostrar('Esperan', g.esperan, (t) => ` (faltan ${t.faltan.map((n) => `#${n}`).join(', ')})`)
  mostrar('En decisión', g.decision, () => '')
}

// Añade un commit vacío solo si nadie movió la rama desde que se leyó. GitHub
// lo resuelve de forma atómica, así que entre varios agentes gana uno solo.
function marcarRama(rama, shaPrevio, padre, mensaje) {
  const commit = git('commit-tree', `${padre}^{tree}`, '-p', padre, '-m', mensaje)
  const condicion = `--force-with-lease=refs/heads/${rama}:${shaPrevio ?? ''}`
  try {
    git('push', condicion, 'origin', `${commit}:refs/heads/${rama}`)
    return true
  } catch (e) {
    if (/stale info|\[(remote )?rejected\]|cannot lock ref/i.test(String(e.stderr))) return false
    throw e
  }
}

function tomar(slug) {
  if (git('status', '--porcelain', '--untracked-files=no')) {
    fallar('Hay cambios sin commitear. Termina o guarda la tarea actual antes de tomar otra.')
  }
  const g = calcularEstado(slug)
  for (const tarea of g.disponibles) {
    const rama = ramaDe(slug, tarea.numero)
    const previo = tarea.rama?.sha
    const padre = previo ?? git('rev-parse', `refs/remotes/origin/build/${slug}`)
    if (!marcarRama(rama, previo, padre, `Reserva #${tarea.numero} (${randomUUID()})`)) continue
    git('fetch', 'origin')
    git('checkout', '-B', rama, `refs/remotes/origin/${rama}`)
    api('POST', `issues/${tarea.numero}/labels`, { labels: [EN_CURSO] })
    console.log(`Tomaste #${tarea.numero} en la rama ${rama}${previo ? ' (tiene trabajo previo)' : ''}`)
    console.log(`\n# ${tarea.titulo}\n\n${tarea.body}`)
    return
  }
  console.log(
    g.abiertos.length
      ? `No hay tareas disponibles ahora. Quedan ${g.abiertos.length} abiertas: en curso, con dependencias o en decisión.`
      : 'Build terminado: todas las tareas están completadas.',
  )
}

function issueAbierto(slug, numero) {
  const issue = issuesDelPlan(slug).find((i) => i.number === Number(numero))
  if (!issue) fallar(`#${numero} no es una tarea del build «${slug}».`)
  if (issue.state !== 'open') fallar(`#${numero} ya está cerrado.`)
  return issue
}

// Las pruebas del issue deben contar de verdad: en un archivo nuevo no vale
// dejarlas pendientes, omitidas o marcadas como fallo esperado.
function revisarPruebasDelIssue(issue, base) {
  const seccion = issue.body.replaceAll('\r', '').split('## Pruebas unitarias\n')[1] ?? ''
  const archivos = new Set([...seccion.matchAll(/^- \[[ x]\] .*?`([^`]+)`:/gm)].map((m) => m[1]))
  for (const archivo of archivos) {
    if (!existsSync(archivo)) fallar(`Falta el archivo de pruebas del issue: ${archivo}.`)
    if (git('ls-tree', base, '--', archivo)) continue
    if (/\b(?:it|test|describe)\.(?:fails|todo|skip|only)\b/.test(readFileSync(archivo, 'utf8'))) {
      fallar(`${archivo} tiene pruebas pendientes, omitidas o con fallo esperado.`)
    }
  }
}

function comprobarAntesDeIntegrar(slug, issue, rama, pr) {
  process.chdir(git('rev-parse', '--show-toplevel'))
  git('fetch', 'origin')
  const base = `refs/remotes/origin/build/${slug}`
  const head = git('rev-parse', 'HEAD')
  if (git('branch', '--show-current') !== rama) fallar(`Cambia a la rama ${rama}.`)
  if (git('status', '--porcelain')) fallar('Hay archivos sin commitear.')
  if (head !== git('rev-parse', `refs/remotes/origin/${rama}`) || head !== pr.head.sha) {
    fallar('El PR no tiene tu último commit: súbelo.')
  }
  if (git('merge-base', base, 'HEAD') !== git('rev-parse', base)) {
    fallar(`build/${slug} avanzó: tráela a tu rama con un merge y vuelve a comprobar.`)
  }
  const necesarias = tieneEtiqueta(issue, RIESGO_ALTO) ? 2 : 1
  const tiene = aprobaciones()
  if (tiene < necesarias) {
    fallar(
      `Este cambio tiene ${tiene} de ${necesarias} aprobaciones. Lanza build-reviewer sobre el código ya commiteado; si cambió después, hace falta otra revisión.`,
    )
  }
  revisarPruebasDelIssue(issue, base)
  comprobaciones()
  return head
}

function comprobaciones() {
  for (const orden of ['npm test', 'npm run lint', 'npm run build']) {
    console.log(`\n> ${orden}`)
    try {
      execSync(orden, { stdio: 'inherit' })
    } catch {
      fallar(`Falla «${orden}»: no se integra nada.`)
    }
  }
}

function integrar(slug, numero, pr) {
  if (!pr) fallar('Uso: integrar <slug> <issue> <pr>')
  const issue = issueAbierto(slug, numero)
  const rama = ramaDe(slug, issue.number)
  const datos = api('GET', `pulls/${Number(pr)}`)
  if (datos.base.ref !== `build/${slug}` || datos.head.ref !== rama) {
    fallar(`El PR #${pr} no va de ${rama} a build/${slug}.`)
  }
  // Si ya se integró y falló el cierre, repetir el comando solo lo completa.
  if (!datos.merged) {
    const sha = comprobarAntesDeIntegrar(slug, issue, rama, datos)
    try {
      // Con mensaje propio: el de GitHub copiaría los commits de la rama, con
      // cualquier línea de atribución que lleven.
      api('PUT', `pulls/${Number(pr)}/merge`, {
        merge_method: 'squash',
        sha,
        commit_title: `${issue.title.replace(`[${slug}] `, '')} (#${pr})`,
        commit_message: `Tarea #${issue.number} del build ${slug}.`,
      })
    } catch (e) {
      if (!/HTTP 40[59]/.test(String(e.stderr))) throw e
      fallar(`GitHub no pudo integrar el PR #${pr}. Trae build/${slug} a tu rama, resuelve y repite.`)
    }
  }
  api('POST', `issues/${issue.number}/comments`, {
    body: `Completada en #${pr}: pruebas en verde y revisión aprobada.`,
  })
  quitarEtiqueta(issue.number, EN_CURSO)
  api('PATCH', `issues/${issue.number}`, { state: 'closed', state_reason: 'completed' })
  console.log(`\n#${issue.number} integrada y completada.`)
}

// Lleva build/<slug> a main, es decir, a producción. Sin CI, lo que protege es
// comprobar aquí el resultado final ya unido a main.
function publicar(slug) {
  process.chdir(git('rev-parse', '--show-toplevel'))
  if (git('status', '--porcelain')) fallar('Hay archivos sin commitear.')
  const issues = issuesDelPlan(slug)
  if (issues.length === 0) fallar(`No hay issues del build «${slug}».`)
  const abiertos = issues.filter((i) => i.state === 'open')
  if (abiertos.length) fallar(`Faltan tareas: ${abiertos.map((i) => `#${i.number}`).join(', ')}.`)

  const rama = `build/${slug}`
  git('fetch', 'origin')
  git('checkout', '--detach', `refs/remotes/origin/${rama}`)
  if (git('rev-list', '--count', 'HEAD..refs/remotes/origin/main') !== '0') {
    try {
      git('merge', '--no-edit', 'refs/remotes/origin/main')
    } catch {
      git('merge', '--abort')
      fallar(`main avanzó y choca con ${rama}. Une main en ${rama}, resuelve, súbela y repite.`)
    }
    git('push', 'origin', `HEAD:refs/heads/${rama}`)
  }
  const sha = git('rev-parse', 'HEAD')
  if (git('rev-parse', 'HEAD^{tree}') === git('rev-parse', 'refs/remotes/origin/main^{tree}')) {
    console.log('main ya tiene todo el build.')
    return
  }
  if (existsSync('package-lock.json')) execSync('npm ci', { stdio: 'inherit' })
  comprobaciones()

  const altos = issues.filter((i) => tieneEtiqueta(i, RIESGO_ALTO))
  const lista = (grupo) => grupo.map((i) => `- #${i.number} ${i.title}`).join('\n') || '- Ninguna'
  const body = `## Tareas\n\n${lista(issues)}\n\n## Riesgo alto\n\n${lista(altos)}\n\nPruebas, lint y compilación en verde en ${sha}.`
  const dueno = repo().split('/')[0]
  const abierto = api('GET', `pulls?state=open&base=main&head=${dueno}:${encodeURIComponent(rama)}`)[0]
  const pr = abierto ?? api('POST', 'pulls', { title: `Build ${slug}`, head: rama, base: 'main', body })

  const ruta = `.claude/builds/${slug}.json`
  if (existsSync(ruta) && leerPlan(ruta).automerge === false) {
    console.log(`\nPR listo para el usuario: ${pr.html_url}`)
    return
  }
  try {
    api('PUT', `pulls/${pr.number}/merge`, { merge_method: 'merge', sha })
  } catch (e) {
    if (!/HTTP 40[59]/.test(String(e.stderr))) throw e
    fallar(`GitHub no pudo integrar el PR #${pr.number}. Repite «publicar» para volver a comprobarlo.`)
  }
  console.log(`\nPublicado en main: ${pr.html_url}`)
}

function bloquear(slug, numero, motivo) {
  if (!motivo) fallar('Uso: bloquear <slug> <issue> "motivo"')
  const issue = issueAbierto(slug, numero)
  api('POST', `issues/${issue.number}/comments`, { body: `**Espera una decisión:** ${motivo}` })
  api('POST', `issues/${issue.number}/labels`, { labels: [DECISION] })
  quitarEtiqueta(issue.number, EN_CURSO)
  // La pausa libera la rama: al responderse la decisión, otro agente la retoma.
  const sha = ramasReservadas(slug).get(issue.number)?.sha
  if (sha) marcarRama(ramaDe(slug, issue.number), sha, sha, `${PAUSA}${issue.number}`)
  console.log(`#${issue.number} queda en decisión. Sigue con otra tarea.`)
}

const comandos = { validar, crear, estado, tomar, integrar, bloquear, publicar }
const [comando, ...args] = process.argv.slice(2)
try {
  if (!Object.hasOwn(comandos, comando ?? '')) {
    fallar(
      'Uso: build.mjs validar|crear <json> · estado|tomar|publicar <slug> · integrar <slug> <issue> <pr> · bloquear <slug> <issue> "motivo"',
    )
  }
  comandos[comando](...args)
} catch (e) {
  console.error(e instanceof ErrorDeUso ? e.message : `${e.message}\n${e.stderr ?? ''}`)
  process.exitCode = 1
}
