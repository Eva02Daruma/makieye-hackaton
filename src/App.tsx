import FaceDetector from './components/reactWebCam'
import './App.css'
import AgentChatUI from './components/agentUI/agentUI'
import { useEffect, useState } from 'react'
import FaceSummaryPanel from './components/FaceSummaryPanel'
import SkinTonePanel from './components/SkinTonePanel'
import { subscribeOpenLogin } from './events/ui'

function App() {
  const [showPowered, setShowPowered] = useState(false)
  const [showLogin, setShowLogin] = useState(false)
  const [userId, setUserId] = useState<string | null>(null)
  const [loginName, setLoginName] = useState("")
  const [loginEmail, setLoginEmail] = useState("")
  const [loginBusy, setLoginBusy] = useState(false)
  const [loginError, setLoginError] = useState<string | null>(null)
  useEffect(() => {
    document.documentElement.classList.add('dark')
    document.documentElement.classList.remove('light')
  }, [])
  useEffect(() => {
    fetch('/api/session').then(r=>r.json()).then(d=>{ setUserId(d?.userId ?? null); if (d?.userId) { try{ localStorage.setItem('makieye_user_id', d.userId)}catch{}}}).catch(()=>{})
    const off = subscribeOpenLogin(() => setShowLogin(true))
    return () => { off() }
  }, [])
  const doLogin = async () => {
    setLoginBusy(true)
    setLoginError(null)
    try {
      const res = await fetch('/api/session/login', { method:'POST', headers:{'Content-Type':'application/json'}, credentials: 'include', body: JSON.stringify({ username: loginName || undefined, email: loginEmail || undefined }) })
      if (res.ok) {
        const data = await res.json().catch(()=>({}))
        const id = data?.userId || ''
        setUserId(id || null)
        try { if (id) localStorage.setItem('makieye_user_id', id) } catch {}
        setShowLogin(false)
        setLoginName('')
        setLoginEmail('')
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
        setLoginName('')
        setLoginEmail('')
      } catch {}
    } finally {
      setLoginBusy(false)
    }
  }
  const doLogout = async () => {
    await fetch('/api/session/logout', { method:'POST' }).catch(()=>{})
    setUserId(null)
    try { localStorage.removeItem('makieye_user_id') } catch {}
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
            <p className="hidden sm:block text-xs md:text-sm text-neutral-400">AI-Powered Makeup Guide</p>
            {userId ? (
              <>
                <button onClick={() => {}} className="rounded-md border border-neutral-700/70 bg-neutral-900/50 px-3 py-1.5 text-xs text-neutral-200">Perfil</button>
                <button onClick={doLogout} className="rounded-md border border-neutral-700/70 bg-neutral-900/50 px-3 py-1.5 text-xs text-neutral-200 hover:bg-neutral-800/60 hover:border-neutral-500">Logout</button>
              </>
            ) : (
              <button onClick={() => setShowLogin(true)} className="rounded-md border border-neutral-700/70 bg-neutral-900/50 px-3 py-1.5 text-xs text-neutral-200 hover:bg-neutral-800/60 hover:border-neutral-500">Login</button>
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
              <div className="min-h-0 overflow-hidden">
                <div className="h-full overflow-y-auto pr-1 space-y-3 custom-scroll">
                  <FaceSummaryPanel />
                  <SkinTonePanel />
                </div>
              </div>
            </div>
          </section>

          {/* Chat Agent Section */}
          <section className="flex flex-col h-full min-h-0">
            <h2 className="text-lg md:text-xl font-semibold mb-4 text-neutral-100">
              AI Assistant
            </h2>
            <p className="text-sm md:text-base text-neutral-400 mb-3 md:mb-4">
              Makieye te guía como una coach personal: observa tu lienzo, escucha lo que necesitas y responde con pasos sencillos para lograr el look que imaginas.
            </p>
            <div className="flex-1 min-h-0">
              <AgentChatUI />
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
            
          </div>
        </div>
      )}
      {showLogin && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 backdrop-blur-sm">
          <div className="w-[92vw] max-w-sm rounded-xl border border-neutral-800 bg-neutral-950/80 p-4 shadow-xl">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-neutral-200">Iniciar sesión</h3>
              <button onClick={() => setShowLogin(false)} className="rounded-md border border-neutral-700/70 bg-neutral-900/50 px-2.5 py-1 text-xs text-neutral-300 hover:bg-neutral-800/60 hover:border-neutral-500">Cerrar</button>
            </div>
            <div className="space-y-2">
              <input value={loginName} onChange={(e)=>setLoginName(e.target.value)} placeholder="Nombre" className="w-full rounded-md border border-neutral-700 bg-neutral-900/80 px-3 py-2 text-sm text-neutral-100 placeholder:text-neutral-400 outline-none focus:ring-2 focus:ring-neutral-600" />
              <input value={loginEmail} onChange={(e)=>setLoginEmail(e.target.value)} placeholder="Email (opcional)" className="w-full rounded-md border border-neutral-700 bg-neutral-900/80 px-3 py-2 text-sm text-neutral-100 placeholder:text-neutral-400 outline-none focus:ring-2 focus:ring-neutral-600" />
              {loginError && <div className="text-xs text-red-300">{loginError}</div>}
              <button disabled={loginBusy} onClick={doLogin} className={`w-full rounded-md border ${loginBusy ? 'border-neutral-700 bg-neutral-800 text-neutral-400' : 'border-emerald-600/60 bg-emerald-600/70 hover:bg-emerald-600/80 text-white'} text-sm px-3 py-2`}>{loginBusy ? 'Continuando…' : 'Continuar'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default App
