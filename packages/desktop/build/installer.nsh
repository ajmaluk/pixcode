!include nsDialogs.nsh
!include FileFunc.nsh

!ifndef PIXCODE_INSTALLER_DEFAULT_LOG_PATH
  !define PIXCODE_INSTALLER_DEFAULT_LOG_PATH "$TEMP\PixCode-installer.log"
!endif
!ifndef PIXCODE_INSTALLER_ELEVATED_LOG_PATH
  !define PIXCODE_INSTALLER_ELEVATED_LOG_PATH "$WINDIR\Logs\PixCode-installer.log"
!endif
!ifndef PIXCODE_INSTALLER_IS_ELEVATED_INNER
  ; Why: the source is only simulated inside the test fixture; if the production default were always false, the elevated process would keep using the caller's /LOG.
  ; Uses the same UAC criterion as electron-builder; the isolated fixture can still override it explicitly without changing the real elevation flow.
  !include UAC.nsh
  !define PIXCODE_INSTALLER_IS_ELEVATED_INNER `${UAC_IsInnerInstance}`
!endif

!ifndef PIXCODE_INSTALLER_PROCESS_HELPER
  ; CR-01: plain NSIS only has APP_64/APP_ARM64 (archive paths), not APP_DIR_*;
  ; production builds write a per-architecture helper define file from afterPack (see electron-builder.config.js),
  ; and include it at compile time for the target architecture; when missing, the macro fails explicitly at the real use site instead of here.
  !ifdef APP_ARM64
    !include /NONFATAL "${__FILEDIR__}\generated\pixcode-process-helper-arm64.nsh"
  !else
    !include /NONFATAL "${__FILEDIR__}\generated\pixcode-process-helper-x64.nsh"
  !endif
!endif

!ifndef PIXCODE_INSTALL_MANIFEST_NAME
  !define PIXCODE_INSTALL_MANIFEST_NAME ".pixcode-install-manifest"
!endif

!ifndef PIXCODE_UNINSTALLER_LOG_PATH
  !define PIXCODE_UNINSTALLER_LOG_PATH "$TEMP\PixCode-uninstaller.log"
!endif
!ifndef PIXCODE_UNINSTALLER_FUNCTION_PREFIX
  !define PIXCODE_UNINSTALLER_FUNCTION_PREFIX "un."
!endif

!ifdef BUILD_UNINSTALLER
  Var PixCodeUninstallerLogUnavailable

  ; The uninstaller deletes old files only during updates; the cleanup phase is recorded separately so the outer layer does not misreport permission or space errors as the app still running.
  !macro PixCodeReportUninstallerStage MESSAGE
    DetailPrint "PixCode: ${MESSAGE}"
    Push "${MESSAGE}"
    Call ${PIXCODE_UNINSTALLER_FUNCTION_PREFIX}PixCodeWriteUninstallerLog
  !macroend

  Function ${PIXCODE_UNINSTALLER_FUNCTION_PREFIX}PixCodeWriteUninstallerLog
    Exch $R9
    Push $R0
    Push $R1
    Push $R2

    StrCmp $PixCodeUninstallerLogUnavailable "1" pixcodeUninstallerLogDone
    ClearErrors
    FileOpen $R1 "${PIXCODE_UNINSTALLER_LOG_PATH}" a
    IfErrors pixcodeUninstallerLogFailed pixcodeUninstallerLogWrite
    pixcodeUninstallerLogWrite:
      System::Call "kernel32::GetCurrentProcessId() i.R0"
      FileSeek $R1 0 END
      FileWrite $R1 "[pid=$R0] $R9$\r$\n"
      FileClose $R1
      Goto pixcodeUninstallerLogDone
    pixcodeUninstallerLogFailed:
      ; An unwritable log must not change the uninstall result; keep the original cleanup error for the outer layer.
      StrCpy $PixCodeUninstallerLogUnavailable "1"
      ClearErrors
    pixcodeUninstallerLogDone:
      Pop $R2
      Pop $R1
      Pop $R0
      Pop $R9
  FunctionEnd

  !macro customRemoveFilesDiagnosticsStart
    !insertmacro PixCodeReportUninstallerStage "cleanup-started"
  !macroend

  !macro customRemoveFilesDiagnosticsComplete
    !insertmacro PixCodeReportUninstallerStage "cleanup-completed"
  !macroend
!endif

