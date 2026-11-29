import { X509Certificate } from "node:crypto";
import { checkServerIdentity } from "node:tls";
import { isIP } from "node:net";
import {
  AlgorithmIdentifier,
  AuthorityKeyIdentifier,
  Certificate,
  CertificateChainValidationEngine,
  CryptoEngine,
  NameConstraints,
  RSASSAPSSParams,
} from "pkijs";
import { readFileSync } from "node:fs";
import type { ProxyConfig, Session } from "electron";
import electronUpdater from "electron-updater";
import { EMBEDDED_BROWSER_PARTITION } from "./browserDataManager.js";

// electron-updater is CommonJS; named imports in the official ESM package will cause the main process to fail to load.
const { autoUpdater } = electronUpdater;

interface DesktopNetworkPolicySettings {
  httpProxy?: string;
  httpProxyNoProxy?: string;
  httpProxyCaCertPath?: string;
  embeddedBrowserAllowInsecureCertificates?: boolean;
}

/**
 * Sets back-up mode when page proxy is left empty.
 *
 * `direct` is Electron's "never use proxy", which will block the local system proxy together;
 * `system` reads OS network settings (macOS network preferences / Windows Internet options),
 * It has nothing to do with environment variables such as `HTTP_PROXY` in the shell, so it does not violate the boundary of "not inheriting shell environment variables".
 */
type ProxyFallbackMode = "direct" | "system";

interface DesktopSessionNetworkPolicyOptions {
  /** Fixed exit name, used to distinguish multi-session policy logs, without passing in user agent configuration. */
  name?: string;
  /** Whether to allow all certificate errors for this Session. Only built-in browser exits can be opened. */
  allowInsecureCertificates?: boolean;
  /** Set the backend mode used when the page proxy is left blank, defaults to `direct`. */
  fallbackProxyMode?: ProxyFallbackMode;
}

interface DesktopNetworkPolicyLogger {
  info: (...args: unknown[]) => void;
  warn: (...args: unknown[]) => void;
}

interface DesktopSessionProvider {
  readonly defaultSession: Session;
  fromPartition(partition: string): Session;
}

type CertificateVerifyProc = NonNullable<Parameters<Session["setCertificateVerifyProc"]>[0]>;

interface CertificateLike {
  data?: string;
  fingerprint?: string;
  issuerCert?: CertificateLike | null;
}

const USE_CHROMIUM_DEFAULT_VERIFICATION = -3;
const ACCEPT_CERTIFICATE = 0;
const MAX_CERTIFICATE_CHAIN_DEPTH = 16;

export async function applyDesktopChromiumNetworkPolicies(
  sessionProvider: DesktopSessionProvider,
  settings: DesktopNetworkPolicySettings,
  logger: DesktopNetworkPolicyLogger,
): Promise<void> {
  const targets = [
    {
      name: "default-session",
      session: sessionProvider.defaultSession,
      allowInsecure: false,
      // PixCode's own exports to the backend and model API converge to explicit configuration on the settings page and are not influenced by native system proxies.
      fallbackProxyMode: "direct" as const,
    },
    {
      name: "auto-updater",
      // The updater uses a standalone Session; configuring only the defaultSession will make the settings page agent and CA invalid for downloads.
      // Obtain the actual transmission Session from the public entrance to avoid copying the partition name inside electron-updater.
      session: autoUpdater.netSession,
      allowInsecure: false,
      fallbackProxyMode: "direct" as const,
    },
    {
      name: "embedded-browser",
      session: sessionProvider.fromPartition(EMBEDDED_BROWSER_PARTITION),
      // Self-signed release is only enabled in the built-in browser exit: defaultSession hosts renderer for PixCode backend and model API
      // If the traffic is released there, it means that the entire application loses TLS protection, which is disproportionate to the request of "accessing the intranet test site".
      allowInsecure: settings.embeddedBrowserAllowInsecureCertificates === true,
      // The built-in browser is the user's own browsing outlet. When left blank, it follows the system proxy and is consistent with the local browser;
      // Otherwise, sites that require a proxy to access will only get ERR_CONNECTION_TIMED_OUT, and users will have no way to start.
      fallbackProxyMode: "system" as const,
    },
  ] as const;

  await Promise.all(
    targets.map(async (target) => {
      try {
        await applyDesktopSessionNetworkPolicy(target.session, settings, logger, {
          name: target.name,
          allowInsecureCertificates: target.allowInsecure,
          fallbackProxyMode: target.fallbackProxyMode,
        });
      } catch (error) {
        // The built-in Browser uses an independent partition. In the past, only defaultSession was configured; at the same time
        // Failure to start a single Session cannot block another exit, otherwise the renderer and Browser will drift again.
        logger.warn(`[desktop-network] ${target.name} network policy apply failed:`, error);
      }
    }),
  );
}

