import FaceDetector from './components/reactWebCam'
import './App.css'
import AgentChatUI from './components/agentUI/agentUI'
import { useEffect } from 'react'
import MakeupLogs from './components/makeupLogs'

function App() {
  useEffect(() => {
    // Force dark theme for the whole app (POC)
    document.documentElement.classList.add('dark')
    document.documentElement.classList.remove('light')
  }, [])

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
          <p className="text-xs md:text-sm text-neutral-400">AI-Powered Makeup Guide</p>
          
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
              <div className="min-h-0">
                <MakeupLogs />
              </div>
            </div>
          </section>

          {/* Chat Agent Section */}
          <section className="flex flex-col h-full min-h-0">
            <h2 className="text-lg md:text-xl font-semibold mb-4 text-neutral-100">
              AI Assistant
            </h2>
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
    </div>
  )
}

export default App