!macro customRemoveFiles
  ; Bugfix: electron-builder recursively deletes the whole $INSTDIR on update, including unrelated files the user put there.
  ; Delete only entries from the ownership manifest generated with the previous version; when the manifest is missing, migrating from an older version keeps a fail-open retention policy.
  ${if} ${isUpdated}
    !ifdef BUILD_UNINSTALLER
      !insertmacro customRemoveFilesDiagnosticsStart
    !endif
    ClearErrors
    FileOpen $R0 "$INSTDIR\${PIXCODE_INSTALL_MANIFEST_NAME}" r
    IfErrors pixcodeManifestMissing

    pixcodeManifestRead:
      ClearErrors
      FileRead $R0 $R1
      IfErrors pixcodeManifestClose
      ; NSIS FileRead keeps the trailing CRLF; packaged manifests always end lines with LF, so strip the two trailing characters first.
      StrCpy $R1 $R1 -2
      StrCmp $R1 "" pixcodeManifestRead

      ; Reject absolute paths and ".." prefixes so a corrupt or tampered manifest cannot delete outside the install directory.
      StrCpy $R2 $R1 1
      StrCmp $R2 "\\" pixcodeManifestRead
      StrCmp $R2 "/" pixcodeManifestRead
      StrCpy $R2 $R1 2
      StrCmp $R2 ".." pixcodeManifestRead
      StrCmp $R1 "${UNINSTALL_FILENAME}" pixcodeManifestRead
      ; The manifest is currently-open metadata; a self-referencing entry must not be deleted as a regular payload.
      StrCmp $R1 "${PIXCODE_INSTALL_MANIFEST_NAME}" pixcodeManifestRead
      GetFullPathName $R2 "$INSTDIR\$R1"
      StrCmp $R2 "$INSTDIR\$R1" 0 pixcodeManifestRead

      ; The current-version uninstaller and the outer installer are separate processes; log each entry to the uninstaller log so the files actually attempted are auditable.
      !ifdef BUILD_UNINSTALLER
        !insertmacro PixCodeReportUninstallerStage "cleanup-file path=$R1"
      !endif
      ClearErrors
      Delete "$INSTDIR\$R1"
      IfErrors pixcodeManifestDeleteFailed
      Goto pixcodeManifestRead

    pixcodeManifestDeleteFailed:
      System::Call 'kernel32::GetLastError() i.R2'
      FileClose $R0
      !ifdef BUILD_UNINSTALLER
        !insertmacro PixCodeReportUninstallerStage "cleanup-failed reason=delete-failed path=$R1 win32-error=$R2"
      !endif
      Abort "Cannot delete previous-version files: $INSTDIR\$R1 (Win32 error $R2)"

    pixcodeManifestClose:
      FileClose $R0
      Goto pixcodeManifestDone

    pixcodeManifestMissing:
      ; No manifest exists on the first upgrade from an older version, so ownership cannot be guessed and user files must not be deleted.
      !ifdef BUILD_UNINSTALLER
        !insertmacro PixCodeReportUninstallerStage "cleanup-skipped reason=manifest-missing action=preserve"
      !endif
      ClearErrors

    pixcodeManifestDone:
      !ifdef BUILD_UNINSTALLER
        !insertmacro customRemoveFilesDiagnosticsComplete
      !endif
  ${else}
    ; A normal uninstall keeps electron-builder's full-delete semantics; the ownership manifest only constrains overwrite updates.
    SetOutPath $TEMP
    RMDir /r $INSTDIR
  ${endIf}
!macroend