export async function applyDesktopSessionNetworkPolicy(
  targetSession: Session,
  settings: DesktopNetworkPolicySettings,
  logger: DesktopNetworkPolicyLogger,
  options: DesktopSessionNetworkPolicyOptions = {},
): Promise<void> {
  const proxyConfig = buildElectronProxyConfig(
    settings.httpProxy,
    settings.httpProxyNoProxy,
    options.fallbackProxyMode,
  );
  await targetSession.setProxy(proxyConfig);
  await targetSession.closeAllConnections();

  // Full release is more relaxed than custom CA. When both are configured at the same time, the former will take effect to avoid the confusion of "turning on the switch but still being rejected".
  const verifyProc = options.allowInsecureCertificates
    ? createInsecureCertificateVerifyProc()
    : createCustomCaCertificateVerifyProcFromFile(settings.httpProxyCaCertPath, logger);
  targetSession.setCertificateVerifyProc(verifyProc);

  const bypassState = proxyConfig.proxyBypassRules ? "enabled" : "disabled";
  const customCaState = verifyProc ? "enabled" : "disabled";
  // Multiple Sessions share the policy entrance; if there is no name, the updater log will be mistaken for the main interface exit.
  logger.info(
    `[desktop-network] ${options.name ?? "session"} proxy mode=${proxyConfig.mode ?? "fixed_servers"} bypass=${bypassState} customCa=${customCaState} insecureCerts=${options.allowInsecureCertificates ? "allowed" : "rejected"}`,
  );
}

/**
 * Release the verification process for all certificate errors.
 *
 * Only for the built-in browser partition: the intranet test site of the self-signed certificate is in Electron `<webview>`
 * Chrome's security insert cannot be obtained. After being rejected, only an empty chrome-error page is left, and the user has no way to release it.
 */
export function createInsecureCertificateVerifyProc(): CertificateVerifyProc {
  return (_request, callback) => {
    callback(ACCEPT_CERTIFICATE);
  };
}

export function buildElectronProxyConfig(
  httpProxy: string | undefined,
  noProxy?: string | undefined,
  fallbackMode: ProxyFallbackMode = "direct",
): ProxyConfig {
  const proxyRules = normalizeProxyRules(httpProxy);
  if (!proxyRules) {
    // Leave blank without proxyBypassRules: bypass rules are only meaningful for fixed_servers.
    // The exception list in `system` mode is maintained by the OS itself (such as macOS's "ignore these hosts").
    return { mode: fallbackMode };
  }
  const proxyConfig: ProxyConfig = {
    mode: "fixed_servers",
    proxyRules,
  };
  const proxyBypassRules = normalizeProxyBypassRules(noProxy);
  if (proxyBypassRules) {
    proxyConfig.proxyBypassRules = proxyBypassRules;
  }
  return proxyConfig;
}

export function createCustomCaCertificateVerifyProcFromFile(
  caCertPath: string | undefined,
  logger: Pick<DesktopNetworkPolicyLogger, "warn">,
): CertificateVerifyProc | null {
  const trimmed = caCertPath?.trim();
  if (!trimmed) {
    return null;
  }

  try {
    const trustedCertificates = readCustomCaCertificatesFromPem(readFileSync(trimmed, "utf8"));
    if (trustedCertificates.length === 0) {
      logger.warn(`[desktop-network] custom CA file contains no certificates: ${trimmed}`);
      return null;
    }
    return createCustomCaCertificateVerifyProc(trustedCertificates);
  } catch (error) {
    logger.warn(`[desktop-network] failed to load custom CA file: ${trimmed}`, error);
    return null;
  }
}

