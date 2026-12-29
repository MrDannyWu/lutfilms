; ============================================================================
; LUTFILMS · 潜影台 — Inno Setup 6 Windows x64 Single-File Installer Script
; Compile with:
;   "C:\Program Files (x86)\Inno Setup 6\ISCC.exe" packaging\LUTFILMS_Setup.iss
; ============================================================================

#ifndef MyAppVersion
  #define MyAppVersion Trim(FileRead(FileOpen(SourcePath + "\..\VERSION")))
#endif

#define MyAppName "LUTFILMS"
#define MyAppDisplayName "LUTFILMS · 潜影台"
#define MyAppPublisher "DannyWu (LutFilms Optical Lab)"
#define MyAppURL "https://www.lutfilms.com"
#define MyAppExeName "LUTFILMS.exe"

[Setup]
AppId={{8D4F61C2-58B3-4F92-9A6E-2E7B1024C8F1}
AppName={#MyAppDisplayName}
AppVersion={#MyAppVersion}
AppVerName={#MyAppDisplayName} v{#MyAppVersion}
AppPublisher={#MyAppPublisher}
AppPublisherURL={#MyAppURL}
AppSupportURL=https://github.com/MrDannyWu/lutfilms
AppUpdatesURL={#MyAppURL}
DefaultDirName={autopf}\{#MyAppName}
DefaultGroupName={#MyAppDisplayName}
AllowNoIcons=yes
PrivilegesRequired=lowest
PrivilegesRequiredOverridesAllowed=dialog
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
ChangesAssociations=yes
CloseApplications=yes
OutputDir=..\dist
OutputBaseFilename=LUTFILMS_Setup_v{#MyAppVersion}_x64
SetupIconFile=..\desktop\icons\lutfilms.ico
UninstallDisplayIcon={app}\{#MyAppExeName}
Compression=lzma2/fast
SolidCompression=yes
WizardStyle=modern

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "创建桌面快捷方式 (Create a &desktop shortcut)"; GroupDescription: "附加选项:"
Name: "fileassoc"; Description: "关联 .lutfilmsproj 潜影工程文件双击打开 (Associate .lutfilmsproj files)"; GroupDescription: "文件关联:"

[Files]
Source: "..\dist\LUTFILMS\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{group}\{#MyAppDisplayName}"; Filename: "{app}\{#MyAppExeName}"; IconFilename: "{app}\icons\lutfilms.ico"
Name: "{autodesktop}\{#MyAppDisplayName}"; Filename: "{app}\{#MyAppExeName}"; IconFilename: "{app}\icons\lutfilms.ico"; Tasks: desktopicon

[Registry]
Root: HKA; Subkey: "Software\Classes\.lutfilmsproj"; ValueType: string; ValueName: ""; ValueData: "LutFilms.Project"; Flags: uninsdeletevalue; Tasks: fileassoc
Root: HKA; Subkey: "Software\Classes\.actinorproj"; ValueType: string; ValueName: ""; ValueData: "LutFilms.Project"; Flags: uninsdeletevalue; Tasks: fileassoc
Root: HKA; Subkey: "Software\Classes\LutFilms.Project"; ValueType: string; ValueName: ""; ValueData: "LUTFILMS Optical Project"; Flags: uninsdeletekey; Tasks: fileassoc
Root: HKA; Subkey: "Software\Classes\LutFilms.Project\DefaultIcon"; ValueType: string; ValueName: ""; ValueData: "{app}\icons\lutfilms.ico"; Tasks: fileassoc
Root: HKA; Subkey: "Software\Classes\LutFilms.Project\shell\open\command"; ValueType: string; ValueName: ""; ValueData: """{app}\{#MyAppExeName}"" ""%1"""; Tasks: fileassoc

[Run]
Filename: "{app}\{#MyAppExeName}"; Description: "立即启动 {#MyAppDisplayName} (Launch LUTFILMS)"; Flags: nowait postinstall skipifsilent

