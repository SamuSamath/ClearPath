/// <reference types="vite/client" />
interface ImportMetaEnv {
  readonly VITE_WS_URL?: string;
  readonly VITE_API_URL?: string;
  readonly VITE_API_BASE_URL?: string;
  readonly VITE_TOPIC_PREFIX?: string;
  readonly VITE_MAP_TILE_URL?: string;
  readonly VITE_CARTO_API_KEY?: string;
  readonly VITE_MAP_TILE_ATTRIBUTION?: string;
}
interface ImportMeta {
  readonly env: ImportMetaEnv;
}