const CERT_AUTHORITY_INVALID = -202;
const SERVER_AUTH_OID = "1.3.6.1.5.5.7.3.1";
const ANY_EXTENDED_KEY_USAGE_OID = "2.5.29.37.0";
// Only critical extensions that are actually processed by chain validators, domain validations, and usage checks below are accepted; being able to parse does not mean supporting their semantics.
const SUPPORTED_CRITICAL_CERTIFICATE_EXTENSIONS = new Set([
  "2.5.29.14", // subjectKeyIdentifier
  "2.5.29.15", // keyUsage
  "2.5.29.17", // subjectAltName
  "2.5.29.19", // basicConstraints
  "2.5.29.30", // nameConstraints
  "2.5.29.32", // certificatePolicies
  "2.5.29.33", // policyMappings
  "2.5.29.35", // authorityKeyIdentifier
  "2.5.29.36", // policyConstraints
  "2.5.29.37", // extKeyUsage
  "2.5.29.54", // inhibitAnyPolicy
]);
const certificateCrypto = new CryptoEngine({ name: "node", crypto: globalThis.crypto });

export function createCustomCaCertificateVerifyProc(
  trustedCertificates: readonly X509Certificate[],
): CertificateVerifyProc | null {
  if (trustedCertificates.length === 0) return null;
  const trustedCerts = trustedCertificates.map((cert) => Certificate.fromBER(cert.raw));
  // Fullchain can include server-side leaf certificates; conventional chain building only uses anchors qualified for CA issuance to avoid leaf certificates being pre-empted.
  // The self-signed service certificate still matches verbatim from the full configuration set and does not disqualify the user from explicit trust as a CA.
  const trustedAuthorities = trustedCerts.filter((_, index) => trustedCertificates[index]!.ca);
  return (request, callback) => {
    // Custom CAs only replenish the root of trust; other errors retain Chromium decisions. Unknown CAs obscure weak algorithm errors and are otherwise rejected by chain verification.
    if (request.errorCode !== CERT_AUTHORITY_INVALID) {
      callback(USE_CHROMIUM_DEFAULT_VERIFICATION);
      return;
    }
    void verifyCustomCaChain(
      request.hostname,
      request.certificate,
      trustedCerts,
      trustedAuthorities,
    )
      .then((valid) => callback(valid ? ACCEPT_CERTIFICATE : USE_CHROMIUM_DEFAULT_VERIFICATION))
      .catch(() => callback(USE_CHROMIUM_DEFAULT_VERIFICATION));
  };
}

export function readCustomCaCertificatesFromPem(pem: string): X509Certificate[] {
  return (pem.match(/-----BEGIN CERTIFICATE-----[\s\S]*?-----END CERTIFICATE-----/g) ?? []).map(
    (block) => new X509Certificate(block),
  );
}

