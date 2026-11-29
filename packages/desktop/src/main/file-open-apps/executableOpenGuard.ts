import { realpath } from "node:fs/promises";
import { basename, win32 } from "node:path";
import type { Locale } from "@pixcode/shared";
import { BrowserWindow, dialog } from "electron";

/**
 * Leave it to the system to confirm the executable class file before opening it (spec: docs/file-preview-open-apps.md "Confirmation of opening the executable class file").
 *
 * Root cause of the bug: Import sharing once changed the name of the file controllable by the publisher to .terminal, and the user clicked "Open in Terminal" to execute the command.
 * The file extension has been fixed on the import side; this is the second line of defense when all local files are opened through system association. It is only confirmed, not prohibited.
 * The suffix table is split by platform: only the types that will be executed when the platform is opened by the system are listed to avoid repeated interruption of ordinary source code.
 */
const EXECUTABLE_EXTENSIONS: Partial<Record<NodeJS.Platform, ReadonlySet<string>>> = {
  darwin: new Set([
    "app",
    "command",
    "tool",
    "terminal",
    "scpt",
    "scptd",
    "applescript",
    "workflow",
    "action",
    "pkg",
    "mpkg",
    "fileloc",
    "inetloc",
    "webloc",
    "mobileconfig",
    "jar",
    "osax",
    "prefpane",
  ]),
  win32: new Set([
    "exe",
    "com",
    "bat",
    "cmd",
    "ps1",
    "psm1",
    "vbs",
    "vbe",
    "js",
    "jse",
    "wsf",
    "wsh",
    "hta",
    "lnk",
    "url",
    "scr",
    "pif",
    "msi",
    "msp",
    "reg",
    "cpl",
    "inf",
    "appref-ms",
    "settingcontent-ms",
    "jar",
  ]),
  linux: new Set(["desktop", "sh", "run", "appimage", "jar"]),
};

/** An application on macOS that will execute any file as a script (identity of darwin-bundle of file-open-apps). */
const MACOS_SCRIPT_RUNNER_IDENTITIES = new Set([
  "darwin-bundle:com.apple.terminal",
  "darwin-bundle:com.googlecode.iterm2",
  "darwin-bundle:com.apple.scripteditor2",
  "darwin-bundle:com.apple.automator",
]);

function fileExtension(path: string): string {
  // Windows paths may have backslashes; NFKC makes the full-width suffix consistent with the ASCII suffix recognized by the system.
  const name = win32.basename(basename(path)).normalize("NFKC").trim().toLowerCase();
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(dot + 1) : "";
}

/** Returns true if the path itself or its real target (symbolic link) hits the executable class suffix of the current platform. */
export async function isExecutableFilePath(
  path: string,
  platform: NodeJS.Platform = process.platform,
): Promise<boolean> {
  const extensions = EXECUTABLE_EXTENSIONS[platform];
  if (!extensions) return false;
  const target = await realpath(path).catch(() => path);
  return extensions.has(fileExtension(path)) || extensions.has(fileExtension(target));
}

export function isScriptRunnerApplication(
  identity: string | undefined,
  platform: NodeJS.Platform = process.platform,
): boolean {
  return (
    platform === "darwin" &&
    MACOS_SCRIPT_RUNNER_IDENTITIES.has(identity?.trim().toLowerCase() ?? "")
  );
}

const MESSAGES: Record<
  Locale,
  { message: string; detail: (name: string) => string; open: string; cancel: string }
> = {
  "zh-CN": {
    message: "打开此文件可能会执行命令",
    detail: (name) => `系统会将“${name}”作为程序或脚本运行。只有确认来源可信时才继续。`,
    open: "仍然打开",
    cancel: "取消",
  },
  "en-US": {
    message: "Opening this file may run commands",
    detail: (name) =>
      `The system will run "${name}" as a program or script. Continue only if you trust where it came from.`,
    open: "Open anyway",
    cancel: "Cancel",
  },
  "ja-JP": {
    message: "このファイルを開くとコマンドが実行される可能性があります",
    detail: (name) =>
      `「${name}」はプログラムまたはスクリプトとして実行されます。発行元を信頼できる場合のみ続行してください。`,
    open: "そのまま開く",
    cancel: "キャンセル",
  },
  "ru-RU": {
    message: "Открытие этого файла может выполнить команды",
    detail: (name) =>
      `Система запустит «${name}» как программу или скрипт. Продолжайте, только если доверяете источнику.`,
    open: "Всё равно открыть",
    cancel: "Отмена",
  },
  "ko-KR": {
    message: "이 파일을 열면 명령이 실행될 수 있습니다",
    detail: (name) =>
      `"${name}"은(는) 프로그램 또는 스크립트로 실행됩니다. 출처를 신뢰하는 경우에만 계속하세요.`,
    open: "그래도 열기",
    cancel: "취소",
  },
};

/** Returns true after the user confirms; the default button and Esc are both cancel. */
export type ConfirmExecutableFileOpen = (path: string) => Promise<boolean>;

export function createExecutableFileOpenConfirmer(
  getLocale: () => Locale,
): ConfirmExecutableFileOpen {
  return async (path) => {
    const messages = MESSAGES[getLocale()];
    const options = {
      type: "warning" as const,
      title: "PixCode",
      message: messages.message,
      detail: messages.detail(win32.basename(basename(path))),
      buttons: [messages.cancel, messages.open],
      defaultId: 0,
      cancelId: 0,
      noLink: true,
    };
    const parent = BrowserWindow.getFocusedWindow();
    const { response } = parent
      ? await dialog.showMessageBox(parent, options)
      : await dialog.showMessageBox(options);
    return response === 1;
  };
}
