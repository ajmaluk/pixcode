declare module "*.css";
declare module "@pixcode/ui/styles.css";
// core-js has no type declarations; polyfills.ts only performs side-effect imports.
declare module "core-js/stable/*";

interface ImportMetaEnv {
  // This file manually declares Vite env shape, so built-in BASE_URL must be added explicitly,
  // otherwise mobile remote control fails typecheck when distinguishing /remote and /remote/v3 by build base.
  readonly BASE_URL: string;
  readonly DEV: boolean;
  readonly PROD: boolean;
  readonly VITE_DEV_ORIGIN?: string;
  readonly VITE_CONVERSATION_SHARE_PREVIEW_MOCK?: string;
  readonly VITE_WEB_REMOTE_ALLOW_DEV_RETURN_TO?: string;
  // During OSS multi-version deployment, asset base includes the version directory, so the page route is explicitly provided by this variable.
  readonly VITE_WEB_REMOTE_CONTROL_ROUTE_PATH?: string;
  readonly VITE_PIXCODE_BASE_URL?: string;
  readonly VITE_PIXCODE_ENDPOINT_ORIGIN?: string;
  readonly VITE_PIXCODE_WEB_REMOTE_CONTROL_RELAY_WS_URL?: string;
  readonly VITE_PIXCODE_ACCOUNT_URL?: string;
  readonly VITE_SUPABASE_URL?: string;
  readonly VITE_SUPABASE_ANON_KEY?: string;
  readonly VITE_SUPABASE_PUBLISHABLE_KEY?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