async function verifyCustomCaChain(
  hostname: string,
  certificate: CertificateLike,
  trustedCerts: Certificate[],
  trustedAuthorities: Certificate[],
): Promise<boolean> {
  const chain: X509Certificate[] = [];
  const seen = new Set<string>();
  let current: CertificateLike | null | undefined = certificate;
  while (current && chain.length < MAX_CERTIFICATE_CHAIN_DEPTH) {
    if (!current.data) return false;
    const parsed = new X509Certificate(current.data);
    if (seen.has(parsed.fingerprint256)) break;
    seen.add(parsed.fingerprint256);
    chain.push(parsed);
    current = current.issuerCert;
  }
  const leaf = chain[0];
  if (!leaf || checkServerIdentity(hostname, leaf.toLegacyObject())) return false;
  const certs = chain.reverse().map((cert) => Certificate.fromBER(cert.raw));
  const endEntity = certs.at(-1)!;
  // PKIjs does signature, validity, CA, name/policy and key extension checks; it cannot just match the root fingerprint in the chain.
  const engine = new CertificateChainValidationEngine({ certs, trustedCerts: trustedAuthorities });
  // Chromium already provides an ordered chain; the universal chain builder will recurse endlessly if it revisits cross-signed certificates.
  // Only proceeding along the received chain toward the root, explicit trust anchors can be terminated directly, and the upper limit of the chain length really constrains the verification workload.
  engine.findIssuer = async (cert, validation, crypto) => {
    const index = certs.indexOf(cert);
    const authority = cert.extensions?.find(
      (extension) => extension.extnID === "2.5.29.35",
    )?.parsedValue;
    let issuers: Certificate[];
    if (
      authority instanceof AuthorityKeyIdentifier &&
      !authority.keyIdentifier &&
      authority.authorityCertIssuer
    ) {
      // PKIjs mistakes GeneralName[] for a single DN; issuer/serial points to the issuer of the issuer certificate, not the subject.
      issuers = [];
      for (const candidate of [...trustedAuthorities, ...certs.slice(0, index)]) {
        if (
          !cert.issuer.isEqual(candidate.subject) ||
          !authority.authorityCertSerialNumber?.isEqual(candidate.serialNumber)
        )
          continue;
        if (
          !authority.authorityCertIssuer.some(
            (name) => name.type === 4 && candidate.issuer.isEqual(name.value),
          )
        )
          continue;
        if (await cert.verify(candidate, crypto)) issuers.push(candidate);
      }
    } else {
      issuers = await validation.defaultFindIssuer(cert, validation, crypto);
    }
    return issuers.filter(
      (issuer) =>
        trustedAuthorities.includes(issuer) ||
        (certs.indexOf(issuer) >= 0 && certs.indexOf(issuer) < index),
    );
  };
  const result = await engine.verify({}, certificateCrypto);
  let verifiedPath = result.certificatePath;
  if (!result.result) {
    if (certs.length !== 1) return false;
    // PKIjs will copy the single certificate anchor and check it against the CA. If it is not a CA or has no issuing purpose, it will return 14 instead of short chain error 9.
    // Supplementary trust only for self-signed service certificates configured verbatim by the user; still subject to the full leaf certificate below.
    const anchor = trustedCerts.find((cert) =>
      Buffer.from(cert.toSchema().toBER(false)).equals(leaf.raw),
    );
    const now = Date.now();
    if (
      !anchor ||
      !endEntity.subject.isEqual(endEntity.issuer) ||
      !leaf.verify(leaf.publicKey) ||
      now < anchor.notBefore.value.getTime() ||
      now > anchor.notAfter.value.getTime()
    )
      return false;
    verifiedPath = [endEntity];
  }
  if (!verifiedPath) return false;
  if (!verifyPathNameConstraints(verifiedPath, hostname)) return false;
  // Server-side usage of TLS and pathLen are not enforced by the generic PKIjs policy validator and are completed against the actual authenticated path.
  return verifiedPath.every((cert, index) => {
    // PKIjs's basicCheck only calls extended checks on CAs, and leaf certificates miss unknown critical and TLS keyUsage.
    // If PKIjs structure parsing fails, a truth value object with parsingError will be returned, and it cannot be released based on the existence of parsedValue alone.
    // Explicitly trusted single-certificate paths must also go through the same constraints and cannot bypass purpose verification due to trust anchor matching.
    if (
      cert.extensions?.some(
        (extension) =>
          extension.critical &&
          (!SUPPORTED_CRITICAL_CERTIFICATE_EXTENSIONS.has(extension.extnID) ||
            !extension.parsedValue ||
            "parsingError" in extension.parsedValue),
      )
    )
      return false;
    const usage = cert.extensions?.find((extension) => extension.extnID === "2.5.29.15");
    if (usage) {
      // Just because DER can be decoded does not mean that the extended structure is correct: objects such as INTEGER also have valueHexView and cannot be treated as BIT STRING.
      const tag = usage.parsedValue?.idBlock;
      if (tag?.tagClass !== 1 || tag.tagNumber !== 3 || tag.isConstructed) return false;
      const bits: Uint8Array | undefined = usage.parsedValue?.valueBlock?.valueHexView;
      const unused: number | undefined = usage.parsedValue?.valueBlock?.unusedBits;
      // keyUsage has only 9 definition bits; verify the entire path to prevent CA's INTEGER from being read as the issuing bit by the library.
      if (
        !bits?.length ||
        bits.length > 2 ||
        unused === undefined ||
        unused < 0 ||
        unused > 7 ||
        (bits.at(-1)! & ((1 << unused) - 1)) !== 0 ||
        (bits.length === 2 && (bits[1]! & 0x7f) !== 0) ||
        (bits[0] === 0 && (bits[1] ?? 0) === 0) ||
        (((bits[0]! & 0x01) !== 0 || ((bits[1] ?? 0) & 0x80) !== 0) && (bits[0]! & 0x08) === 0)
      )
        return false;
      // Currently Chromium's server-side handshake requires signing; the absence of the keyUsage extension means that no restrictions on this usage are imposed.
      if (index === 0 && (bits[0]! & 0x80) === 0) return false;
      if (index > 0 && (bits[0]! & 0x04) === 0) return false;
      const isCa = cert.extensions?.find((extension) => extension.extnID === "2.5.29.19")
        ?.parsedValue?.cA;
      if ((bits[0]! & 0x04) !== 0 && isCa !== true) return false;
    }
    // High-priority errors from unknown CAs can obscure weak signatures/keys, and successful WebCrypto signature verification does not indicate qualified strength.
    if (
      [
        "1.2.840.113549.1.1.4",
        "1.2.840.113549.1.1.5",
        "1.2.840.10040.4.3",
        "1.2.840.10045.4.1",
      ].includes(cert.signatureAlgorithm.algorithmId)
    )
      return false;
    if (cert.signatureAlgorithm.algorithmId === "1.2.840.113549.1.1.10") {
      // The digest of the PSS is hidden in the parameters; omitted fields are interpreted as SHA-1 defaults, and you cannot just check the outer signature OID.
      const params = cert.signatureAlgorithm.algorithmParams;
      const pss = new RSASSAPSSParams(params ? { schema: params } : {});
      const strongDigests = [
        "2.16.840.1.101.3.4.2.4",
        "2.16.840.1.101.3.4.2.1",
        "2.16.840.1.101.3.4.2.2",
        "2.16.840.1.101.3.4.2.3",
      ];
      if (
        !strongDigests.includes(pss.hashAlgorithm.algorithmId) ||
        pss.maskGenAlgorithm.algorithmId !== "1.2.840.113549.1.1.8" ||
        !pss.maskGenAlgorithm.algorithmParams
      )
        return false;
      const maskDigest = new AlgorithmIdentifier({ schema: pss.maskGenAlgorithm.algorithmParams });
      if (!strongDigests.includes(maskDigest.algorithmId)) return false;
    }
    const key = new X509Certificate(Buffer.from(cert.toSchema().toBER(false))).publicKey;
    if (
      (key.asymmetricKeyType === "rsa" || key.asymmetricKeyType === "rsa-pss") &&
      (key.asymmetricKeyDetails?.modulusLength ?? 0) < 2048
    )
      return false;
    const eku = cert.extensions?.find((extension) => extension.extnID === "2.5.29.37")?.parsedValue;
    if (
      eku &&
      !eku.keyPurposes.includes(SERVER_AUTH_OID) &&
      !eku.keyPurposes.includes(ANY_EXTENDED_KEY_USAGE_OID)
    )
      return false;
    const basic = cert.extensions?.find(
      (extension) => extension.extnID === "2.5.29.19",
    )?.parsedValue;
    if (typeof basic?.pathLenConstraint === "number") {
      const intermediateCount = verifiedPath!
        .slice(1, index)
        .filter((child) => !child.subject.isEqual(child.issuer)).length;
      if (intermediateCount > basic.pathLenConstraint) return false;
    }
    return true;
  });
}