!ifndef BUILD_UNINSTALLER
  Var PixCodeInstallerLogPath
  Var PixCodeInstallerLogUnavailable
  Var PixCodeInstallerProcessRole
  Var PixCodeUninstallerDetailsUnavailable
  Var PixCodePreviousUninstallerSupportsManifest

  ; The details panel and the file log share one stage event so silent installs do not lose key context.
  !macro PixCodeReportInstallerStage MESSAGE
    SetDetailsPrint listonly
    DetailPrint "PixCode: ${MESSAGE}"
    Push "${MESSAGE}"
    Call PixCodeWriteInstallerLog
  !macroend

  Function PixCodeWriteInstallerLog
    Exch $R9
    Push $R0
    Push $R1
    Push $R2

    StrCmp $PixCodeInstallerLogPath "" pixcodeInstallerLogDone
    StrCmp $PixCodeInstallerLogUnavailable "1" pixcodeInstallerLogDone
    StrCpy $R2 0
    pixcodeInstallerLogOpen:
      ClearErrors
      FileOpen $R1 $PixCodeInstallerLogPath a
      IfErrors pixcodeInstallerLogRetry pixcodeInstallerLogWrite
    pixcodeInstallerLogRetry:
      IntOp $R2 $R2 + 1
      IntCmp $R2 3 pixcodeInstallerLogFailed pixcodeInstallerLogWait pixcodeInstallerLogFailed
    pixcodeInstallerLogWait:
      Sleep 50
      Goto pixcodeInstallerLogOpen
    pixcodeInstallerLogWrite:
      System::Call "kernel32::GetCurrentProcessId() i.R0"
      FileSeek $R1 0 END
      FileWrite $R1 "[pid=$R0] $R9$\r$\n"
      FileClose $R1
      Goto pixcodeInstallerLogDone
    pixcodeInstallerLogFailed:
      StrCpy $PixCodeInstallerLogUnavailable "1"
      ClearErrors
    pixcodeInstallerLogDone:
      Pop $R2
      Pop $R1
      Pop $R0
      Pop $R9
  FunctionEnd

  Function PixCodeResetUninstallerLog
    StrCpy $PixCodeUninstallerDetailsUnavailable ""
    ClearErrors
    FileOpen $R0 "${PIXCODE_UNINSTALLER_LOG_PATH}" w
    IfErrors pixcodeUninstallerDetailsResetFailed pixcodeUninstallerDetailsResetSucceeded
    pixcodeUninstallerDetailsResetSucceeded:
      FileClose $R0
      Goto pixcodeUninstallerDetailsResetDone
    pixcodeUninstallerDetailsResetFailed:
      ; Installation continues when the outer details view cannot read the old uninstaller log; the file log and exit code remain authoritative.
      StrCpy $PixCodeUninstallerDetailsUnavailable "1"
      ClearErrors
    pixcodeUninstallerDetailsResetDone:
  FunctionEnd

  Function PixCodeShowUninstallerCleanupDetails
    Push $R0
    Push $R1
    Push $R2

    StrCmp $PixCodeUninstallerDetailsUnavailable "1" pixcodeShowUninstallerDetailsDone
    ClearErrors
    FileOpen $R0 "${PIXCODE_UNINSTALLER_LOG_PATH}" r
    IfErrors pixcodeShowUninstallerDetailsDone
    pixcodeShowUninstallerDetailsRead:
      ClearErrors
      FileRead $R0 $R1
      IfErrors pixcodeShowUninstallerDetailsClose
      StrCmp $R1 "" pixcodeShowUninstallerDetailsRead
      SetDetailsPrint listonly
      DetailPrint "PixCode: cleanup-log $R1"
      Goto pixcodeShowUninstallerDetailsRead
    pixcodeShowUninstallerDetailsClose:
      FileClose $R0
    pixcodeShowUninstallerDetailsDone:
      Pop $R2
      Pop $R1
      Pop $R0
  FunctionEnd

  !macro preInit
    Call PixCodeInitializeInstallerLog
  !macroend

  !macro customInit
    IfSilent pixcodeInstallerInitSilent pixcodeInstallerInitInteractive
    pixcodeInstallerInitSilent:
      !insertmacro PixCodeReportInstallerStage "installer-initialized mode=silent"
      Goto pixcodeInstallerInitDone
    pixcodeInstallerInitInteractive:
      !insertmacro PixCodeReportInstallerStage "installer-initialized mode=interactive"
    pixcodeInstallerInitDone:
  !macroend

  ; These macros are called in install order by the electron-builder installSection.nsh patch applied at packaging time.
  ; Only stage markers go to details and the log; extracted-file details come from NSIS File output in listonly mode.
  !macro customInstallSectionStarted
    !insertmacro PixCodeReportInstallerStage "install-started"
  !macroend

  !macro customInstallCleanupStarted
    Call PixCodeResetUninstallerLog
    !insertmacro PixCodeReportInstallerStage "cleanup-started"
  !macroend

  !macro customInstallCleanupCompleted
    !insertmacro PixCodeReportInstallerStage "cleanup-completed"
    Call PixCodeShowUninstallerCleanupDetails
  !macroend

  !macro customInstallExtractStarted
    !insertmacro PixCodeReportInstallerStage "extract-started"
  !macroend

  !macro customInstallExtractCompleted
    !insertmacro PixCodeReportInstallerStage "extract-completed"
  !macroend

  !macro customInstallShortcutsStarted
    !insertmacro PixCodeReportInstallerStage "shortcuts-started"
  !macroend

  !macro customInstallShortcutsCompleted
    !insertmacro PixCodeReportInstallerStage "shortcuts-completed"
  !macroend

  Function PixCodeDetectPreviousUninstallerCapabilities
    StrCpy $PixCodePreviousUninstallerSupportsManifest "0"
    ; The manifest is an uninstaller capability marker: its presence means the old uninstaller deletes selectively by manifest.
    IfFileExists "$INSTDIR\${PIXCODE_INSTALL_MANIFEST_NAME}" 0 pixcodePreviousUninstallerCapabilityCheckNested
      StrCpy $PixCodePreviousUninstallerSupportsManifest "1"
      Return

    pixcodePreviousUninstallerCapabilityCheckNested:
      ; The assisted installer's directory page adds the APP_FILENAME subdirectory only later at instfilesPre; support both shapes ahead of time.
      IfFileExists "$INSTDIR\${APP_FILENAME}\${PIXCODE_INSTALL_MANIFEST_NAME}" 0 pixcodePreviousUninstallerCapabilityDone
        StrCpy $PixCodePreviousUninstallerSupportsManifest "1"

    pixcodePreviousUninstallerCapabilityDone:
  FunctionEnd

  !macro PixCodeCleanupErrorMessage CHINESE ENGLISH
    ${If} $LANGUAGE == 2052
      MessageBox MB_OK|MB_ICONSTOP "${CHINESE}" /SD IDOK
    ${Else}
      MessageBox MB_OK|MB_ICONSTOP "${ENGLISH}" /SD IDOK
    ${EndIf}
  !macroend

  Var PixCodeCleanupSource
  Var PixCodeCleanupBackup
  Var PixCodeCleanupMode
  Var PixCodeCleanupFailed
  Var PixCodeCleanupManifest
  Var PixCodeCleanupManifestHasSelf

  ; Why: updates of an already-exited app must not be blocked when PowerShell or Add-Type is disabled; the bundled helper validates handles by path.
  !macro PixCodeStopPreviousInstallProcesses
    InitPluginsDir
    SetOutPath "$PLUGINSDIR"
    ; CR-01: plain NSIS only has APP_64/APP_ARM64 (archive paths), not APP_DIR_*;
    ; the helper source comes from the generated define at the top of this file; a missing define fails explicitly here and must not fall back to archive macros.
    !ifndef PIXCODE_INSTALLER_PROCESS_HELPER
      !error "Installer process helper requires PIXCODE_INSTALLER_PROCESS_HELPER or generated define"
    !endif
    File /oname=pixcode-installer-process-helper.exe "${PIXCODE_INSTALLER_PROCESS_HELPER}"
    nsExec::ExecToStack /TIMEOUT=30000 `"$PLUGINSDIR\pixcode-installer-process-helper.exe" "$installationDir\${APP_EXECUTABLE_FILENAME}"`
    Pop $R1
    Pop $R2
    StrCmp $R1 "0" pixcodePreviousProcessesStopped
    !insertmacro PixCodeReportInstallerStage "process-cleanup-failed exit-code=$R1 install-dir=$installationDir details=$R2"
    !insertmacro PixCodeCleanupErrorMessage "Cannot verify or close previous-version processes. Setup stopped. Close PixCode and retry. Process details: $R2" "Cannot verify or close previous-version processes. Setup stopped. Close PixCode and retry. Process details: $R2"
    SetErrorLevel 2
    Quit
    pixcodePreviousProcessesStopped:
      !insertmacro PixCodeReportInstallerStage "process-cleanup-completed install-dir=$installationDir details=$R2"
  !macroend

  ; Files the old uninstaller deleted do not come back on their own. The new installer saves managed files before calling the old code,
  ; and only a complete backup is used to recover from a failed cleanup; a failed backup does not block installation.
  ; Custom includes run before common.nsh; expand lazily so the uninstaller name is defined and production packaging does not warn 6000.
  !macro PixCodeDefineCleanupSnapshot
  Function PixCodeCleanupSnapshot
    Push $R0
    Push $R1
    Push $R2
    Push $R3
    Push $R4
    Push $R5
    StrCpy $R5 ""
    StrCpy $PixCodeCleanupFailed "0"
    StrCmp $PixCodeCleanupMode "restore" pixcodeSnapshotRead
    StrCpy $PixCodeCleanupBackup ""
    StrCpy $PixCodeCleanupManifestHasSelf "0"
    IfFileExists "$PixCodeCleanupSource\${PIXCODE_INSTALL_MANIFEST_NAME}" 0 pixcodeSnapshotDone
    ${GetParent} $PixCodeCleanupSource $R0
    ClearErrors
    GetTempFileName $PixCodeCleanupBackup $R0
    IfErrors pixcodeSnapshotFailed
    Delete "$PixCodeCleanupBackup"
    CreateDirectory "$PixCodeCleanupBackup"
    IfErrors pixcodeSnapshotFailed
    System::Call 'kernel32::CopyFileW(w "$PixCodeCleanupSource\${PIXCODE_INSTALL_MANIFEST_NAME}", w "$PixCodeCleanupBackup\${PIXCODE_INSTALL_MANIFEST_NAME}", i 1) i.R3 ?e'
    Pop $R4
    StrCmp $R3 "0" pixcodeSnapshotFailed
    GetTempFileName $PixCodeCleanupManifest "$PixCodeCleanupBackup"
    IfErrors pixcodeSnapshotFailed
    FileOpen $R5 "$PixCodeCleanupManifest" w
    IfErrors pixcodeSnapshotFailed

    pixcodeSnapshotRead:
      StrCmp $PixCodeCleanupBackup "" pixcodeSnapshotDone
      ClearErrors
      FileOpen $R0 "$PixCodeCleanupBackup\${PIXCODE_INSTALL_MANIFEST_NAME}" r
      IfErrors pixcodeSnapshotFailed
    pixcodeSnapshotNext:
      ClearErrors
      FileRead $R0 $R1
      IfErrors pixcodeSnapshotClose
      StrCpy $R1 $R1 -2
      StrCmp $R1 "" pixcodeSnapshotNext
      StrCmp $PixCodeCleanupMode "restore" pixcodeSnapshotValidateEntry
      StrCmp $R1 "${PIXCODE_INSTALL_MANIFEST_NAME}" pixcodeSnapshotSelfEntry
      FileWrite $R5 "$R1$\r$\n"
      IfErrors pixcodeSnapshotFailedClose
      Goto pixcodeSnapshotValidateEntry
    pixcodeSnapshotSelfEntry:
      StrCpy $PixCodeCleanupManifestHasSelf "1"
      Goto pixcodeSnapshotNext
    pixcodeSnapshotFailedClose:
      StrCpy $PixCodeCleanupFailed "1"
      Goto pixcodeSnapshotClose
    pixcodeSnapshotValidateEntry:
      ; Accept only canonical relative paths from the manifest; reject escapes, wildcards, and the uninstaller itself.
      StrCpy $R2 $R1 1
      StrCmp $R2 "\" pixcodeSnapshotNext
      StrCmp $R2 "/" pixcodeSnapshotNext
      StrCpy $R2 $R1 2
      StrCmp $R2 ".." pixcodeSnapshotNext
      StrCmp $R1 "${UNINSTALL_FILENAME}" pixcodeSnapshotNext
      ; The manifest was backed up separately before the loop; an exclusive copy of a self-reference would abort the update because the target exists.
      StrCmp $R1 "${PIXCODE_INSTALL_MANIFEST_NAME}" pixcodeSnapshotNext
      ; Windows NSIS returns an empty path for a deleted target; when restoring, check the backup that still exists instead of skipping a file to restore.
      StrCpy $R3 "$PixCodeCleanupSource"
      StrCmp $PixCodeCleanupMode "restore" 0 +2
        StrCpy $R3 "$PixCodeCleanupBackup"
      GetFullPathName $R2 "$R3\$R1"
      StrCmp $R2 "$R3\$R1" 0 pixcodeSnapshotNext
      StrCpy $R2 0
    pixcodeSnapshotValidate:
      StrCpy $R3 $R1 1 $R2
      StrCmp $R3 "" pixcodeSnapshotCopy
      StrCmp $R3 "*" pixcodeSnapshotInvalidPath
      StrCmp $R3 "?" pixcodeSnapshotInvalidPath
      StrCmp $R3 ":" pixcodeSnapshotInvalidPath
      IntOp $R2 $R2 + 1
      Goto pixcodeSnapshotValidate
    pixcodeSnapshotInvalidPath:
      StrCpy $PixCodeCleanupFailed "1"
      Goto pixcodeSnapshotClose
    pixcodeSnapshotCopy:
      StrCmp $PixCodeCleanupMode "restore" pixcodeSnapshotRestore
      IfFileExists "$PixCodeCleanupSource\$R1" 0 pixcodeSnapshotNext
      ${GetParent} "$PixCodeCleanupBackup\$R1" $R2
      CreateDirectory "$R2"
      System::Call 'kernel32::CopyFileW(w "$PixCodeCleanupSource\$R1", w "$PixCodeCleanupBackup\$R1", i 1) i.R3 ?e'
      Pop $R4
      Goto pixcodeSnapshotCopyResult
    pixcodeSnapshotRestore:
      IfFileExists "$PixCodeCleanupBackup\$R1" 0 pixcodeSnapshotNext
      IfFileExists "$PixCodeCleanupSource\$R1" 0 pixcodeSnapshotRestoreMissing
      ; A directory with the same name cannot stand in for a restored file, or the main executable would be reported as restored.
      System::Call 'kernel32::GetFileAttributesW(w "$PixCodeCleanupSource\$R1") i.R3'
      IntOp $R3 $R3 & 0x10
      StrCmp $R3 0 pixcodeSnapshotNext
      StrCpy $PixCodeCleanupFailed "1"
      Goto pixcodeSnapshotNext
    pixcodeSnapshotRestoreMissing:
      ${GetParent} "$PixCodeCleanupSource\$R1" $R2
      CreateDirectory "$R2"
      System::Call 'kernel32::CopyFileW(w "$PixCodeCleanupBackup\$R1", w "$PixCodeCleanupSource\$R1", i 1) i.R3 ?e'
      Pop $R4
    pixcodeSnapshotCopyResult:
      ; System's ?e saves the Win32 error when CopyFileW returns, before later plugin calls can overwrite GetLastError.
      StrCmp $R3 "0" 0 pixcodeSnapshotNext
      !insertmacro PixCodeReportInstallerStage "cleanup-$PixCodeCleanupMode-file-failed path=$R1 win32-error=$R4"
      StrCpy $PixCodeCleanupFailed "1"
      StrCmp $PixCodeCleanupMode "restore" pixcodeSnapshotNext
    pixcodeSnapshotClose:
      FileClose $R0
      StrCmp $PixCodeCleanupMode "restore" pixcodeSnapshotRestoreManifest
      FileClose $R5
      StrCpy $R5 ""
      StrCmp $PixCodeCleanupFailed "1" pixcodeSnapshotDone
      StrCmp $PixCodeCleanupManifestHasSelf "1" 0 pixcodeSnapshotDone
      ; The old uninstaller also deletes the manifest while it is open. After a complete backup, atomically remove only the self-reference so the old code can read it.
      System::Call 'kernel32::MoveFileExW(w "$PixCodeCleanupManifest", w "$PixCodeCleanupSource\${PIXCODE_INSTALL_MANIFEST_NAME}", i 9) i.R3 ?e'
      Pop $R4
      StrCmp $R3 "0" pixcodeSnapshotFailed pixcodeSnapshotDone
    pixcodeSnapshotRestoreManifest:
      ; The old manifest may still exist but without the self-reference; a failed rollback must restore the original bytes, not merely fill in missing files.
      System::Call 'kernel32::CopyFileW(w "$PixCodeCleanupBackup\${PIXCODE_INSTALL_MANIFEST_NAME}", w "$PixCodeCleanupSource\${PIXCODE_INSTALL_MANIFEST_NAME}", i 0) i.R3 ?e'
      Pop $R4
      StrCmp $R3 "0" pixcodeSnapshotFailed pixcodeSnapshotDone
    pixcodeSnapshotFailed:
      StrCpy $PixCodeCleanupFailed "1"
    pixcodeSnapshotDone:
      StrCmp $R5 "" +2
        FileClose $R5
      !insertmacro PixCodeReportInstallerStage "cleanup-$PixCodeCleanupMode-completed failed=$PixCodeCleanupFailed backup=$PixCodeCleanupBackup"
      Pop $R5
      Pop $R4
      Pop $R3
      Pop $R2
      Pop $R1
      Pop $R0
  FunctionEnd
  !macroend

  !macro customOldUninstallPrepare
    StrCpy $PixCodeCleanupSource "$installationDir"
    !insertmacro PixCodeStopPreviousInstallProcesses
    StrCpy $PixCodeCleanupMode "backup"
    Call PixCodeCleanupSnapshot
    ${If} $PixCodeCleanupFailed == "1"
      ; Why: the backup is optional protection; on failure discard the partial backup so a failed old uninstall does not restore from it by mistake.
      !insertmacro PixCodeReportInstallerStage "cleanup-backup-skipped path=$PixCodeCleanupBackup"
      StrCmp $PixCodeCleanupBackup "" pixcodePreviousBackupCleanupDone
      ClearErrors
      RMDir /r "$PixCodeCleanupBackup"
      IfErrors pixcodePreviousBackupCleanupFailed
      Goto pixcodePreviousBackupCleanupDone
      pixcodePreviousBackupCleanupFailed:
        !insertmacro PixCodeReportInstallerStage "cleanup-backup-delete-failed path=$PixCodeCleanupBackup"
      pixcodePreviousBackupCleanupDone:
      StrCpy $PixCodeCleanupBackup ""
    ${EndIf}
  !macroend

  !macro customOldUninstallRetryFailed
    ; Upstream reports any non-zero uninstall exit as "app not closed"; the actual process check still belongs to CHECK_APP_RUNNING.
    ; After a failed backup there is no complete backup to restore; the prompt must match whether recovery is possible and must not promise it without a backup.
    StrCmp $PixCodeCleanupBackup "" pixcodeRetryExhaustedNoBackup
    !insertmacro PixCodeReportInstallerStage "cleanup-retries-exhausted exit-code=$R0 recoverable=1"
    ${If} $LANGUAGE == 2052
      MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "Previous version cleanup failed (exit code $R0). Resolve file locks or permissions and retry, or cancel to restore the previous version. Log: $PixCodeInstallerLogPath" /SD IDCANCEL IDRETRY OneMoreAttempt
    ${Else}
      MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "Previous version cleanup failed (exit code $R0). Resolve file locks or permissions and retry, or cancel to restore the previous version. Log: $PixCodeInstallerLogPath" /SD IDCANCEL IDRETRY OneMoreAttempt
    ${EndIf}
    Goto pixcodeRetryExhaustedDone
    pixcodeRetryExhaustedNoBackup:
    !insertmacro PixCodeReportInstallerStage "cleanup-retries-exhausted exit-code=$R0 recoverable=0"
    ${If} $LANGUAGE == 2052
      MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "Previous version cleanup failed (exit code $R0). No complete backup exists for this update: retry after resolving file locks, or cancel to exit setup without automatic restore. Log: $PixCodeInstallerLogPath" /SD IDCANCEL IDRETRY OneMoreAttempt
    ${Else}
      MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "Previous version cleanup failed (exit code $R0). No complete backup exists for this update: retry after resolving file locks, or cancel to exit setup without automatic restore. Log: $PixCodeInstallerLogPath" /SD IDCANCEL IDRETRY OneMoreAttempt
    ${EndIf}
    pixcodeRetryExhaustedDone:
  !macroend

  Function PixCodeFinishOldUninstall
    ${If} $R0 != 0
      ; Why: without a complete backup the restore cannot use a partial copy; the failed old uninstall is still reported by the original flow.
      StrCmp $PixCodeCleanupBackup "" pixcodeFinishOldUninstallDone
      StrCpy $PixCodeCleanupMode "restore"
      Call PixCodeCleanupSnapshot
      ${If} $PixCodeCleanupFailed == "1"
        !insertmacro PixCodeCleanupErrorMessage "Cannot restore the previous version. Backup retained: $PixCodeCleanupBackup. Log: $PixCodeInstallerLogPath" "Cannot restore the previous version. Backup retained: $PixCodeCleanupBackup. Log: $PixCodeInstallerLogPath"
        Return
      ${EndIf}
    ${EndIf}
    StrCmp $PixCodeCleanupBackup "" pixcodeFinishOldUninstallDone
    ClearErrors
    RMDir /r "$PixCodeCleanupBackup"
    IfErrors pixcodeFinishOldUninstallBackupDeleteFailed
    StrCpy $PixCodeCleanupBackup ""
    Goto pixcodeFinishOldUninstallDone
    pixcodeFinishOldUninstallBackupDeleteFailed:
      ; Why: a backup-cleanup failure does not affect the old uninstall result or later installation; keep the path only for diagnosis.
      !insertmacro PixCodeReportInstallerStage "cleanup-backup-delete-failed path=$PixCodeCleanupBackup"
    pixcodeFinishOldUninstallDone:
  FunctionEnd

  !macro customUnInstallCheck
    Call PixCodeFinishOldUninstall
    ; handleUninstallResult puts the old uninstaller exit code in $R0; on failure show cleanup diagnostics
    ; instead of reusing appCannotBeClosed (that copy only fits a process lock).
    ${if} $R0 != 0
      ; Why: silent auto-update is unattended, and a modal without /SD waits forever for a click,
      ; so an explicit exit code could never reach electron-updater. Use IDOK in silent mode and still show the prompt interactively.
      SetDetailsPrint listonly
      DetailPrint "PixCode: cleanup-failed exit-code=$R0"
      Call PixCodeShowUninstallerCleanupDetails
      ; The final error also follows the installer language so it does not switch back to Chinese after English Retry/Cancel.
      !insertmacro PixCodeCleanupErrorMessage "Previous version cleanup failed (exit code $R0). Files may be in use, permissions may be insufficient, or disk space may be low. Log: ${PIXCODE_UNINSTALLER_LOG_PATH}" "Previous version cleanup failed (exit code $R0). Files may be in use, permissions may be insufficient, or disk space may be low. Log: ${PIXCODE_UNINSTALLER_LOG_PATH}"
      SetErrorLevel 2
      Quit
    ${endif}
  !macroend

  !macro customUnInstallCheckCurrentUser
    ; When a per-machine install switches to an HKCU older version, electron-builder takes another hook;
    ; reuse the same diagnostics so the same cleanup failure does not fall back to default copy because of a different registry root.
    !insertmacro customUnInstallCheck
  !macroend
