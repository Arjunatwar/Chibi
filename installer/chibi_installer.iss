; Chibi Desktop Companion - Production Installer Script (Inno Setup 6)
#define MyAppName "Chibi"
#define MyAppVersion "1.3.0"
#define MyAppPublisher "Chibi Desktop Companion"
#define MyAppExeName "Chibi.exe"
#ifndef StageDir
  #define StageDir SourcePath + "stage"
#endif
#define IconPath SourcePath + "..\build\icon.ico"

[Setup]
AppId={{8F54A3E9-4A72-41C6-B8C2-92A76D0F4E21}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppPublisher={#MyAppPublisher}
DefaultDirName={localappdata}\Programs\{#MyAppName}
DefaultGroupName={#MyAppName}
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
OutputDir=output
OutputBaseFilename=Chibi_Setup
SetupIconFile={#IconPath}
UninstallDisplayIcon={app}\{#MyAppExeName}
UninstallDisplayName={#MyAppName}
Compression=lzma2/normal
SolidCompression=yes
DiskSpanning=yes
DiskSliceSize=45000000
WizardStyle=modern
CloseApplications=yes
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"

[Files]
Source: "{#StageDir}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{group}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; IconFilename: "{app}\resources\app\build\icon.ico"
Name: "{group}\Uninstall {#MyAppName}"; Filename: "{uninstallexe}"
Name: "{autodesktop}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; IconFilename: "{app}\resources\app\build\icon.ico"; Tasks: desktopicon

[Registry]
; Clean up optional auto-start entry on uninstall without forcing it on install (user chooses in Setup!)
Root: HKCU; Subkey: "Software\Microsoft\Windows\CurrentVersion\Run"; ValueName: "Chibi"; Flags: uninsdeletevalue dontcreatekey

[Run]
Filename: "{app}\{#MyAppExeName}"; Description: "{cm:LaunchProgram,{#StringChange(MyAppName, '&', '&&')}}"; Flags: nowait postinstall skipifsilent
