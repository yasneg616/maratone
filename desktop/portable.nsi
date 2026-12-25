; MARATONE.exe as somebody double-clicks it. The packager's own script unpacks the
; whole program at every start and throws it away at the end, which takes longer than
; everything else about a start. This one unpacks a version once, into
; %LOCALAPPDATA%\MARATONE\<version>-<build>, and from then on only looks whether it is
; still whole. What earlier versions left is taken away by the player (update.cjs).
;
; desktop/portable.cjs puts this in the place of the packager's and defines FILES, a
; list of every file with its size, and BUILD.
!include "common.nsh"
!ifndef APP_64
  !error "Only made for x64"
!endif

CRCCheck off
WindowIcon Off
AutoCloseWindow True
RequestExecutionLevel ${REQUEST_EXECUTION_LEVEL}

Var fresh
Var brief ; not empty: this folder is only for this start

Function .onInit
  SetSilent silent
  !insertmacro check64BitAndSetRegView
FunctionEnd

; In: a folder. Out: 1 if every file is there in its full size, or 0. Files are not
; opened for it: the program may be running from them.
Function Whole
  Exch $R0
  Push $R1
  Push $R2
  Push $R3
  Push $R4
  Push $R5
  Push $R6
  StrCpy $R6 0
  System::Alloc 36 ; WIN32_FILE_ATTRIBUTE_DATA
  Pop $R5
  FileOpen $R1 "$PLUGINSDIR\files.txt" r
  next:
    ClearErrors
    FileRead $R1 $R2 ; a line with the size
    FileRead $R1 $R3 ; and one with the name
    IfErrors all
    StrCpy $R3 $R3 -1
    System::Call 'kernel32::GetFileAttributesExW(w "$R0\$R3", i 0, p R5) i .R4'
    StrCmp $R4 0 done
    System::Call '*$R5(i, i, i, i, i, i, i, i, i .R4)'
    StrCmp "$R4$\n" $R2 next done
  all:
    StrCpy $R6 1
  done:
  FileClose $R1
  System::Free $R5
  StrCpy $R0 $R6
  Pop $R6
  Pop $R5
  Pop $R4
  Pop $R3
  Pop $R2
  Pop $R1
  Exch $R0
FunctionEnd

!macro whole FOLDER RESULT
  Push "${FOLDER}"
  Call Whole
  Pop ${RESULT}
!macroend

Function Unpack
  ; under a name of its own until it is whole: another start may be doing the same, and
  ; this one may be cut off in the middle
  System::Call 'kernel32::GetCurrentProcessId() i .r1'
  StrCpy $fresh "$INSTDIR.$1"
  !ifdef COMPRESS
    SetCompress off
  !endif
  File "/oname=$PLUGINSDIR\app.7z" "${APP_64}"
  !ifdef COMPRESS
    SetCompress "${COMPRESS}"
  !endif
  SetOutPath $fresh
  Nsis7z::Extract "$PLUGINSDIR\app.7z"
  ; a folder that somebody stands in cannot be given another name
  SetOutPath $PLUGINSDIR
  !insertmacro whole "$fresh" $0
  ${if} $0 == 0
    ; no room there, or no right to write: as it was before, for this start only
    RMDir /r $fresh
    StrCpy $fresh "$PLUGINSDIR\app"
    StrCpy $brief $fresh
    SetOutPath $fresh
    Nsis7z::Extract "$PLUGINSDIR\app.7z"
    SetOutPath $PLUGINSDIR
    Delete "$PLUGINSDIR\app.7z"
    !insertmacro whole "$fresh" $0
    ${if} $0 == 0
      RMDir /r $fresh
      ; without /SD it is shown although everything else here is silent
      MessageBox MB_OK|MB_ICONEXCLAMATION "无法解压 MARATONE。请确认系统盘有 1 GB 以上的可用空间；如果空间足够，请重新下载。$\n$\nMARATONE could not be unpacked. Please make sure that 1 GB is free on the system drive, or download it again."
      SetErrorLevel 1
      Quit
    ${endif}
    StrCpy $INSTDIR $fresh
    Return
  ${endif}
  Delete "$PLUGINSDIR\app.7z"
  ; what is broken goes out of the way
  ${if} ${FileExists} "$INSTDIR\*.*"
    !insertmacro whole "$INSTDIR" $0
    ${if} $0 == 0
      Rename $INSTDIR "$fresh.old"
      RMDir /r "$fresh.old"
    ${endif}
  ${endif}
  ; a virus scanner may still be looking at the new files
  StrCpy $2 0
  ${do}
    ClearErrors
    Rename $fresh $INSTDIR
    ${ifnot} ${errors}
      Return
    ${endif}
    !insertmacro whole "$INSTDIR" $0
    ${if} $0 == 1
      ; another start was faster
      RMDir /r $fresh
      Return
    ${endif}
    Sleep 200
    IntOp $2 $2 + 1
  ${loopuntil} $2 > 15
  StrCpy $INSTDIR $fresh
  StrCpy $brief $fresh
FunctionEnd

Section
  InitPluginsDir
  SetOutPath $PLUGINSDIR
  File "/oname=$PLUGINSDIR\files.txt" "${FILES}"
  ; another place can be named, for a small first drive and for the tests
  ReadEnvStr $0 MARATONE_UNPACK
  ${if} $0 == ""
    StrCpy $0 "$LOCALAPPDATA\MARATONE"
  ${endif}
  StrCpy $INSTDIR "$0\${VERSION}-${BUILD}"
  !insertmacro whole "$INSTDIR" $0
  ${if} $0 == 0
    Call Unpack
  ${endif}

  System::Call 'kernel32::SetEnvironmentVariable(t, t)i ("PORTABLE_EXECUTABLE_DIR", "$EXEDIR").r0'
  System::Call 'kernel32::SetEnvironmentVariable(t, t)i ("PORTABLE_EXECUTABLE_FILE", "$EXEPATH").r0'
  System::Call 'kernel32::SetEnvironmentVariable(t, t)i ("PORTABLE_EXECUTABLE_APP_FILENAME", "${APP_FILENAME}").r0'
  ${StdUtils.GetAllParameters} $R0 0
  SetOutPath $INSTDIR
  ; as long as this waits, its file is locked: Swap.cs takes that for a sign that the
  ; player has not ended yet
  ExecWait '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" $R0' $0
  SetErrorLevel $0
  SetOutPath $EXEDIR
  ${if} $brief != ""
    RMDir /r $brief
  ${endif}
SectionEnd