!endif

!define PIXCODE_INSTALL_DIR_BACK_BUTTON_WIDTH 180

!macro customHeader
  !ifndef BUILD_UNINSTALLER
    !insertmacro PixCodeDefineCleanupSnapshot
    ; Why: the asynchronously generated header may include this file before it registers the UAC plugin directory.
    ; Expand the function in customHeader so the plugin is registered; preInit still calls the same function and the real UAC criterion.
    Function PixCodeInitializeInstallerLog
      Push $R0
      Push $R1
      Push $R2
      StrCpy $PixCodeInstallerLogUnavailable ""
      ${If} ${PIXCODE_INSTALLER_IS_ELEVATED_INNER}
        StrCpy $PixCodeInstallerProcessRole "elevated-inner"
        StrCpy $PixCodeInstallerLogPath "${PIXCODE_INSTALLER_ELEVATED_LOG_PATH}"
      ${Else}
        StrCpy $PixCodeInstallerProcessRole "outer"
        StrCpy $R0 $CMDLINE
        ClearErrors
        ${GetOptions} $R0 "/LOG=" $R1
        IfErrors pixcodeInstallerLogUseDefault
        StrCmp $R1 "" pixcodeInstallerLogUseDefault
        StrCpy $PixCodeInstallerLogPath $R1
        Goto pixcodeInstallerLogPathReady
        pixcodeInstallerLogUseDefault:
          StrCpy $PixCodeInstallerLogPath "${PIXCODE_INSTALLER_DEFAULT_LOG_PATH}"
        pixcodeInstallerLogPathReady:
          ${GetParent} $PixCodeInstallerLogPath $R2
          StrCmp $R2 "" pixcodeInstallerLogInitialized
          CreateDirectory "$R2"
      ${EndIf}
      pixcodeInstallerLogInitialized:
        !insertmacro PixCodeReportInstallerStage "installer-process-started role=$PixCodeInstallerProcessRole"
      Pop $R2
      Pop $R1
      Pop $R0
    FunctionEnd

    ; Why: electron-builder's common.nsh first sets ShowInstDetails nevershow;
    ; with that template combination hide can still leave an empty list with no expand entry, so always show stage details.
    ShowInstDetails show
    !ifdef allowToChangeInstallationDirectory
      ; Why: electron-builder already uses this switch in assistedInstaller.nsh to generate the install-directory page,
      ; but installUtil.nsh then uses it to forbid manual overwrite without --updated, which makes the old uninstaller
      ; call UninstShortcut and unpin the Start-menu entry. Undefine the switch after the page is generated so auto-update and manual overwrite
      ; both keep the same .lnk through KeepShortcuts when overwriting the same install directory.
      !undef allowToChangeInstallationDirectory
    !endif
  !endif