function dnsConstraint(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const normalized = value.toLowerCase().replace(/\.$/, "");
  const domain = normalized.startsWith(".") ? normalized.slice(1) : normalized;
  return domain.length > 0 &&
    domain.split(".").every((label) => /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(label))
    ? normalized
    : null;
}

function matchesNameConstraint(type: number, name: unknown, constraint: unknown): boolean {
  if (type === 2) {
    const value = dnsConstraint(name);
    const allowed = dnsConstraint(constraint);
    if (!value || value.startsWith(".") || !allowed) return false;
    return allowed.startsWith(".")
      ? value.endsWith(allowed)
      : value === allowed || value.endsWith("." + allowed);
  }
  const address: Uint8Array | undefined = (name as { valueBlock?: { valueHexView?: Uint8Array } })
    ?.valueBlock?.valueHexView;
  const range: Uint8Array | undefined = (
    constraint as { valueBlock?: { valueHexView?: Uint8Array } }
  )?.valueBlock?.valueHexView;
  return Boolean(
    address &&
    range &&
    (address.length === 4 || address.length === 16) &&
    range.length === address.length * 2 &&
    address.every(
      (byte, index) =>
        (byte & range[index + address.length]!) ===
        (range[index]! & range[index + address.length]!),
    ),
  );
}

