Unicode true
Name "Legacy manifest reader"
OutFile "${OUTPUT_FILE}"
InstallDir "$TEMP\legacy-manifest-reader"
RequestExecutionLevel user
SilentInstall silent
!include "LogicLib.nsh"
; Preserve the legacy package behavior: deleting the manifest itself fails while the file is open, used to verify compatibility of the new outer installer.
Section
  FileOpen $0 "$INSTDIR\.pixcode-install-manifest" r
  loop:
    ClearErrors
    FileRead $0 $1
    IfErrors done
    StrCpy $1 $1 -2
    StrCmp $1 "" loop
    StrCpy $2 $1 2
    StrCmp $2 ".." loop
    ClearErrors
    Delete "$INSTDIR\$1"
    IfErrors failed
    Goto loop
  failed:
    FileClose $0
    SetErrorLevel 2
    Quit
  done:
    FileClose $0
SectionEnd
