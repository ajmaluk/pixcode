// SSR/prerender entry: re-exports the app and the data modules so
// scripts/prerender.mjs can render routes and bake per-route metadata
// without duplicating content.
import App from "./App";

export { App };
export { ROUTES, pluginMeta } from "./data/site";
export { FAQ_ITEMS } from "./data/faq";
export { PLUGINS } from "./data/plugins";
