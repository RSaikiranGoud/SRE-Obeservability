export function LoginVisual() {
  return (
    <div className="login-visual" aria-hidden="true">
      <div className="login-visual-glow" />
      <svg className="login-constellation" viewBox="0 0 640 640" role="presentation">
        <defs>
          <radialGradient id="login-core" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#00e599" stopOpacity="0.28" />
            <stop offset="55%" stopColor="#0026a1" stopOpacity="0.16" />
            <stop offset="100%" stopColor="#07111c" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="login-link" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#7eb6ff" stopOpacity="0.15" />
            <stop offset="50%" stopColor="#00c47a" stopOpacity="0.7" />
            <stop offset="100%" stopColor="#ffb500" stopOpacity="0.35" />
          </linearGradient>
        </defs>
        <circle cx="320" cy="320" r="210" fill="url(#login-core)" />
        <circle cx="320" cy="320" r="168" className="login-orbit login-orbit-outer" />
        <circle cx="320" cy="320" r="118" className="login-orbit login-orbit-inner" />
        <g className="login-links">
          <path d="M320 152 L468 214" />
          <path d="M468 214 L502 360" />
          <path d="M502 360 L392 492" />
          <path d="M392 492 L214 468" />
          <path d="M214 468 L138 318" />
          <path d="M138 318 L196 178" />
          <path d="M196 178 L320 152" />
          <path d="M320 152 L320 248" />
          <path d="M468 214 L368 286" />
          <path d="M502 360 L392 332" />
          <path d="M392 492 L338 372" />
          <path d="M214 468 L286 368" />
          <path d="M138 318 L248 332" />
          <path d="M196 178 L286 268" />
        </g>
        <g className="login-nodes">
          <circle cx="320" cy="152" r="7" />
          <circle cx="468" cy="214" r="6" />
          <circle cx="502" cy="360" r="7" />
          <circle cx="392" cy="492" r="6" />
          <circle cx="214" cy="468" r="7" />
          <circle cx="138" cy="318" r="6" />
          <circle cx="196" cy="178" r="6" />
        </g>
        <g className="login-signals">
          <circle cx="320" cy="152" r="14" />
          <circle cx="502" cy="360" r="14" />
          <circle cx="214" cy="468" r="14" />
        </g>
      </svg>
      <img
        className="login-sentinel-mark"
        src="/brand/sentinel-mark.svg"
        alt=""
        width={112}
        height={112}
      />
    </div>
  );
}
