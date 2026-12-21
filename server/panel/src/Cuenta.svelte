<!-- Una cuenta: al abrirla, sus equipos y sus versiones -->
<script>
  import { api } from './api.js'
  import Confirmar from './Confirmar.svelte'
  import { fecha, hace, peso, t } from './textos.js'
  let { cuenta, accion } = $props()
  let d = $state(null)
  const ruta = $derived('cuentas/' + encodeURIComponent(cuenta.correo))
  const cargar = async () => { d = await api('GET', ruta) }
  // Hace algo y vuelve a leer la cuenta y la lista
  const luego = f => accion(async () => { try { await f() } finally { await cargar() } })
</script>

<details class="tarjeta" ontoggle={e => { if (e.currentTarget.open) accion(cargar, false) }}>
  <summary>
    <strong>{cuenta.correo}</strong>
    <span>{cuenta.equipos === 1 ? t('equipo1') : t('equipoN', { n: cuenta.equipos })} · {t('ultima')}: {hace(cuenta.fecha)}</span>
  </summary>
  {#if d}
    <h3>{t('equipos')}</h3>
    {#each d.equipos as e (e.id)}
      <div class="fila"><b>{e.nombre}</b><span title={fecha(e.visto)}>{t('visto')} {hace(e.visto)}</span>
        <Confirmar texto={t('cerrar')} nota={t('cerrarNota')} hacer={() => luego(() => api('DELETE', 'equipos/' + e.id))} /></div>
    {:else}<p class="nada">{t('sinEquipos')}</p>{/each}
    <h3>{t('versiones')}</h3>
    <div class="versiones">
      {#each d.copias as v, i (v.version)}
        <div class="fila"><b>{v.version}</b><span>{fecha(v.fecha)} · {v.equipo} · {peso(v.bytes)}</span>
          {#if i}<Confirmar texto={t('restaurar')} nota={t('restaurarNota', { n: v.version })} hacer={() => luego(() => api('POST', ruta + '/restaurar', { version: v.version }))} />
          {:else}<em>{t('actual')}</em>{/if}</div>
      {:else}<p class="nada">{t('sinVersiones')}</p>{/each}
    </div>
    <div class="pie"><span>{t('creada')} {fecha(cuenta.creada)}</span>
      <Confirmar peligro texto={t('borrar')} nota={t('borrarNota')} escribir={cuenta.correo} hacer={() => accion(() => api('DELETE', ruta))} /></div>
  {/if}
</details>
