// Corre en cada página (preload de las sesiones, perfiles.js): navigator.credentials.get y create con las passkeys del gestor de contraseñas (el propio, Bitwarden o KeePassXC)
// (passkeys.js hace lo del autenticador en main). Sin gestor encendido, o si main contesta null (sin passkeys para el sitio, un
// iframe), sigue lo de Electron. Lo que cruza a main va en base64url; aquí se arman los PublicKeyCredential que esperan las páginas.
const { contextBridge, ipcRenderer } = require('electron')

contextBridge.executeInMainWorld({
  func: pedir => { // en el mundo de la página; pedir(op, datos) -> promesa con la respuesta de main
    const C = window.CredentialsContainer?.prototype, PKC = window.PublicKeyCredential
    if (!C || !navigator.credentials) return
    const get = C.get, create = C.create
    let activo = null; const hay = () => activo ||= pedir('activo').catch(() => false)
    const b64u = v => { const u = v instanceof ArrayBuffer ? new Uint8Array(v) : new Uint8Array(v.buffer, v.byteOffset, v.byteLength); let s = ''; for (const c of u) s += String.fromCharCode(c); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') }
    const ab = s => { const b = atob(s.replace(/-/g, '+').replace(/_/g, '/')), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u.buffer }
    const val = (o, v) => ({ value: v, enumerable: true })
    // los métodos, como en Chrome: la página puede reemplazarlos (en Chrome viven en el prototipo). GitHub (webauthn-json) hace
    // credencial.toJSON = …, y con una propiedad de solo lectura eso fallaba en modo estricto
    const met = f => ({ value: f, writable: true, configurable: true })
    const credencial = (r, resp, extra) => {
      const c = Object.create(PKC?.prototype || Object.prototype, { id: val(0, r.id), rawId: val(0, ab(r.id)), type: val(0, 'public-key'), response: val(0, resp), authenticatorAttachment: val(0, 'platform') })
      Object.defineProperties(c, { getClientExtensionResults: met(() => ({})),
        toJSON: met(() => ({ id: r.id, rawId: r.id, type: 'public-key', authenticatorAttachment: 'platform', clientExtensionResults: {}, response: extra })) })
      return c
    }
    const error = n => new DOMException(n === 'NotAllowedError' ? 'The operation either timed out or was not allowed.' : n === 'InvalidStateError' ? 'The authenticator was previously registered.' : 'The relying party ID is not a registrable domain suffix of the current domain.', n)
    const esperar = (p, signal) => !signal ? p : new Promise((ok, no) => { // signal: la página puede cancelarlo
      if (signal.aborted) return no(signal.reason ?? new DOMException('The operation was aborted.', 'AbortError'))
      signal.addEventListener('abort', () => no(signal.reason ?? new DOMException('The operation was aborted.', 'AbortError')), { once: true }); p.then(ok, no)
    })
    C.get = async function (o) {
      const k = o?.publicKey; if (!k || !await hay()) return get.call(this, o)
      // el autocompletado de passkeys (mediation: conditional) no existe aquí: queda esperando hasta que la página lo cancele
      if (o.mediation === 'conditional') return esperar(new Promise(() => {}), o.signal)
      const r = await esperar(pedir('get', { challenge: b64u(k.challenge), rpId: k.rpId, allow: (k.allowCredentials || []).map(c => b64u(c.id)), uv: k.userVerification, timeout: k.timeout }), o.signal)
      if (r === null) return get.call(this, o)
      if (r.error) throw error(r.error)
      const resp = Object.create(window.AuthenticatorAssertionResponse?.prototype || Object.prototype, { clientDataJSON: val(0, ab(r.clientDataJSON)), authenticatorData: val(0, ab(r.authenticatorData)), signature: val(0, ab(r.signature)), userHandle: val(0, r.userHandle ? ab(r.userHandle) : null) })
      return credencial(r, resp, { clientDataJSON: r.clientDataJSON, authenticatorData: r.authenticatorData, signature: r.signature, userHandle: r.userHandle || undefined })
    }
    C.create = async function (o) {
      const k = o?.publicKey; if (!k || !await hay()) return create.call(this, o)
      const a = k.authenticatorSelection || {}
      const r = await esperar(pedir('create', { challenge: b64u(k.challenge), rp: { id: k.rp?.id, name: k.rp?.name }, user: { id: k.user?.id && b64u(k.user.id), name: k.user?.name, displayName: k.user?.displayName },
        algs: (k.pubKeyCredParams || []).map(p => p.alg), exclude: (k.excludeCredentials || []).map(c => b64u(c.id)), residentKey: a.residentKey, requireResidentKey: a.requireResidentKey, uv: a.userVerification, timeout: k.timeout }), o.signal)
      if (r === null) return create.call(this, o)
      if (r.error) throw error(r.error)
      const resp = Object.create(window.AuthenticatorAttestationResponse?.prototype || Object.prototype, { clientDataJSON: val(0, ab(r.clientDataJSON)), attestationObject: val(0, ab(r.attestationObject)) })
      Object.defineProperties(resp, { getTransports: met(() => ['internal', 'hybrid']), getAuthenticatorData: met(() => ab(r.authenticatorData)),
        getPublicKey: met(() => ab(r.publicKey)), getPublicKeyAlgorithm: met(() => r.alg ?? -7) })
      return credencial(r, resp, { clientDataJSON: r.clientDataJSON, attestationObject: r.attestationObject, authenticatorData: r.authenticatorData, publicKey: r.publicKey, publicKeyAlgorithm: r.alg ?? -7, transports: ['internal', 'hybrid'] })
    }
    if (PKC) { // con Bitwarden, hay un autenticador «de la plataforma»; el autocompletado, no
      const uv = PKC.isUserVerifyingPlatformAuthenticatorAvailable, cm = PKC.isConditionalMediationAvailable
      PKC.isUserVerifyingPlatformAuthenticatorAvailable = async () => await hay() || (uv ? uv.call(PKC) : false)
      if (cm) PKC.isConditionalMediationAvailable = async () => await hay() ? false : cm.call(PKC)
    }
  },
  args: [(op, o) => ipcRenderer.invoke('arg:passkey', op, o)],
})
