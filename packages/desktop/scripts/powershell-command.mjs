import childProcess from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const POWERSHELL_COMMON_ARGS = ["-NoLogo", "-NoProfile", "-NonInteractive"];

const WINDOWS_POWERSHELL_SECURITY_BOOTSTRAP = [
  // The first module import will write progress CLIXML to stderr; only progress will be silent, actual errors must still reject updates.
  "$ProgressPreference='SilentlyContinue';",
  "$ErrorActionPreference='Stop';",
  "try{",
  "$pixcodeSecurityModule=[IO.Path]::Combine($PSHOME,'Modules','Microsoft.PowerShell.Security','Microsoft.PowerShell.Security.psd1');",
  "Import-Module -Name $pixcodeSecurityModule -Force -ErrorAction Stop;",
  "}catch{",
  "[Console]::Error.WriteLine(('Windows PowerShell Security module load failed: {0}' -f $_.Exception.Message));",
  "exit 26;",
  "};",
].join("");

function encodeUtf8Value(value) {
  return Buffer.from(value, "utf8").toString("base64");
}

export function createEncodedPowerShellArgs(script, values = []) {
  // Windows PowerShell 5.1 will spell the ordinary `-Command` subsequent argv back into the command text.
  // They will not be injected into `$args`. Dynamic values ​​are encoded separately first and then put into `-EncodedCommand`, while avoiding
  // Program Files spaces, quotes, or semicolons are parsed into script content by PowerShell.
  const valueBindings = values
    .map(
      (value, index) =>
        `$pixcodeArg${index}=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${encodeUtf8Value(value)}'));`,
    )
    .join("");
  const encodedCommand = Buffer.from(`${valueBindings}${script}`, "utf16le").toString("base64");
  return [...POWERSHELL_COMMON_ARGS, "-EncodedCommand", encodedCommand];
}

export function escapePowerShellLiteral(value) {
  // PowerShell also treats typographic single quotes as delimiters, which must be doubled like ASCII single quotes to prevent paths from turning into code.
  if (/[\0\r\n]/u.test(value)) {
    throw new Error("PowerShell path literal cannot contain NUL or newline characters");
  }
  return `'${value.replace(/['\u2018\u2019\u201A\u201B]/g, "$&$&")}'`;
}

export function createWindowsPowerShellSecurityArgs(script, values = []) {
  // Node started by pwsh will inherit the PSModulePath of PowerShell 7 and then start it
  // Windows PowerShell 5.1 may incorrectly discover incompatible Security modules. directly from the current
  // powershell.exe of PSHOME Explicitly load system modules to avoid using external environment variables as the module's root of trust.
  return createEncodedPowerShellArgs(`${WINDOWS_POWERSHELL_SECURITY_BOOTSTRAP}${script}`, values);
}

export async function readWindowsAuthenticodeSignature(filePath) {
  const pathLiteral = escapePowerShellLiteral(filePath);
  const outputDir = await mkdtemp(join(tmpdir(), "pixcode-signature-"));
  try {
    const outputPath = join(outputDir, "signature.json");
    // Restricted language mode disables path decoding and console-encoded .NET calls; dedicated queries only use cmdlets,
    // The results are written to a standalone UTF-8 file, preserving the Chinese signer and not changing other PowerShell consumers.
    const script = [
      `$pixcodeArg0=${pathLiteral};`,
      `$pixcodeSignatureOutput=${escapePowerShellLiteral(outputPath)};`,
      "$ProgressPreference='SilentlyContinue';",
      "$ErrorActionPreference='Stop';",
      "try{",
      "$securityModule=Join-Path $PSHOME 'Modules/Microsoft.PowerShell.Security/Microsoft.PowerShell.Security.psd1';",
      "Import-Module -Name $securityModule -Force -ErrorAction Stop;",
      "$signature=Microsoft.PowerShell.Security\\Get-AuthenticodeSignature -LiteralPath $pixcodeArg0;",
      "@{status=[int]$signature.Status;subject=$signature.SignerCertificate.Subject}|ConvertTo-Json -Compress|Out-File -LiteralPath $pixcodeSignatureOutput -Encoding utf8 -NoNewline;",
      "}catch{Write-Error ('Windows Authenticode query failed: ' + $_.Exception.Message) -ErrorAction Continue;exit 27};",
    ].join("");

    await new Promise((resolve, reject) => {
      childProcess.execFile(
        "powershell.exe",
        createEncodedPowerShellArgs(script),
        { encoding: "utf8", timeout: 30_000, windowsHide: true },
        (error, _stdout, stderr) => {
          if (error) reject(error);
          else if (stderr) reject(new Error(stderr));
          else resolve();
        },
      );
    });
    const output = await readFile(outputPath, "utf8");
    return JSON.parse(output.replace(/^\uFEFF/u, "").trim());
  } finally {
    await rm(outputDir, { recursive: true, force: true });
  }
}

export async function verifyWindowsAuthenticodeSignature(filePath) {
  const signature = await readWindowsAuthenticodeSignature(filePath);
  // Official HTTPS manifests and file hashes determine release authorization; only Windows signature validity is checked here.
  // The certificate DN is not fixed to avoid clients that have not been upgraded for a long time after the certificate replacement and can only rely on the transition version.
  if (
    signature.status !== 0 ||
    typeof signature.subject !== "string" ||
    !signature.subject.trim()
  ) {
    return "Windows update requires a valid Authenticode signature";
  }
  return null;
}
