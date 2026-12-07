import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import Seo from "../components/Seo";
import {
  CHECKSUMS_URL,
  releaseAssetUrl,
  RELEASE_TAG,
  RELEASES_URL,
  ROUTES,
  detectOS,
  type DetectedOS,
} from "../data/site";

const CARDS = [
  {
    os: "mac" as const,
    featured: true,
    name: "macOS",
    sub: "macOS 13 Ventura or later",
    desc: "Native build optimized for Apple Silicon (M1/M2/M3/M4) and Intel Macs.",
    badge: "Recommended",
    buttons: [
      {
        label: "Apple Silicon (M-series)",
        ext: ".dmg (arm64)",
        href: releaseAssetUrl("mac-arm64.dmg"),
      },
      {
        label: "Intel Mac",
        ext: ".dmg (x64)",
        href: releaseAssetUrl("mac-x64.dmg"),
      },
    ],
  },
  {
    os: "windows" as const,
    name: "Windows",
    sub: "Windows 10 / 11 (x64 or ARM64)",
    desc: "Executable setup with native Windows PTY and WSL support.",
    badge: "Recommended for you",
    buttons: [
      {
        label: "Windows Installer",
        ext: ".exe (x64)",
        href: releaseAssetUrl("win-x64.exe"),
      },
      {
        label: "Windows ARM64",
        ext: ".exe (arm64)",
        href: releaseAssetUrl("win-arm64.exe"),
      },
    ],
  },
  {
    os: "linux" as const,
    name: "Linux",
    sub: "Ubuntu, Fedora, Arch & more · x64",
    desc: "Universal Linux distribution packages for desktop and headless servers.",
    badge: "Recommended for you",
    buttons: [
      {
        label: "AppImage Package",
        ext: ".AppImage (x64)",
        href: releaseAssetUrl("linux-x86_64.AppImage"),
      },
      {
        label: "Debian / Ubuntu (.deb)",
        ext: ".deb (x64)",
        href: releaseAssetUrl("linux-amd64.deb"),
      },
      {
        label: "Red Hat / Fedora (.rpm)",
        ext: ".rpm (x64)",
        href: releaseAssetUrl("linux-x86_64.rpm"),
      },
    ],
  },
];

const INSTALL_STEPS: Record<string, { title: string; steps: string[] }> = {
  mac: {
    title: "Install on macOS",
    steps: [
      "Open the downloaded .dmg and drag PixCode into Applications.",
      "First open: right-click PixCode → Open. If blocked, go to System Settings → Privacy & Security → Open Anyway.",
      "The macOS build is unsigned for now; no paid signing is required to install it.",
    ],
  },
  windows: {
    title: "Install on Windows",
    steps: [
      "Run the downloaded .exe setup and follow the installer.",
      "If SmartScreen appears, click More info → Run anyway. PixCode is not code-signed yet.",
      "WSL and Git-Bash are detected automatically for terminal tooling.",
    ],
  },
  linux: {
    title: "Install on Linux",
    steps: [
      "AppImage: chmod +x PixCode-*.AppImage, then run it (needs FUSE).",
      "Debian / Ubuntu: install with Software or sudo apt install ./PixCode-*.deb.",
      "Fedora / RHEL: sudo rpm -i PixCode-*.rpm, or use your software center.",
      "A desktop entry and the `pixcode` CLI are added automatically.",
    ],
  },
};

