// La batería entera en paralelo: `bun run prueba:todo` (los argumentos van a Electron: en el sandbox de Claude, --no-sandbox
// --no-zygote --disable-gpu --in-process-gpu). Parte pruebas.js en tramos (GRUPOS=5), cada uno en su proceso, y vuelve a
// correr de a una las que fallan: el foco y el portapapeles son de todo el escritorio y los tramos se los disputan.
const { spawn } = require('child_process'), os = require('os'), path = require('path')
const electron = require('electron'), N = +process.env.GRUPOS || Math.max(1, Math.min(5, Math.floor(os.cpus().length / 2)))
const LIMITE = 240000

const correr = env => new Promise(fin => {
  const p = spawn(electron, [path.join(__dirname, 'pruebas.js'), ...process.argv.slice(2)], { env: { ...process.env, ...env } }); let out = '', tarde = false
  const t = setTimeout(() => { tarde = true; p.kill('SIGKILL') }, LIMITE)
  for (const s of [p.stdout, p.stderr]) s.setEncoding('utf8').on('data', d => out += d)
  p.on('close', code => { clearTimeout(t); fin({ code, tarde, out, bien: out.match(/^✓ .*/gm)?.length || 0, mal: out.match(/^✗ .*/gm) || [], notas: out.match(/^ {2}\(.*/gm) || [] }) })
})
const NOMBRES = [...require('fs').readFileSync(path.join(__dirname, 'pruebas.js'), 'utf8').matchAll(/^ +await check\((?:'((?:[^'\\]|\\.)*)'|"([^"]*)"|`([^`]*)`)/gm)].map(m => (m[1] ?? m[2] ?? m[3]).replace(/\\(.)/g, '$1'))
const seg = t => `${Math.round((Date.now() - t) / 1000)} s`

;(async () => {
  const t = Date.now(); let bien = 0, fallos = 0; const repetir = []
  await Promise.all(Array.from({ length: N }, async (_, i) => {
    const r = await correr({ GRUPO: `${i + 1}/${N}` }); bien += r.bien
    console.log([`tramo ${i + 1}/${N}: ${r.bien} bien, ${r.mal.length} mal · ${seg(t)}`, ...r.mal, ...r.notas].join('\n'))
    for (const m of r.mal) { const n = NOMBRES.filter(n => m.startsWith(`✗ ${n}: `)).sort((a, b) => b.length - a.length)[0]; if (n) repetir.push(n); else fallos++ } // sin nombre: se cortó
    if (r.tarde || (r.code && !r.mal.length)) { fallos++; console.log(`✗ el tramo ${i + 1} ${r.tarde ? 'no terminó a tiempo' : `salió con ${r.code}`}:\n${r.out.slice(-1500)}`) }
  }))
  if (repetir.length) console.log(`\nde a una, las ${repetir.length} que fallaron:`)
  for (const n of repetir) {
    const r = await correr({ SOLO: `^${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$` }), ok = r.bien === 1 && !r.mal.length
    ok ? bien++ : fallos++; console.log([ok ? `✓ ${n} (sola sí pasa)` : r.mal[0] || `✗ ${n}: no corrió`, ...r.notas].join('\n'))
  }
  console.log(`\n${bien} bien, ${fallos} mal · ${seg(t)}`); process.exit(fallos ? 1 : 0)
})()
