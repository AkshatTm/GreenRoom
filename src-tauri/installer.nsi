Unicode true
!include "MUI2.nsh"
!include "nsDialogs.nsh"
!include "LogicLib.nsh"

Name "Green Room"
OutFile "${OUT_FILE}"
InstallDir "$LOCALAPPDATA\GreenRoom"
RequestExecutionLevel user
SetCompressor /SOLID lzma

!define MUI_ICON "icons\icon.ico"
!define MUI_UNICON "icons\icon.ico"
!define MUI_ABORTWARNING
!define MUI_UNCONFIRMPAGE_TEXT_TOP "This will uninstall Green Room from your computer. Your sessions, recordings, and settings in %APPDATA%\com.akshattomar.greenroom are kept."

Var OldUninstallStr
Var OldInstallDir
Var RemoveOldDialog
Var RemoveOldCheckbox
Var ShouldRemoveOld

Function .onInit
  StrCpy $ShouldRemoveOld "0"
  ReadRegStr $OldUninstallStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\SpeakMirror" "UninstallString"
  ${If} $OldUninstallStr != ""
    StrCpy $ShouldRemoveOld "1"
  ${EndIf}
FunctionEnd

Function OldAppPageCreate
  ${If} $OldUninstallStr == ""
    Abort
  ${EndIf}
  !insertmacro MUI_HEADER_TEXT "Previous installation found" "SpeakMirror is installed on this computer."
  nsDialogs::Create 1018
  Pop $RemoveOldDialog
  ${If} $RemoveOldDialog == error
    Abort
  ${EndIf}
  ${NSD_CreateLabel} 0 0 100% 24u "Green Room replaces SpeakMirror. Your existing sessions will be copied into Green Room on first launch and are never deleted by uninstalling SpeakMirror."
  Pop $0
  ${NSD_CreateCheckbox} 0 36u 100% 14u "Remove the old SpeakMirror app (your sessions are kept)"
  Pop $RemoveOldCheckbox
  ${If} $ShouldRemoveOld == "1"
    ${NSD_Check} $RemoveOldCheckbox
  ${EndIf}
  nsDialogs::Show
FunctionEnd

Function OldAppPageLeave
  ${NSD_GetState} $RemoveOldCheckbox $0
  ${If} $0 == ${BST_CHECKED}
    StrCpy $ShouldRemoveOld "1"
  ${Else}
    StrCpy $ShouldRemoveOld "0"
  ${EndIf}
FunctionEnd

!insertmacro MUI_PAGE_WELCOME
Page custom OldAppPageCreate OldAppPageLeave
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_RUN "$INSTDIR\GreenRoom.exe"
!insertmacro MUI_PAGE_FINISH

!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES

!insertmacro MUI_LANGUAGE "English"

Section "Green Room" SecMain
  ${If} $ShouldRemoveOld == "1"
  ${AndIf} $OldUninstallStr != ""
    StrCpy $R1 $OldUninstallStr
    StrCpy $0 $R1 1
    ${If} $0 == '"'
      StrCpy $R1 $R1 "" 1
      StrCpy $R1 $R1 -1
    ${EndIf}
    Push $R1
    Call GetParentDir
    Pop $OldInstallDir
    ExecWait '"$R1" /S _?=$OldInstallDir'
    Delete "$R1"
    RMDir "$OldInstallDir"
  ${EndIf}

  SetOutPath "$INSTDIR"
  File "/oname=GreenRoom.exe" "target\release\greenroom.exe"
  File "/oname=ffmpeg.exe" "binaries\ffmpeg-x86_64-pc-windows-msvc.exe"
  File "/oname=uv.exe" "binaries\uv-x86_64-pc-windows-msvc.exe"

  SetOutPath "$INSTDIR\config"
  File "..\config\thresholds.json"
  File "..\config\topics.json"
  File "..\config\checklists.json"
  File "..\config\techniques.json"
  File "..\config\scoring.json"
  File "..\config\fillers_sound.json"
  File "..\config\fillers_candidate.json"

  SetOutPath "$INSTDIR\resources"
  File "resources\selftest.wav"
  File "..\docs\MARKING_SCHEME.md"

  SetOutPath "$INSTDIR"
  CreateDirectory "$SMPROGRAMS\Green Room"
  CreateShortcut "$SMPROGRAMS\Green Room\Green Room.lnk" "$INSTDIR\GreenRoom.exe" "" "$INSTDIR\GreenRoom.exe" 0
  CreateShortcut "$SMPROGRAMS\Green Room\Uninstall Green Room.lnk" "$INSTDIR\Uninstall.exe" "" "$INSTDIR\Uninstall.exe" 0
  CreateShortcut "$DESKTOP\Green Room.lnk" "$INSTDIR\GreenRoom.exe" "" "$INSTDIR\GreenRoom.exe" 0

  WriteUninstaller "$INSTDIR\Uninstall.exe"

  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\GreenRoom" "DisplayName" "Green Room"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\GreenRoom" "DisplayVersion" "3.0.0"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\GreenRoom" "Publisher" "Akshat Tomar"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\GreenRoom" "DisplayIcon" "$INSTDIR\GreenRoom.exe"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\GreenRoom" "UninstallString" "$\"$INSTDIR\Uninstall.exe$\""
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\GreenRoom" "NoModify" 1
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\GreenRoom" "NoRepair" 1
SectionEnd

Function GetParentDir
  Exch $R0
  Push $R1
  Push $R2
  Push $R3
  StrCpy $R1 0
  StrLen $R2 $R0
  loop:
    IntOp $R1 $R1 + 1
    IntCmp $R1 $R2 get 0 get
    StrCpy $R3 $R0 1 -$R1
    StrCmp $R3 "\" get
    Goto loop
  get:
    IntOp $R2 $R2 - $R1
    StrCpy $R0 $R0 $R2
  Pop $R3
  Pop $R2
  Pop $R1
  Exch $R0
FunctionEnd

Section "Uninstall"
  Delete "$SMPROGRAMS\Green Room\Green Room.lnk"
  Delete "$SMPROGRAMS\Green Room\Uninstall Green Room.lnk"
  RMDir "$SMPROGRAMS\Green Room"
  Delete "$DESKTOP\Green Room.lnk"

  Delete "$INSTDIR\GreenRoom.exe"
  Delete "$INSTDIR\ffmpeg.exe"
  Delete "$INSTDIR\uv.exe"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir /r "$INSTDIR\config"
  RMDir /r "$INSTDIR\resources"
  RMDir "$INSTDIR"

  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\GreenRoom"
SectionEnd
