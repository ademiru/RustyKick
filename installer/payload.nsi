Unicode true
Name "RustyKick"
OutFile "payload.exe"
Icon "${ICON}"
UninstallIcon "${ICON}"
RequestExecutionLevel user
SilentInstall silent
AutoCloseWindow true
SetCompressor /SOLID lzma
VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "RustyKick"
VIAddVersionKey "FileDescription" "RustyKick Setup"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "LegalCopyright" "RustyKick"

; The test binary has no paths to the user's programs, shortcuts or uninstall key.
!ifdef SANDBOX
  !define ROOT "${SANDBOX}\Programs\RustyKick"
  !define START "${SANDBOX}\Start"
  !define DESK "${SANDBOX}\Desktop"
  !define KEY "Software\RustyKick-Setup-Test-${TEST_ID}"
  !define MUTEX "Local\RustyKick-Setup-${TEST_ID}"
!else
  !define ROOT "$LOCALAPPDATA\Programs\RustyKick"
  !define START "$SMPROGRAMS"
  !define DESK "$DESKTOP"
  !define KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\RustyKick"
  !define MUTEX "Local\RustyKick-Setup"
!endif
!define APP "$INSTDIR\RustyKick.exe"
!define REMOVE "$INSTDIR\Uninstall.exe"
Var staged
Var remover
Var quiet

!macro Begin
  SetRegView 64
  SetShellVarContext current
  StrCpy $INSTDIR "${ROOT}"
  System::Call 'kernel32::CreateMutexW(p 0, i 0, w "${MUTEX}") p.r0 ?e'
  Pop $1
  StrCmp $0 0 busy
  StrCmp $1 183 busy ready
  busy:
    SetErrorLevel 10
    Quit
  ready:
!macroend

Section
  !insertmacro Begin
  SetErrorLevel 12
  ClearErrors
  SetOutPath "$INSTDIR"
  IfErrors fail
  IfFileExists "${APP}" 0 stage
  ; Opening for write also detects a running image before changing any shortcuts.
  System::Call 'kernel32::CreateFileW(w "${APP}", i 0x40000000, i 0, p 0, i 3, i 0, p 0) p.r0'
  StrCmp $0 -1 locked
  System::Call 'kernel32::CloseHandle(p r0)'
  stage:
    ; Same volume, private names. Never extract over a working executable.
    GetTempFileName $staged "$INSTDIR"
    IfErrors fail
    SetOverwrite try
    File "/oname=$staged" "${SOURCE}"
    IfErrors fail
    GetTempFileName $remover "$INSTDIR"
    IfErrors fail
    WriteUninstaller "$remover"
    IfErrors fail
    System::Call 'kernel32::MoveFileExW(w "$remover", w "${REMOVE}", i 9) i.r0'
    StrCmp $0 0 fail
    System::Call 'kernel32::MoveFileExW(w "$staged", w "${APP}", i 9) i.r0'
    StrCmp $0 0 locked

    SetErrorLevel 13
    ClearErrors
    WriteRegStr HKCU "${KEY}" "DisplayName" "RustyKick"
    WriteRegStr HKCU "${KEY}" "DisplayVersion" "${VERSION}"
    WriteRegStr HKCU "${KEY}" "Publisher" "RustyKick"
    WriteRegStr HKCU "${KEY}" "InstallLocation" "$INSTDIR"
    WriteRegStr HKCU "${KEY}" "DisplayIcon" '"${APP}",0'
    WriteRegStr HKCU "${KEY}" "UninstallString" '"${REMOVE}"'
    WriteRegStr HKCU "${KEY}" "QuietUninstallString" '"${REMOVE}" /S'
    WriteRegDWORD HKCU "${KEY}" "NoModify" 1
    WriteRegDWORD HKCU "${KEY}" "NoRepair" 1
    CreateShortcut "${START}\RustyKick.lnk" "${APP}"
    CreateShortcut "${DESK}\RustyKick.lnk" "${APP}"
    IfErrors fail
    SetErrorLevel 0
    Quit
  locked:
    SetErrorLevel 11
  fail:
    StrCmp $staged "" +2
    Delete "$staged"
    StrCmp $remover "" +2
    Delete "$remover"
    Quit
SectionEnd

Function un.onInit
  IfSilent 0 +2
  StrCpy $quiet 1
  SetSilent silent
  System::Call 'kernel32::GetUserDefaultUILanguage() i.r2'
  IntOp $2 $2 & 0x3FF
FunctionEnd

Section "Uninstall"
  !insertmacro Begin
  ClearErrors
  Delete "${APP}"
  IfErrors locked
  Delete "${START}\RustyKick.lnk"
  Delete "${DESK}\RustyKick.lnk"
  IfErrors failed
  DeleteRegKey HKCU "${KEY}"
  IfErrors failed
  Delete "${REMOVE}"
  ; Never delete profile data or other files a user put here.
  RMDir "$INSTDIR"
  SetErrorLevel 0
  Quit
  locked:
    SetErrorLevel 11
    StrCmp $quiet 1 done
    StrCmp $2 31 +3
    MessageBox MB_ICONSTOP|MB_OK "Close RustyKick before trying to uninstall it again."
    Quit
    MessageBox MB_ICONSTOP|MB_OK "Önce RustyKick’i kapatın ve kaldırmayı yeniden deneyin."
    Quit
  failed:
    SetErrorLevel 13
    StrCmp $quiet 1 done
    StrCmp $2 31 +3
    MessageBox MB_ICONSTOP|MB_OK "Could not uninstall RustyKick. Check folder permissions and try again."
    Quit
    MessageBox MB_ICONSTOP|MB_OK "RustyKick kaldırılamadı. Klasör izinlerini kontrol edip yeniden deneyin."
  done:
    Quit
SectionEnd