!macroend

!ifndef BUILD_UNINSTALLER
  ; Why: electron-builder compiles the uninstaller first, but the shortcut-target reader is only called during install updates.
  ; Carrying the function into the uninstaller makes NSIS emit warning 6010 and abort Windows CI under /WX.
  Function PixCodeReadShortcutTarget
    Exch $R9
    Push $R1
    Push $R2
    Push $R3

    StrCpy $R2 ""
    System::Call 'Kernel32::SetEnvironmentVariableW(w "PIXCODE_SHORTCUT_PATH", w "$R9") i.R1'
    StrCmp $R1 "0" pixcodeReadShortcutTargetDone 0

    nsExec::ExecToStack /TIMEOUT=15000 `"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -Command "$$shell = New-Object -ComObject WScript.Shell; $$shortcut = $$shell.CreateShortcut([Environment]::GetEnvironmentVariable('PIXCODE_SHORTCUT_PATH')); [Console]::Out.Write($$shortcut.TargetPath)"`
    Pop $R1
    Pop $R2
    StrCmp $R1 "0" pixcodeReadShortcutTargetTrim 0
    StrCpy $R2 ""
    Goto pixcodeReadShortcutTargetDone

    ; Why: captured console output can carry trailing CR/LF or spaces, which would break exact path comparisons.
    pixcodeReadShortcutTargetTrim:
      StrLen $R3 $R2
      IntCmp $R3 0 pixcodeReadShortcutTargetDone 0 0
      IntOp $R3 $R3 - 1
      StrCpy $R1 $R2 1 $R3
      StrCmp $R1 "$\r" pixcodeReadShortcutTargetTrimChar 0
      StrCmp $R1 "$\n" pixcodeReadShortcutTargetTrimChar 0
      StrCmp $R1 " " pixcodeReadShortcutTargetTrimChar 0
      StrCmp $R1 "$\t" pixcodeReadShortcutTargetTrimChar 0
      Goto pixcodeReadShortcutTargetDone
    pixcodeReadShortcutTargetTrimChar:
      StrCpy $R2 $R2 $R3
      Goto pixcodeReadShortcutTargetTrim

    pixcodeReadShortcutTargetDone:
      System::Call 'Kernel32::SetEnvironmentVariableW(w "PIXCODE_SHORTCUT_PATH", p 0) i.R1'
      StrCpy $R9 "$R2"
      Pop $R3
      Pop $R2
      Pop $R1
      Exch $R9
  FunctionEnd