export default function Downloads() {
  const [os, setOS] = useState<DetectedOS>(null);

  useEffect(() => setOS(detectOS()), []);

  return (
    <>
      <Seo meta={ROUTES["/downloads"]} canonicalPath="/downloads" />
      <main id="main">
        <section className="block">
          <div className="wrap">
            <div className="sec-head">
              <div className="kicker">Get PixCode · {RELEASE_TAG}</div>
              <h1>Download for macOS, Windows, and Linux.</h1>
              <p className="sec-sub">
                Choose your platform installer below for PixCode {RELEASE_TAG}. The desktop package
                includes both the graphical app and the terminal CLI.{" "}
                <Link to="/changelog">See what&apos;s new in {RELEASE_TAG}</Link>.
              </p>
            </div>
            {os && (
              <p className="os-note">
                Detected platform:{" "}
                <b>{os === "mac" ? "macOS" : os === "windows" ? "Windows" : "Linux"}</b> — the
                matching card is highlighted below.
              </p>
            )}
            <div className="dl-platforms">
              {CARDS.map((card) => {
                const detected = os === card.os;
                return (
                  <div
                    key={card.os}
                    className={
                      "dl-card" + (card.featured ? " featured" : "") + (detected ? " detected" : "")
                    }
                  >
                    <span className="dl-badge" hidden={!detected}>
                      {card.badge}
                    </span>
                    <div className="dl-card-head">
                      <div className="dl-card-icon">
                        <svg viewBox="0 0 24 24" aria-hidden="true">
                          {card.os === "mac" && (
                            <path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.81-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M15.97 6.37c.62-.75 1.04-1.8.92-2.85-.9.04-1.99.6-2.63 1.35-.57.65-.99 1.72-.86 2.74 1 .08 2.03-.51 2.57-1.24z" />
                          )}
                          {card.os === "windows" && (
                            <path d="M0 3.449L9.75 2.1v9.451H0m10.949-9.602L24 0v11.4H10.949M0 12.6h9.75v9.451L0 20.699M10.949 12.6H24V24l-12.9-1.801" />
                          )}
                          {card.os === "linux" && (
                            <>
                              <path d="M12 2a5 5 0 0 0-5 5v3a5 5 0 0 0 10 0V7a5 5 0 0 0-5-5zM7 10a7 7 0 0 0 10 0v4a7 7 0 0 1-10 0v-4z" />
                              <circle cx="10" cy="7" r="1" />
                              <circle cx="14" cy="7" r="1" />
                            </>
                          )}
                        </svg>
                      </div>
                      <div>
                        <h2>{card.name}</h2>
                        <span className="dl-card-sub">{card.sub}</span>
                      </div>
                    </div>
                    <p>{card.desc}</p>
                    <div className="dl-actions">
                      {card.buttons.map((b) => (
                        <a
                          key={b.label}
                          className={b === card.buttons[0] ? "dl-btn primary" : "dl-btn"}
                          href={b.href}
                          download
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <span>{b.label}</span>
                          <span className="dl-btn-ext">{b.ext}</span>
                        </a>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="steps" aria-label="How onboarding works">
              <div className="step">
                <b>1 · Download &amp; Install</b>
                <p>Install the native package for your OS (.dmg, .exe, or Linux package).</p>
              </div>
              <div className="step">
                <b>2 · Skip for now (Optional Login)</b>
                <p>
                  Click <b>"Skip for now"</b> on the welcome screen to use PixCode immediately
                  without an account.
                </p>
              </div>
              <div className="step">
                <b>3 · Add Your Keys (BYOK)</b>
                <p>
                  Add your OpenAI, Anthropic, Gemini, DeepSeek, or local Ollama endpoints securely.
                </p>
              </div>
              <div className="step">
                <b>4 · Start Building</b>
                <p>Assign goals, review planned steps, and watch PixCode code, test, and verify.</p>
              </div>
            </div>

            <div className="doc-block">
              {(["mac", "windows", "linux"] as const).map((k) => (
                <div key={k}>
                  <h2>{INSTALL_STEPS[k].title}</h2>
                  <ul>
                    {INSTALL_STEPS[k].steps.map((s) => (
                      <li key={s.slice(0, 24)}>{s}</li>
                    ))}
                  </ul>
                </div>
              ))}
              <h2>System requirements</h2>
              <ul>
                <li>macOS 13 Ventura or later (Apple Silicon or Intel).</li>
                <li>Windows 10 / 11, 64-bit or ARM64.</li>
                <li>Linux: modern glibc distribution (Ubuntu 22.04+, Fedora 38+, Arch).</li>
              </ul>
              <h2>Verify your download</h2>
              <p>
                Every installer&apos;s SHA-256 is published in{" "}
                <a href={CHECKSUMS_URL} target="_blank" rel="noopener noreferrer">
                  SHA256SUMS.txt
                </a>
                .
              </p>
              <ul>
                <li>
                  macOS: <code>shasum -a 256 PixCode-*.dmg</code> and compare with the checksum
                  file.
                </li>
                <li>
                  Linux: place <code>SHA256SUMS.txt</code> beside the package, then run{" "}
                  <code>sha256sum -c SHA256SUMS.txt</code>.
                </li>
                <li>
                  Windows: <code>Get-FileHash .\PixCode-*.exe -Algorithm SHA256</code> and compare
                  the hash.
                </li>
              </ul>
              <p>
                If a <code>SHA256SUMS.txt.asc</code> signature is published, verify it with{" "}
                <code>gpg --verify SHA256SUMS.txt.asc SHA256SUMS.txt</code>. A valid GPG signature
                proves the checksum file matches the release, but it does not remove macOS
                Gatekeeper or Windows SmartScreen warnings.
              </p>
              <h2>Unsigned builds (Gatekeeper)</h2>
              <p>
                Public PixCode builds are not code-signed yet. On macOS, first open with right-click
                → Open; if blocked, go to System Settings → Privacy &amp; Security → Open Anyway.
                Linux packages do not need paid signing. Windows may show SmartScreen — choose More
                info → Run anyway. Signing may be added later through SignPath, Microsoft Trusted
                Signing, or a purchased certificate.
              </p>
              <h2>Updates</h2>
              <p>
                PixCode checks pixcode.uthakkan.in for new versions while it runs and tells you when
                an update is available; nothing about your work is sent with that check. Until
                auto-update ships, updates are distributed as fresh installers on the{" "}
                <a href={RELEASES_URL} target="_blank" rel="noopener noreferrer">
                  GitHub releases page
                </a>{" "}
                — installing the new package replaces the old one and keeps your data.
              </p>
            </div>
          </div>
        </section>
      </main>
    </>
  );
}
