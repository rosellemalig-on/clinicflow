import clinicflowIcon from "@/assets/clinicflow-icon.png";

export function AuthLoadingScreen({ transition }) {
  if (!transition?.mounted) return null;

  const { visible, mode, role, title, subtitle } = transition;
  const isStaff = role === "staff";
  const isLogout = mode === "logout";

  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      className={`fixed inset-0 z-[100] flex items-center justify-center overflow-hidden bg-gradient-to-br from-[#052622] via-[#073630] to-[#0d544b] px-6 text-white transition-opacity duration-300 ${
        visible ? "opacity-100" : "pointer-events-none opacity-0"
      }`}
    >
      {/* Ambient background glow */}
      <div className="pointer-events-none absolute -right-24 -top-24 size-96 rounded-full border-[56px] border-teal-700/30" />
      <div className="pointer-events-none absolute left-1/4 top-1/4 size-72 rounded-full bg-teal-400/20 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-16 right-1/4 size-64 rounded-full bg-emerald-300/15 blur-3xl" />
      <div className="pointer-events-none absolute bottom-1/4 left-12 size-52 rounded-full bg-amber-300/10 blur-3xl" />

      <div
        className={`relative w-full max-w-sm rounded-3xl border border-white/15 bg-white/10 px-8 py-9 text-center shadow-2xl shadow-teal-950/40 backdrop-blur-md transition-all duration-300 ${
          visible ? "translate-y-0 scale-100 opacity-100" : "translate-y-2 scale-95 opacity-0"
        }`}
      >
        {/* Brand emblem with orbiting ring */}
        <div className="relative mx-auto flex size-24 items-center justify-center">
          <div className="absolute inset-0 rounded-full border-2 border-white/15" />
          <div
            className={`absolute inset-0 animate-spin rounded-full border-2 border-transparent ${
              isLogout
                ? "border-t-amber-300 border-r-teal-300/70"
                : "border-t-emerald-300 border-r-teal-300/80"
            }`}
            style={{ animationDuration: "1.1s" }}
          />
          <div className="flex size-16 items-center justify-center rounded-2xl bg-white/10 ring-1 ring-white/20 shadow-inner">
            <img
              src={clinicflowIcon}
              alt="ClinicFlow logo"
              className="size-11 rounded-xl object-contain"
            />
          </div>
        </div>

        {/* Portal badge */}
        <div className="mt-5 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[11px] font-bold uppercase tracking-[.16em] text-teal-200">
          <span
            className={`size-1.5 rounded-full ${
              isLogout ? "bg-amber-300" : "bg-emerald-300"
            } animate-pulse`}
          />
          {isStaff ? "ClinicFlow Staff" : "ClinicFlow Patient"}
        </div>

        {/* Message */}
        <h2 className="mt-4 text-xl font-bold tracking-tight text-white">{title}</h2>
        <p className="mt-1.5 text-sm text-teal-100/80">{subtitle}</p>

        {/* Smooth animated loading bar */}
        <div className="mx-auto mt-6 h-1.5 w-44 overflow-hidden rounded-full bg-white/15">
          <div
            className={`auth-loading-bar h-full w-1/2 rounded-full ${
              isLogout
                ? "bg-gradient-to-r from-amber-200 via-teal-300 to-amber-200"
                : "bg-gradient-to-r from-teal-300 via-emerald-300 to-teal-300"
            }`}
          />
        </div>
      </div>
    </div>
  );
}