!endif

!macro PixCodeRepairShortcutIfNeeded SHORTCUT_PATH LABEL_PREFIX
  ${if} ${FileExists} "${SHORTCUT_PATH}"
    Push "${SHORTCUT_PATH}"
    Call PixCodeReadShortcutTarget
    Pop $R0
    ; Why: a matching target must never be rewritten, because CreateShortCut would drop the user's arguments.
    StrCmp $R0 "$appExe" ${LABEL_PREFIX}Done 0
    ; Why: WScript may return long paths while $INSTDIR can carry 8.3 short names (RUNNER~1), and Windows paths are
    ; case-insensitive, so compare canonical long forms through lstrcmpiW. System::Call output names must match the
    ; register case: .R2 writes $R2, while .r2 would write $2 and leave the comparison empty.
    StrCpy $R1 "$appExe"
    System::Call 'kernel32::GetLongPathNameW(w "$appExe", w .R2, i ${NSIS_MAX_STRLEN}) i.R3'
    StrCmp $R3 "0" +2 0
      StrCpy $R1 "$R2"
    System::Call 'kernel32::lstrcmpiW(w "$R0", w "$R1") i.R3'
    StrCmp $R3 "0" ${LABEL_PREFIX}Done 0

    ; Why: historical versions may leave a .lnk pointing at a moved exe, but overwriting a correct shortcut unconditionally
    ; makes some Windows 11 systems lose the "All apps" index or user pins, so only repair entries whose target differs.
    ClearErrors
    CreateShortCut "${SHORTCUT_PATH}" "$appExe" "" "$appExe" 0 "" "" "${APP_DESCRIPTION}"
    IfErrors ${LABEL_PREFIX}Failed ${LABEL_PREFIX}Succeeded
    ${LABEL_PREFIX}Failed:
      DetailPrint "Unable to repair shortcut: ${SHORTCUT_PATH}"
      ClearErrors
      Goto ${LABEL_PREFIX}Done
    ${LABEL_PREFIX}Succeeded:
      WinShell::SetLnkAUMI "${SHORTCUT_PATH}" "${APP_ID}"
      ; The repaired .lnk must be announced to the Shell after the last write so the Start menu stops using the old index.
      System::Call 'Shell32::SHChangeNotify(i 0x00002000, i 0x0005, w "${SHORTCUT_PATH}", p 0)'
    ${LABEL_PREFIX}Done:
  ${endIf}
