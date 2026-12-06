Unicode true
!include "MUI2.nsh"

Name "SpeakMirror"
OutFile "${OUT_FILE}"
InstallDir "$LOCALAPPDATA\SpeakMirror"
RequestExecutionLevel user
SetCompressor /SOLID lzma

!define MUI_ICON "icons\icon.ico"
!define MUI_UNICON "icons\icon.ico"
!define MUI_ABORTWARNING

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_RUN "$INSTDIR\SpeakMirror.exe"
!insertmacro MUI_PAGE_FINISH

!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES

!insertmacro MUI_LANGUAGE "English"

Section "SpeakMirror" SecMain
  SetOutPath "$INSTDIR"
  File "/oname=SpeakMirror.exe" "target\release\speakmirror.exe"
  File "/oname=ffmpeg.exe" "binaries\ffmpeg-x86_64-pc-windows-msvc.exe"
  File "/oname=uv.exe" "binaries\uv-x86_64-pc-windows-msvc.exe"

  SetOutPath "$INSTDIR\config"
  File "..\config\thresholds.json"
  File "..\config\topics.json"
  File "..\config\checklists.json"
  File "..\config\fillers_sound.json"
  File "..\config\fillers_candidate.json"

  SetOutPath "$INSTDIR\resources"
  File "resources\selftest.wav"

  SetOutPath "$INSTDIR"
  CreateDirectory "$SMPROGRAMS\SpeakMirror"
  CreateShortcut "$SMPROGRAMS\SpeakMirror\SpeakMirror.lnk" "$INSTDIR\SpeakMirror.exe"
  CreateShortcut "$SMPROGRAMS\SpeakMirror\Uninstall SpeakMirror.lnk" "$INSTDIR\Uninstall.exe"
  CreateShortcut "$DESKTOP\SpeakMirror.lnk" "$INSTDIR\SpeakMirror.exe"

  WriteUninstaller "$INSTDIR\Uninstall.exe"

  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\SpeakMirror" "DisplayName" "SpeakMirror"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\SpeakMirror" "DisplayVersion" "2.0.0"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\SpeakMirror" "Publisher" "Akshat Tomar"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\SpeakMirror" "DisplayIcon" "$INSTDIR\SpeakMirror.exe"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\SpeakMirror" "UninstallString" "$\"$INSTDIR\Uninstall.exe$\""
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\SpeakMirror" "NoModify" 1
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\SpeakMirror" "NoRepair" 1
SectionEnd

Section "Uninstall"
  Delete "$SMPROGRAMS\SpeakMirror\SpeakMirror.lnk"
  Delete "$SMPROGRAMS\SpeakMirror\Uninstall SpeakMirror.lnk"
  RMDir "$SMPROGRAMS\SpeakMirror"
  Delete "$DESKTOP\SpeakMirror.lnk"

  Delete "$INSTDIR\SpeakMirror.exe"
  Delete "$INSTDIR\ffmpeg.exe"
  Delete "$INSTDIR\uv.exe"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir /r "$INSTDIR\config"
  RMDir /r "$INSTDIR\resources"
  RMDir "$INSTDIR"

  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\SpeakMirror"
SectionEnd
