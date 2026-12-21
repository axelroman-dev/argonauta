<!-- Un botón que pide confirmar ahí mismo, con lo que va a pasar; escribir: el texto que hay que escribir para poder hacerlo -->
<script>
  import { t } from './textos.js'
  let { texto, nota, hacer, escribir = '', peligro = false } = $props()
  let abierto = $state(false), escrito = $state(''), ocupado = $state(false)
  const si = async e => { e.preventDefault(); ocupado = true; try { await hacer() } finally { ocupado = abierto = false; escrito = '' } }
  const enfocar = n => n.focus()
</script>

{#if abierto}
  <form class="confirmar" onsubmit={si} onkeydown={e => { if (e.key === 'Escape') abierto = false }}>
    <p>{nota}</p>
    {#if escribir}<input bind:value={escrito} placeholder={escribir} aria-label={escribir} autocomplete="off" spellcheck="false" use:enfocar>{/if}
    <button class={peligro ? 'peligro' : 'pri'} disabled={ocupado || (escribir && escrito.trim().toLowerCase() !== escribir)}>{peligro ? texto : t('confirmar')}</button>
    <button type="button" onclick={() => abierto = false}>{t('cancelar')}</button>
  </form>
{:else}
  <button class:rojo={peligro} onclick={() => abierto = true}>{texto}</button>
{/if}