!macroend

!macro customInstall
  !ifndef BUILD_UNINSTALLER
    !insertmacro PixCodeReportInstallerStage "install-finalization-started"
  !endif
  ${if} ${isUpdated}
  ${orIf} $keepShortcuts == "true"
    !ifndef DO_NOT_CREATE_START_MENU_SHORTCUT
      !insertmacro PixCodeRepairShortcutIfNeeded "$newStartMenuLink" pixcodeStartMenuShortcutRepair
    !endif

    !ifndef DO_NOT_CREATE_DESKTOP_SHORTCUT
      !insertmacro PixCodeRepairShortcutIfNeeded "$newDesktopLink" pixcodeDesktopShortcutRepair
    !endif
  ${endIf}

  ; Why: manual overwrite has no --updated, so inheriting an old shortcut still requires a target check; a first install has no old entry
  ; and must not start PowerShell extra times. Shortcuts the user deleted are not recreated either.
  ; The assisted installer's finish page always runs the exe written by this install.
  ; Why: the install-info key's InstallLocation is used to resolve the old uninstaller path; the uninstall registry key writes the same value,
  ; so the entry in Windows Apps is not left empty and later migrations have a deterministic directory.
  WriteRegStr SHELL_CONTEXT "${UNINSTALL_REGISTRY_KEY}" InstallLocation "$INSTDIR"
  !ifdef UNINSTALL_REGISTRY_KEY_2
    WriteRegStr SHELL_CONTEXT "${UNINSTALL_REGISTRY_KEY_2}" InstallLocation "$INSTDIR"
  !endif
  StrCpy $launchLink "$appExe"
  !ifndef BUILD_UNINSTALLER
    !insertmacro PixCodeReportInstallerStage "install-completed"
  !endif
!macroend

