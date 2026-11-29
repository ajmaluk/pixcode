Unicode true
Name "PixCode installer.nsh smoke"
OutFile "${OUTPUT_FILE}"
InstallDir "$TEMP\pixcode-installer-nsh-smoke"
RequestExecutionLevel user
SilentInstall silent

!addincludedir "${NSIS_INCLUDE_DIR}"
!addincludedir "${ELECTRON_BUILDER_NSIS_INCLUDE_DIR}"

!include "LogicLib.nsh"
!ifndef BUILD_UNINSTALLER
  !include "MUI2.nsh"
  !include "StrContains.nsh"
!endif

!define APP_DESCRIPTION "PixCode NSIS smoke fixture"
!define APP_FILENAME "PixCode"
!define APP_ID "dev.pixcode.installer-nsh-smoke"
!define UNINSTALL_REGISTRY_KEY "Software\\PixCodeInstallerSmoke\\{7C2A992D-72BB-4F8C-8DF0-0EA8A7B1F1C3}"
; This fixture invokes the cleanup macro from a normal section; electron-builder's real uninstaller uses un.*.
!ifdef BUILD_UNINSTALLER
  !define PIXCODE_UNINSTALLER_FUNCTION_PREFIX ""
!endif
; Simulate a manually launched overwrite installer without --updated.
!define isUpdated `1 == 0`
!define allowToChangeInstallationDirectory
!define PIXCODE_INSTALLER_DEFAULT_LOG_PATH "${DEFAULT_LOG_PATH}"
!define PIXCODE_INSTALLER_ELEVATED_LOG_PATH "${ELEVATED_LOG_PATH}"
!ifdef FORCE_ELEVATED_INNER
  !define PIXCODE_INSTALLER_IS_ELEVATED_INNER `1 == 1`
!endif

Var appExe
Var launchLink
Var newStartMenuLink
Var newDesktopLink
Var keepShortcuts

!include "${PIXCODE_INSTALLER_NSH}"
; Keep the order consistent with the production build: constants from common.nsh are only available after the custom include.
!define UNINSTALL_FILENAME "uninstaller.exe"
; Regression cause: when electron-builder generates the header asynchronously, the custom include may run before the plugin directory is registered.
; Normal scenarios use the real UAC predicate so a permanently false stub cannot hide compile errors from an unavailable plugin.
!addplugindir /x86-unicode "${NSIS_PLUGIN_DIR}"
!ifndef BUILD_UNINSTALLER
  !insertmacro customHeader
  !ifdef allowToChangeInstallationDirectory
    !error "customHeader must enable shortcut preservation for manual overwrite"
  !endif
  !insertmacro customPageAfterChangeDir

  Function .onInit
    !insertmacro preInit
  FunctionEnd
!endif

Section
  SetOutPath "$INSTDIR"
  File /oname=PixCode.exe "${FIXTURE_EXE}"
  StrCpy $appExe "$INSTDIR\PixCode.exe"
  StrCpy $launchLink "$INSTDIR\stale-target.exe"
  StrCpy $newStartMenuLink "$INSTDIR\start-menu.lnk"
  StrCpy $newDesktopLink "$INSTDIR\desktop.lnk"
  StrCpy $keepShortcuts "true"

  !ifdef PRECREATE_SHORTCUTS
    !ifdef STALE_SHORTCUTS
      CreateShortCut "$newStartMenuLink" "$INSTDIR\stale-target.exe" "--stale"
      CreateShortCut "$newDesktopLink" "$INSTDIR\stale-target.exe" "--stale"
    !else
      CreateShortCut "$newStartMenuLink" "$appExe" "--preserved"
      CreateShortCut "$newDesktopLink" "$appExe" "--preserved"
    !endif

    !ifndef BUILD_UNINSTALLER
      Push "$newStartMenuLink"
      Call PixCodeReadShortcutTarget
      Pop $R8
      FileOpen $0 "$INSTDIR\read-shortcut-target.txt" w
      FileWrite $0 "$R8"
      FileClose $0

      ; Diagnostics: record the exact path forms and comparison results the repair macro sees,
      ; so a failing Windows run reports why the shortcut was treated as mismatched.
      System::Call 'kernel32::GetLongPathNameW(w "$appExe", w .R1, i ${NSIS_MAX_STRLEN}) i.R2'
      System::Call 'kernel32::GetLongPathNameW(w "$R8", w .R3, i ${NSIS_MAX_STRLEN}) i.R4'
      System::Call 'kernel32::lstrcmpiW(w "$R8", w "$appExe") i.R5'
      System::Call 'kernel32::lstrcmpiW(w "$R8", w "$R1") i.R6'
      FileOpen $0 "$INSTDIR\shortcut-compare.txt" w
      FileWrite $0 "appExe=<$appExe>$\r$\n"
      FileWrite $0 "target=<$R8>$\r$\n"
      FileWrite $0 "appExeLong=<$R1> result=$R2$\r$\n"
      FileWrite $0 "targetLong=<$R3> result=$R4$\r$\n"
      FileWrite $0 "compareRaw=$R5 compareLong=$R6$\r$\n"
      FileClose $0
    !endif
  !endif

  !ifndef BUILD_UNINSTALLER
    SetDetailsPrint none
    !insertmacro customInit
    ; The real electron-builder template invokes these hooks at the same points.
    !insertmacro customInstallSectionStarted
    !insertmacro customInstallCleanupStarted
    !insertmacro customInstallCleanupCompleted
    !insertmacro customInstallExtractStarted
    !insertmacro customInstallExtractCompleted
    !insertmacro customInstallShortcutsStarted
    !insertmacro customInstallShortcutsCompleted
    !insertmacro customInstall
  !endif

  FileOpen $0 "$INSTDIR\launch-link.txt" w
  FileWrite $0 "$launchLink"
  FileClose $0

  ; Expand cleanup diagnostics in the uninstaller smoke fixture so /WX checks the reference.
  !ifdef BUILD_UNINSTALLER
    !insertmacro customRemoveFiles
  !endif

  ; customInstall writes InstallLocation to the fixture-specific registry key; it must be cleaned up after the run,
  ; and must not leave residue on the test machine (spec: fixtures must not write to the real registry).
  DeleteRegKey HKCU "Software\PixCodeInstallerSmoke"

SectionEnd
