<script>
  import { api } from './api.js'
  import Confirmar from './Confirmar.svelte'
  import Cuenta from './Cuenta.svelte'
  import { error, hace, t } from './textos.js'
  let d = $state(null), dentro = $state(null), fallo = $state(''), clave = $state(''), correo = $state(''), codigo = $state(''), copiado = $state(false), ocupado = $state(false)
  const cargar = async () => { d = await api('GET', 'todo'); dentro = true }
  // Hace algo, relee la lista y dice lo que falle; si la sesión se cerró, vuelve a la entrada
  const accion = async (f, relee = true) => {
    fallo = ''
    try { await f(); if (relee) await cargar() } catch (e) {
      fallo = error(e); if (e.message === 'sesion') { dentro = false; d = null; codigo = '' } else if (e.message === 'no') await cargar().catch(() => {})
    }
  }
  const entrar = async e => { e.preventDefault(); ocupado = true; await accion(() => api('POST', 'entrar', { contrasena: clave })); ocupado = false; if (dentro) clave = '' }
  const salir = () => accion(async () => { await api('POST', 'salir'); dentro = false; d = null; codigo = '' }, false)
  const invitar = e => { e.preventDefault(); copiado = false; return accion(async () => { codigo = (await api('POST', 'invitaciones', { correo })).codigo; correo = '' }) }
  const copiar = async () => { try { await navigator.clipboard.writeText(codigo); copiado = true } catch {} }
  const enfocar = n => n.focus()
  cargar().catch(e => { dentro = false; if (e.message !== 'sesion') fallo = error(e) })
</script>

{#if dentro === false}
  <main class="entrada">
    <h1>argonauta-server</h1>
    <form onsubmit={entrar}>
      <label for="clave">{t('contrasena')}</label>
      <input id="clave" type="password" bind:value={clave} autocomplete="current-password" required use:enfocar>
      <button class="pri" disabled={ocupado}>{t('entrar')}</button>
    </form>
    <p class="fallo" role="alert">{fallo}</p>
  </main>
{:else if d}
  <main>
    <header><h1>argonauta-server <small>{d.version}</small></h1><button onclick={salir}>{t('salir')}</button></header>
    <p class="fallo" role="alert">{fallo}</p>
    <h2>{t('cuentas')}</h2>
    {#each d.cuentas as c (c.correo)}<Cuenta cuenta={c} {accion} />{:else}<p class="nada">{t('sinCuentas')}</p>{/each}
    <h2>{t('invitaciones')}</h2>
    <section class="tarjeta">
      <form class="invitar" onsubmit={invitar}>
        <input type="email" bind:value={correo} placeholder={t('paraCorreo')} aria-label={t('paraCorreo')}>
        <button class="pri">{t('invitar')}</button>
      </form>
      <p class="nota">{t('invitarNota')}</p>
      {#if codigo}
        <div class="codigo"><span>{t('codigo')}</span><code>{codigo}</code><button onclick={copiar}>{copiado ? t('copiado') : t('copiar')}</button><small>{t('codigoNota')}</small></div>
      {/if}
      {#each d.invitaciones as i (i.id)}
        <div class="fila"><b>{i.correo ?? t('cualquiera')}</b><span>{t('vence')} {hace(i.vence)}</span><button onclick={() => accion(() => api('DELETE', 'invitaciones/' + i.id))}>{t('anular')}</button></div>
      {/each}
    </section>
    <p class="nota">{t('cifrado')}</p>
  </main>
{/if}