!macro customPageAfterChangeDir
  Function PixCodeResizeInstallDirBackButton
    GetDlgItem $1 $HWNDPARENT 3
    StrCmp $1 0 pixcodeResizeInstallDirBackButtonDone 0

    System::Call "*(i 0, i 0, i 0, i 0) p.r2"
    StrCmp $2 0 pixcodeResizeInstallDirBackButtonDone 0
    System::Call "user32::GetWindowRect(p r1, p r2)"
    System::Call "user32::MapWindowPoints(p 0, p $HWNDPARENT, p r2, i 2)"
    System::Call "*$2(i.r3,i.r4,i.r5,i.r6)"
    System::Free $2

    IntOp $7 $5 - $3
    IntOp $8 $6 - $4
    IntCmp $7 ${PIXCODE_INSTALL_DIR_BACK_BUTTON_WIDTH} pixcodeResizeInstallDirBackButtonDone pixcodeResizeInstallDirBackButtonResize pixcodeResizeInstallDirBackButtonDone

    pixcodeResizeInstallDirBackButtonResize:
      ; Why: the block page renames "Back" to a Chinese action label, and the default NSIS button width may clip the text.
      ; Keep the right edge fixed and widen to the left so it does not overlap the "Install/Cancel" buttons.
      IntOp $3 $5 - ${PIXCODE_INSTALL_DIR_BACK_BUTTON_WIDTH}
      System::Call "user32::MoveWindow(p r1, i r3, i r4, i ${PIXCODE_INSTALL_DIR_BACK_BUTTON_WIDTH}, i r8, i 1)"

    pixcodeResizeInstallDirBackButtonDone:
  FunctionEnd

  Function PixCodeFindNestedDataDir
    Exch $R9
    Push $0
    Push $1

    StrCpy $R2 ""

    IfFileExists "$R9\.pixcode\*.*" 0 +2
      StrCpy $R2 "$R9\.pixcode"
    StrCmp $R2 "" 0 pixcodeFindNestedDataDirDone
    IfFileExists "$R9\.pixcode" 0 pixcodeFindNestedDataDirListChildren
      StrCpy $R2 "$R9\.pixcode"
    StrCmp $R2 "" 0 pixcodeFindNestedDataDirDone

    pixcodeFindNestedDataDirListChildren:
      FindFirst $0 $1 "$R9\*"
      IfErrors pixcodeFindNestedDataDirDone

    pixcodeFindNestedDataDirNext:
      StrCmp $1 "" pixcodeFindNestedDataDirClose
      StrCmp $1 "." pixcodeFindNestedDataDirContinue
      StrCmp $1 ".." pixcodeFindNestedDataDirContinue
      IfFileExists "$R9\$1\*.*" 0 pixcodeFindNestedDataDirContinue
        Push "$R9\$1"
        Call PixCodeFindNestedDataDir
        StrCmp $R2 "" pixcodeFindNestedDataDirContinue pixcodeFindNestedDataDirClose

    pixcodeFindNestedDataDirContinue:
      FindNext $0 $1
      IfErrors pixcodeFindNestedDataDirClose
      Goto pixcodeFindNestedDataDirNext

    pixcodeFindNestedDataDirClose:
      FindClose $0

    pixcodeFindNestedDataDirDone:
      Pop $1
      Pop $0
      Pop $R9
  FunctionEnd

  Function PixCodeBlockInstallDirContainsData
    Call PixCodeDetectPreviousUninstallerCapabilities
    StrCmp $PixCodePreviousUninstallerSupportsManifest "1" pixcodeInstallDirDataBlockSkip

    ; Bugfix: the user may store app data inside the install directory, and a Windows update overwrites it and wipes .pixcode.
    ; The assisted installer appends the app name to a selected directory without one, so compute the final install directory the same way.
    ${StrContains} $R1 "${APP_FILENAME}" "$INSTDIR"
    StrCmp $R1 "" 0 pixcodeInstallDirDataBlockUseSelectedDir
    StrCpy $R0 "$INSTDIR\${APP_FILENAME}"
    Goto pixcodeInstallDirDataBlockCheckDir

    pixcodeInstallDirDataBlockUseSelectedDir:
      StrCpy $R0 "$INSTDIR"

    pixcodeInstallDirDataBlockCheckDir:
      ; Why: the old block only checked .pixcode directly under the final install directory, missing data\.pixcode and other nested data.
      ; Overwrite installs manage the whole install directory tree, so a recursive hit on any .pixcode must block.
      Push "$R0"
      Call PixCodeFindNestedDataDir
      StrCmp $R2 "" pixcodeInstallDirDataBlockSkip pixcodeInstallDirDataBlockFound

    pixcodeInstallDirDataBlockFound:
      IfSilent pixcodeInstallDirDataBlockSilent

      !insertmacro MUI_HEADER_TEXT "Change the install directory" "The current install directory or a subdirectory contains PixCode data"
      nsDialogs::Create 1018
      Pop $0
      StrCmp $0 error pixcodeInstallDirDataBlockDialogFailed 0

      ${NSD_CreateLabel} 0u 0u 300u 44u "A .pixcode data directory was found in this install directory or a subdirectory:$\r$\n$R2"
      Pop $1
      ${NSD_CreateLabel} 0u 54u 300u 70u "To keep the installer from clearing previous sessions and settings, go back and choose another install directory.$\r$\n$\r$\nInstallation cannot continue in the current directory."
      Pop $1

      GetDlgItem $1 $HWNDPARENT 1
      EnableWindow $1 0
      GetDlgItem $1 $HWNDPARENT 3
      EnableWindow $1 1
      SendMessage $1 ${WM_SETTEXT} 0 "STR:Choose another directory"
      Call PixCodeResizeInstallDirBackButton

      nsDialogs::Show
      Return

    pixcodeInstallDirDataBlockDialogFailed:
      MessageBox MB_OK|MB_ICONSTOP "A .pixcode data directory was found in the install directory or a subdirectory, so setup has stopped. Run the installer again and choose another install directory."
      SetErrorLevel 1
      Quit

    pixcodeInstallDirDataBlockSilent:
      SetErrorLevel 1
      Quit

    pixcodeInstallDirDataBlockSkip:
      Abort
  FunctionEnd

  Function PixCodeBlockInstallDirContainsDataLeave
    ; Why: the block page disables Next, but automation or system shortcuts may still advance the page.
    ; The leave callback only handles moving forward; force staying on this page so the user can only go back and change the directory.
    Abort
  FunctionEnd

  Page custom PixCodeBlockInstallDirContainsData PixCodeBlockInstallDirContainsDataLeave
!macroend
