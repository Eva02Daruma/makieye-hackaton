import FaceDetector from './components/reactWebCam'
import './App.css'
import AgentChatUI from './components/agentUI/agentUI'
import { useEffect, useState } from 'react'
import PoweredByInfo from './components/poweredByinfo'
import FaceSummaryPanel from './components/FaceSummaryPanel'
import SkinTonePanel from './components/SkinTonePanel'
import { subscribeOpenLogin } from './events/ui'

function App() {
  const [showPowered, setShowPowered] = useState(false)
  const [showLogin, setShowLogin] = useState(false)
  const [showProfile, setShowProfile] = useState(false)
  const [userId, setUserId] = useState<string | null>(null)
  const [userName, setUserName] = useState<string>("")
  const [userProfile, setUserProfile] = useState<any>(null)
  const [loginEmail, setLoginEmail] = useState("")
  const [loginPassword, setLoginPassword] = useState("")
  const [loginMode, setLoginMode] = useState<'login'|'signup'>('login')
  const [loginBusy, setLoginBusy] = useState(false)
  const [loginError, setLoginError] = useState<string | null>(null)
  useEffect(() => {
    document.documentElement.classList.add('dark')
    document.documentElement.classList.remove('light')
  }, [])
  useEffect(() => {
    fetch('/api/session/me', { credentials: 'include' })
      .then(r=>r.json())
      .then(d=>{ 
        setUserId(d?.userId ?? null); 
        if (d?.userId) { 
          try{ 
            localStorage.setItem('makieye_user_id', d.userId);
            const storedName = localStorage.getItem('makieye_user_name');
            if (storedName) setUserName(storedName);
          }catch{}
        }
      })
      .catch(()=>{})
    const off = subscribeOpenLogin(() => setShowLogin(true))
    return () => { off() }
  }, [])
  const doLogin = async () => {
    setLoginBusy(true)
    setLoginError(null)
    try {
      const res = await fetch('/api/session/login', { method:'POST', headers:{'Content-Type':'application/json'}, credentials: 'include', body: JSON.stringify({ email: loginEmail || undefined, password: loginPassword }) })
      if (res.ok) {
        const data = await res.json().catch(()=>({}))
        const id = data?.userId || ''
        setUserId(id || null)
        const name = loginEmail.split('@')[0] || 'Usuario'
        setUserName(name)
        try { 
          if (id) localStorage.setItem('makieye_user_id', id);
          localStorage.setItem('makieye_user_name', name);
        } catch {}
        setShowLogin(false)
        setLoginEmail('')
        setLoginPassword('')
        return
      }
      setLoginError(`No se pudo iniciar sesión (${res.status})`)
    } catch (e) {
      setLoginError('Sin conexión con el servidor')
      try {
        const id = (crypto as any)?.randomUUID ? (crypto as any).randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`
        setUserId(id)
        try { localStorage.setItem('makieye_user_id', id) } catch {}
        setShowLogin(false)
        setLoginEmail('')
        setLoginPassword('')
      } catch {}
    } finally {
      setLoginBusy(false)
    }
  }
  const doSignup = async () => {
    setLoginBusy(true)
    setLoginError(null)
    try {
      const res = await fetch('/api/session/signup', { method:'POST', headers:{'Content-Type':'application/json'}, credentials: 'include', body: JSON.stringify({ email: loginEmail || undefined, password: loginPassword }) })
      if (res.ok) {
        const data = await res.json().catch(()=>({}))
        const id = data?.userId || ''
        setUserId(id || null)
        const name = loginEmail.split('@')[0] || 'Usuario'
        setUserName(name)
        try { 
          if (id) localStorage.setItem('makieye_user_id', id);
          localStorage.setItem('makieye_user_name', name);
        } catch {}
        setShowLogin(false)
        setLoginEmail('')
        setLoginPassword('')
        return
      }
      setLoginError(`No se pudo crear la cuenta (${res.status})`)
    } catch (e) {
      setLoginError('Sin conexión con el servidor')
    } finally {
      setLoginBusy(false)
    }
  }
  const doLogout = async () => {
    await fetch('/api/session/logout', { method:'POST' }).catch(()=>{})
    setUserId(null)
    setUserName('')
    setUserProfile(null)
    try { 
      localStorage.removeItem('makieye_user_id');
      localStorage.removeItem('makieye_user_name');
    } catch {}
  }
  const openProfile = async () => {
    if (!userId) return
    try {
      console.log('Fetching profile for userId:', userId)
      const res = await fetch(`/api/profile/${userId}`)
      console.log('Profile response status:', res.status)
      if (res.ok) {
        const data = await res.json()
        console.log('Profile data:', data)
        setUserProfile(data)
        setShowProfile(true)
      } else if (res.status === 404) {
        // Profile doesn't exist yet, show empty profile
        console.log('Profile not found (404), showing empty profile')
        setUserProfile({ id: userId, shape: null, skinTone: null, undertone: null, eyeShape: null, notes: null })
        setShowProfile(true)
      } else {
        console.error('Error fetching profile:', res.status, await res.text())
      }
    } catch (error) {
      console.error('Error fetching profile:', error)
    }
  }

  return (
    <div className="relative min-h-dvh w-screen overflow-x-hidden bg-gradient-to-br from-neutral-900 via-neutral-950 to-black text-white">
      {/* Decorative overlay to avoid flat white feel */}
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(255,255,255,0.04),transparent_50%)]" />
      {/* Header */}
      <header className="border-b border-neutral-800/80 bg-neutral-950/70 backdrop-blur-sm sticky top-0 z-50">
        <div className="w-full px-4 md:px-8 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <h1 className="text-xl md:text-2xl font-bold">MakiEye</h1>
          </div>
          <div className="flex items-center gap-2 md:gap-3">
            {userId ? (
              <p className="hidden sm:block text-xs md:text-sm text-neutral-400">Bienvenido {userName}</p>
            ) : (
              <p className="hidden sm:block text-xs md:text-sm text-neutral-400">AI-Powered Makeup Guide</p>
            )}
            {userId ? (
              <>
                <button onClick={openProfile} className="rounded-md border border-neutral-700/70 bg-neutral-900/50 px-3 py-1.5 text-xs text-neutral-200 hover:bg-neutral-800/60 hover:border-neutral-500">Perfil</button>
                <button onClick={doLogout} className="rounded-md border border-neutral-700/70 bg-neutral-900/50 px-3 py-1.5 text-xs text-neutral-200 hover:bg-neutral-800/60 hover:border-neutral-500">Logout</button>
              </>
            ) : (
              <>
                <button onClick={() => { setLoginMode('login'); setShowLogin(true) }} className="rounded-md border border-neutral-700/70 bg-neutral-900/50 px-3 py-1.5 text-xs text-neutral-200 hover:bg-neutral-800/60 hover:border-neutral-500">Login</button>
                <button onClick={() => { setLoginMode('signup'); setShowLogin(true) }} className="rounded-md border border-neutral-700/70 bg-neutral-900/50 px-3 py-1.5 text-xs text-neutral-200 hover:bg-neutral-800/60 hover:border-neutral-500">Registro</button>
              </>
            )}
            <button onClick={() => setShowPowered(true)} className="rounded-md border border-neutral-700/70 bg-neutral-900/50 px-3 py-1.5 text-xs text-neutral-200 hover:bg-neutral-800/60 hover:border-neutral-500 transition-colors">Powered by</button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="w-full px-4 md:px-8 py-3 md:py-4 h-[calc(100dvh-64px)] overflow-hidden">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 md:gap-6 xl:gap-8 h-full">
          {/* Face Detection Section */}
          <section className="flex flex-col h-full min-h-0">
            <h2 className="text-lg md:text-xl font-semibold mb-4 text-neutral-100">
              Face Detection & Preview
            </h2>
            <div className="flex-1 min-h-0 grid grid-rows-[auto,1fr] gap-3">
              <div className="w-full max-h-[52dvh] overflow-hidden">
                <FaceDetector />
              </div>
              <div className="min-h-0 overflow-y-auto pr-1 space-y-3">
                <FaceSummaryPanel />
                <SkinTonePanel />
              </div>
            </div>
          </section>

          {/* Chat Agent Section */}
          <section className="flex flex-col h-full min-h-0">
            <h2 className="text-lg md:text-xl font-semibold mb-4 text-neutral-100">
              AI Assistant
            </h2>
            <div className="flex-1 min-h-0">
              <AgentChatUI userName={userName} userId={userId || undefined} />
            </div>
          </section>
        </div>
      </main>

      {/* Footer */}
      <footer className="border-t border-neutral-800 bg-neutral-900/50 mt-4 py-4">
        <div className="w-full px-4 md:px-8 text-center text-xs md:text-sm text-neutral-500">
          <p>MakiEye • Powered by Cloudflare Workers & AI</p>
        </div>
      </footer>

      {showPowered && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 backdrop-blur-sm">
          <div className="w-[92vw] max-w-2xl rounded-xl border border-neutral-800 bg-neutral-950/80 p-4 shadow-xl">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-neutral-200">Powered by</h3>
              <button
                onClick={() => setShowPowered(false)}
                className="rounded-md border border-neutral-700/70 bg-neutral-900/50 px-2.5 py-1 text-xs text-neutral-300 hover:bg-neutral-800/60 hover:border-neutral-500"
              >
                Cerrar
              </button>
            </div>
            <PoweredByInfo />
          </div>
        </div>
      )}
      {showLogin && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 backdrop-blur-sm">
          <div className="w-[92vw] max-w-sm rounded-xl border border-neutral-800 bg-neutral-950/80 p-4 shadow-xl">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-neutral-200">{loginMode === 'login' ? 'Iniciar sesión' : 'Crear cuenta'}</h3>
              <button onClick={() => setShowLogin(false)} className="rounded-md border border-neutral-700/70 bg-neutral-900/50 px-2.5 py-1 text-xs text-neutral-300 hover:bg-neutral-800/60 hover:border-neutral-500">Cerrar</button>
            </div>
            <div className="space-y-2">
              <input value={loginEmail} onChange={(e)=>setLoginEmail(e.target.value)} placeholder="Email" className="w-full rounded-md border border-neutral-700 bg-neutral-900/80 px-3 py-2 text-sm text-neutral-100 placeholder:text-neutral-400 outline-none focus:ring-2 focus:ring-neutral-600" />
              <input value={loginPassword} onChange={(e)=>setLoginPassword(e.target.value)} type="password" placeholder="Contraseña" className="w-full rounded-md border border-neutral-700 bg-neutral-900/80 px-3 py-2 text-sm text-neutral-100 placeholder:text-neutral-400 outline-none focus:ring-2 focus:ring-neutral-600" />
              {loginError && <div className="text-xs text-red-300">{loginError}</div>}
              {loginMode === 'login' ? (
                <button disabled={loginBusy} onClick={doLogin} className={`w-full rounded-md border ${loginBusy ? 'border-neutral-700 bg-neutral-800 text-neutral-400' : 'border-emerald-600/60 bg-emerald-600/70 hover:bg-emerald-600/80 text-white'} text-sm px-3 py-2`}>{loginBusy ? 'Iniciando…' : 'Iniciar sesión'}</button>
              ) : (
                <button disabled={loginBusy} onClick={doSignup} className={`w-full rounded-md border ${loginBusy ? 'border-neutral-700 bg-neutral-800 text-neutral-400' : 'border-blue-600/60 bg-blue-600/70 hover:bg-blue-600/80 text-white'} text-sm px-3 py-2`}>{loginBusy ? 'Creando…' : 'Crear cuenta'}</button>
              )}
              <div className="text-[11px] text-neutral-400 text-center">
                {loginMode === 'login' ? (
                  <button onClick={() => setLoginMode('signup')} className="underline decoration-neutral-600 hover:decoration-neutral-400">¿No tienes cuenta? Regístrate</button>
                ) : (
                  <button onClick={() => setLoginMode('login')} className="underline decoration-neutral-600 hover:decoration-neutral-400">¿Ya tienes cuenta? Inicia sesión</button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
      {showProfile && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 backdrop-blur-sm">
          <div className="w-[92vw] max-w-md rounded-xl border border-neutral-800 bg-neutral-950/80 p-4 shadow-xl">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-neutral-200">Mi Perfil</h3>
              <button onClick={() => setShowProfile(false)} className="rounded-md border border-neutral-700/70 bg-neutral-900/50 px-2.5 py-1 text-xs text-neutral-300 hover:bg-neutral-800/60 hover:border-neutral-500">Cerrar</button>
            </div>
            <div className="space-y-3">
              <div className="rounded-lg border border-neutral-700 bg-neutral-900/50 p-3">
                <div className="text-[11px] text-neutral-400 mb-1">Usuario ID</div>
                <div className="text-sm text-neutral-200 font-mono truncate">{userId}</div>
              </div>
              {userProfile && (
                <>
                  <div className="rounded-lg border border-neutral-700 bg-neutral-900/50 p-3">
                    <div className="text-[11px] text-neutral-400 mb-1">Forma de rostro</div>
                    <div className="text-sm text-neutral-200 capitalize">{userProfile.shape || 'No detectada'}</div>
                  </div>
                  <div className="rounded-lg border border-neutral-700 bg-neutral-900/50 p-3">
                    <div className="text-[11px] text-neutral-400 mb-1">Tono de piel</div>
                    <div className="text-sm text-neutral-200 capitalize">{userProfile.skinTone || 'No detectado'}</div>
                  </div>
                  <div className="rounded-lg border border-neutral-700 bg-neutral-900/50 p-3">
                    <div className="text-[11px] text-neutral-400 mb-1">Subtono</div>
                    <div className="text-sm text-neutral-200 capitalize">{userProfile.undertone || 'No detectado'}</div>
                  </div>
                  <div className="rounded-lg border border-neutral-700 bg-neutral-900/50 p-3">
                    <div className="text-[11px] text-neutral-400 mb-1">Forma de ojos</div>
                    <div className="text-sm text-neutral-200 capitalize">{userProfile.eyeShape || 'No detectada'}</div>
                  </div>
                  {userProfile.notes && (
                    <div className="rounded-lg border border-neutral-700 bg-neutral-900/50 p-3">
                      <div className="text-[11px] text-neutral-400 mb-1">Notas</div>
                      <div className="text-sm text-neutral-200">{userProfile.notes}</div>
                    </div>
                  )}
                </>
              )}
              {!userProfile && (
                <div className="text-center text-sm text-neutral-400 py-4">Cargando perfil...</div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default App
