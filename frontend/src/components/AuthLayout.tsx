import { Outlet } from 'react-router-dom'

export default function AuthLayout() {
  const LOGO_SRC = '/JPT%20-%20Logo%20Jabatan-01.png'

  return (
    <div className="min-h-screen bg-[color:var(--paper)]">
      <div className="min-h-screen px-6">
        <div className="mx-auto flex min-h-screen w-full max-w-4xl items-center justify-center">
          <div className="w-full">
            <div className="mb-8 flex flex-col items-center gap-3 text-center">
              <div className="h-14 w-14 rounded-2xl border border-[color:var(--line)] bg-white flex items-center justify-center overflow-hidden shadow-soft">
                <img src={LOGO_SRC} alt="JPT logo" className="h-full w-full object-contain" />
              </div>
              <div className="text-base font-semibold text-[color:var(--ink)]">
                JPT Monthly Activity Report
              </div>
            </div>
            <Outlet />
          </div>
        </div>
      </div>
    </div>
  )
}
