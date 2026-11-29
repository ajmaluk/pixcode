Unicode true
Name "PixCode preserve-files smoke"
OutFile "${OUTPUT_FILE}"
InstallDir "$TEMP\pixcode-preserve-files-smoke"
RequestExecutionLevel user
SilentInstall silent

!addincludedir "${NSIS_INCLUDE_DIR}"
!addincludedir "${ELECTRON_BUILDER_NSIS_INCLUDE_DIR}"
!addplugindir /x86-unicode "${NSIS_PLUGIN_DIR}"
!include "LogicLib.nsh"

!define APP_FILENAME "PixCode"
!define APP_EXECUTABLE_FILENAME "PixCode.exe"
!define APP_ID "dev.pixcode.preserve-files-smoke"
!define UNINSTALL_REGISTRY_KEY "Software\\PixCode\\InstallerPreserveFilesSmoke"
!define isUpdated `1 == 1`
; This fixture has no electron-builder uninstaller.nsh section; use a normal function for log smoke coverage.
!ifdef BUILD_UNINSTALLER
  !define PIXCODE_UNINSTALLER_FUNCTION_PREFIX ""
!endif

Var appExe
; Only the recovery scenario uses the old installation directory; a normal cleanup fixture must not leave unreferenced variables under /WX.
!ifndef BUILD_UNINSTALLER
  Var installationDir
!endif

!include "${PIXCODE_INSTALLER_NSH}"
; The production build loads the custom include first, then common.nsh declares the uninstaller name.
!define UNINSTALL_FILENAME "uninstaller.exe"
!ifndef BUILD_UNINSTALLER
  ; customHeader already includes PixCodeDefineCleanupSnapshot and the log initialization function;
  ; expanding it separately would cause duplicate macro definitions.
  !insertmacro customHeader

  Function .onInit
    !insertmacro preInit
  FunctionEnd
!endif

Section
  SetOutPath "$INSTDIR"
  File /oname=PixCode.exe "${FIXTURE_EXE}"
  StrCpy $appExe "$INSTDIR\PixCode.exe"
  !ifndef OMIT_MANIFEST
    FileOpen $0 "$INSTDIR\.pixcode-install-manifest" w
    FileWrite $0 "PixCode.exe$\r$\n"
    FileWrite $0 "owned-by-pixcode.txt$\r$\n"
    !ifdef SELF_MANIFEST
      FileWrite $0 ".pixcode-install-manifest$\r$\n"
    !endif
    FileWrite $0 "..\user-data.txt$\r$\n"
    FileClose $0
  !endif
  !ifdef FAIL_DELETE
    ; Keep the file handle open so Windows denies the manifest cleanup delete.
    FileOpen $0 "$INSTDIR\owned-by-pixcode.txt" w
    FileWrite $0 "old app payload"
  !else
    FileOpen $0 "$INSTDIR\owned-by-pixcode.txt" w
    FileWrite $0 "old app payload"
    FileClose $0
  !endif
  FileOpen $0 "$INSTDIR\user-data.txt" w
  FileWrite $0 "keep me"
  FileClose $0
  !ifdef RECOVERY_TEST
    FileOpen $0 "$INSTDIR\PixCode.exe" w
    FileWrite $0 "old application payload"
    FileClose $0
    InitPluginsDir
    File /oname=$PLUGINSDIR\old-cleanup.exe "${OLD_CLEANUP_EXE}"
    StrCpy $installationDir "$INSTDIR"
    !ifdef BACKUP_FAILURE
      ; Back up the main executable first, then block the next copy with an exclusive handle to verify a partial backup cannot be used for recovery.
      System::Call 'kernel32::CreateFileW(w "$INSTDIR\owned-by-pixcode.txt", i 0x80000000, i 0, p 0, i 3, i 0, p 0) p.R8'
    !endif
    !insertmacro customOldUninstallPrepare
    !ifdef BACKUP_FAILURE
      ; Fail only the backup; the old uninstall and new file writes are no longer affected by this fault handle.
      System::Call 'kernel32::CloseHandle(p R8)'
    !endif
    FileOpen $8 "$INSTDIR\backup-dir.txt" w
    FileWrite $8 "$PixCodeCleanupBackup"
    FileClose $8
    OneMoreAttempt:
    ExecWait '"$PLUGINSDIR\old-cleanup.exe" /S /D=$INSTDIR' $R0
    !ifdef RESTORE_FAILURE
      ; A same-named directory blocks main executable recovery; the backup must be retained and recovery must not be falsely reported as successful.
      CreateDirectory "$INSTDIR\PixCode.exe"
    !endif
    !ifdef BACKUP_DELETE_FAILURE
      ; Keep the handle open to prevent the installer from deleting the backup directory; closing it would let RMDir succeed and invalidate the scenario.
      CreateDirectory "$PixCodeCleanupBackup\hold"
      FileOpen $7 "$PixCodeCleanupBackup\hold\locked.txt" w
      FileWrite $7 "keep backup"
    !endif
    ${If} $R0 != 0
      !insertmacro customOldUninstallRetryFailed
    ${EndIf}
    !insertmacro customUnInstallCheck
  !else
    !insertmacro customRemoveFiles
  !endif
  ; After a successful cleanup, simulate the new version writing its files; failure paths must return before this point.
  SetOutPath "$INSTDIR"
  File /oname=PixCode.exe "${FIXTURE_EXE}"
  IfFileExists "$INSTDIR\owned-by-pixcode.txt" 0 pixcodeOwnedRemoved
    StrCpy $1 "present"
    Goto pixcodeWriteMarker
  pixcodeOwnedRemoved:
    StrCpy $1 "removed"
  pixcodeWriteMarker:
  FileOpen $0 "$INSTDIR\remove-result.txt" w
  FileWrite $0 "$1"
  FileClose $0
SectionEnd
