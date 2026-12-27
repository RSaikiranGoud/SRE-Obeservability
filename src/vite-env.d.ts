/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SERVICE_MODE?: string;
  readonly VITE_LIVE_API_ENABLED?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