function verifyPathNameConstraints(path: readonly Certificate[], hostname: string): boolean {
  // PKIjs will merge the permitted collections at all levels and match them by OR, and may only check any name in the SAN.
  // Each level of CA independently constrains all descendant names: intra-level OR, inter-level AND; the authorization of the parent CA cannot be expanded by the child CA.
  for (let issuerIndex = 1; issuerIndex < path.length; issuerIndex++) {
    const extension = path[issuerIndex]!.extensions?.find((item) => item.extnID === "2.5.29.30");
    if (!extension) continue;
    const constraints = extension.parsedValue;
    if (!(constraints instanceof NameConstraints) || "parsingError" in constraints) return false;
    const permitted = constraints.permittedSubtrees ?? [];
    const excluded = constraints.excludedSubtrees ?? [];
    if (permitted.length + excluded.length === 0) return false;
    // Unsupported name forms or distances are not silently ignored; keeping failures closed rather than pretending to be a full RFC 5280 implementation.
    for (const subtree of [...permitted, ...excluded]) {
      if ((subtree.minimum ?? 0) !== 0 || subtree.maximum !== undefined) return false;
      if (subtree.base.type === 2) {
        if (!dnsConstraint(subtree.base.value)) return false;
      } else if (subtree.base.type === 7) {
        const bytes = subtree.base.value?.valueBlock?.valueHexView;
        if (!(bytes instanceof Uint8Array) || (bytes.length !== 8 && bytes.length !== 32))
          return false;
      } else return false;
    }
    for (let subjectIndex = 0; subjectIndex < issuerIndex; subjectIndex++) {
      const subject = path[subjectIndex]!;
      if (subjectIndex > 0 && subject.subject.isEqual(subject.issuer)) continue;
      const names = subject.extensions?.find((item) => item.extnID === "2.5.29.17")?.parsedValue
        ?.altNames;
      if (names !== undefined && !Array.isArray(names)) return false;
      // Leaf certificates under constraints must provide a checkable SAN; CN fallbacks or wildcards do not gain additional trust.
      if (
        subjectIndex === 0 &&
        (!names?.some((name: { type: number }) => name.type === (isIP(hostname) ? 7 : 2)) ||
          names.some(
            (name: { type: number; value: unknown }) =>
              name.type === 2 &&
              (!dnsConstraint(name.value) || dnsConstraint(name.value)!.startsWith(".")),
          ))
      )
        return false;
      for (const name of names ?? []) {
        const allowed = permitted.filter((subtree) => subtree.base.type === name.type);
        if (
          excluded.some(
            (subtree) =>
              subtree.base.type === name.type &&
              matchesNameConstraint(name.type, name.value, subtree.base.value),
          )
        )
          return false;
        if (
          allowed.length > 0 &&
          !allowed.some((subtree) =>
            matchesNameConstraint(name.type, name.value, subtree.base.value),
          )
        )
          return false;
      }
    }
  }
  return true;
}

function normalizeProxyRules(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  if (!trimmed) {
    return undefined;
  }

  const candidate = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
  try {
    const url = new URL(candidate);
    const auth = url.username ? `${url.username}${url.password ? `:${url.password}` : ""}@` : "";
    return `${url.protocol}//${auth}${url.host}`;
  } catch {
    return undefined;
  }
}

function normalizeProxyBypassRules(value: string | undefined): string | undefined {
  const tokens = value
    ?.split(",")
    .map((token) => token.trim())
    .filter(Boolean);
  return tokens && tokens.length > 0 ? tokens.join(",") : undefined;
}
