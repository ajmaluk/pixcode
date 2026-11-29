// FAQ content shared by /faq and the home FAQ section (mirrors the JSON-LD FAQPage).
export interface FaqEntry {
  q: string;
  a: string;
  /** Minimal inline HTML from the legacy page (links, bold, code). */
  html?: string;
}

export const FAQ_ITEMS: { q: string; a: string }[] = [
  {
    q: "Is PixCode really free? What is the catch?",
    a: "PixCode is free to use with your own API key — free for all time, and open source under the Apache-2.0 license. PixCode ships with no default model provider: you connect your own keys (OpenAI, Anthropic, Gemini, DeepSeek, etc.) or a local model runner like Ollama, and pay that provider directly for what you consume. Future PixCode provider models may be free or paid — that is optional, and BYOK stays supported either way.",
  },
  {
    q: "Is an account or sign-in mandatory to use PixCode?",
    a: 'No. On the first launch screen, simply click "Skip for now". You can use PixCode completely offline, locally, and with your own BYOK keys without ever creating an account. Sign-in is only needed if you want cloud account features or optional hosted models in the future.',
  },
  {
    q: "How are my API keys and code protected?",
    a: "Your API keys are stored exclusively in your local machine's secure credential storage (Keychain on macOS, Credential Manager on Windows, libsecret on Linux) and in your local configuration. Keys are never sent to PixCode servers. When you run local models via Ollama or LM Studio, your code never leaves your local network.",
  },
  {
    q: "What are the 20 bundled plugins?",
    a: "PixCode comes pre-bundled with 20 official plugins: GitHub, GitLab, Node REPL, Skill Creator, Plugin Creator, Android Emulator, iOS Simulator, Design, Canva, Image Search, Documents (DOCX), Presentations (PPTX), Spreadsheets (XLSX), PDF, Computer Use, Browser Use, Visualize, PixCode Sites, PixCode Guide, and Restore Legacy Sessions. You can also connect any Model Context Protocol (MCP) server.",
  },
  {
    q: "Which operating systems are supported?",
    a: "PixCode runs natively on macOS 13+ (Apple Silicon M-series and Intel x64), Windows 10/11 (x64 and ARM64), and Linux (.AppImage, .deb, .rpm). The CLI tool (pixcode) is included with the desktop package and can be invoked from any terminal.",
  },
  {
    q: "Who operates PixCode, and which law applies?",
    a: "PixCode is operated by Muhammed Ajmal U K (UTHAKKAN), Kerala, India. Questions and support: contact@uthakkan.in. The Terms of Service are governed by the laws of India, with the courts of Kerala having jurisdiction. See the Terms and Privacy Policy for details.",
  },
];
