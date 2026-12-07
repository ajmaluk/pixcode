import { Route, Routes } from "react-router-dom";
import Layout from "./components/Layout";
import Home from "./pages/Home";
import Downloads from "./pages/Downloads";
import Plugins from "./pages/Plugins";
import PluginDetail from "./pages/PluginDetail";
import Models from "./pages/Models";
import Pricing from "./pages/Pricing";
import Faq from "./pages/Faq";
import Changelog from "./pages/Changelog";
import { Docs, Terms, Privacy } from "./components/DocPage";
import NotFound from "./pages/NotFound";

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<Home />} />
        <Route path="/downloads" element={<Downloads />} />
        <Route path="/plugins" element={<Plugins />} />
        <Route path="/plugins/:slug" element={<PluginDetail />} />
        <Route path="/models" element={<Models />} />
        <Route path="/pricing" element={<Pricing />} />
        <Route path="/faq" element={<Faq />} />
        <Route path="/changelog" element={<Changelog />} />
        <Route path="/docs" element={<Docs />} />
        <Route path="/terms" element={<Terms />} />
        <Route path="/privacy" element={<Privacy />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
