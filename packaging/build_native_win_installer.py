"""Zero-dependency native Windows single-file Setup Installer builder for LUTFILMS · 潜影台.

Compiles a dark-themed optical WinForms Setup Wizard `.exe` using Windows' built-in .NET C# compiler
(`C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe`) and appends the compressed `dist/LUTFILMS`
ZIP payload + 16-byte offset trailer (`[int64 zip_offset][8-byte magic 'LTFSETUP']`).

Features of the generated `LUTFILMS_Setup_vX.Y.Z_x64.exe`:
  - Custom `lutfilms.ico` executable icon & Per-Monitor HiDPI dark titanium optical UI
  - User-selectable install path (defaults to `%LOCALAPPDATA%\\Programs\\LUTFILMS` — no UAC prompt needed)
  - Optional Desktop shortcut, Start Menu shortcut, and `.lutfilmsproj` / `.actinorproj` file association
  - Built-in `Uninstall_LUTFILMS.exe` generation & Windows Installed Apps registry integration
  - `--self-verify` flag for automated CI/packaging integrity verification
  - `--silent` flag for unattended installation
"""

from __future__ import annotations

import argparse
import os
import shutil
import struct
import subprocess
import tempfile
import zipfile
from pathlib import Path

MAGIC_FOOTER = b"LTFSETUP"

CSHARP_INSTALLER_TEMPLATE = r'''
using System;
using System.ComponentModel;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

[assembly: AssemblyTitle("LUTFILMS Setup")]
[assembly: AssemblyProduct("LUTFILMS · 潜影台")]
[assembly: AssemblyCompany("DannyWu (www.lutfilms.com)")]
[assembly: AssemblyVersion("__ASM_VER__")]
[assembly: AssemblyFileVersion("__ASM_VER__")]

namespace LutFilmsInstaller
{
    public class SubStream : Stream
    {
        private readonly Stream _base;
        private readonly long _start;
        private readonly long _len;
        private long _pos;

        public SubStream(Stream baseStream, long start, long length)
        {
            _base = baseStream;
            _start = start;
            _len = length;
            _pos = 0;
            _base.Seek(_start, SeekOrigin.Begin);
        }

        public override bool CanRead { get { return true; } }
        public override bool CanSeek { get { return true; } }
        public override bool CanWrite { get { return false; } }
        public override long Length { get { return _len; } }
        public override long Position
        {
            get { return _pos; }
            set { Seek(value, SeekOrigin.Begin); }
        }

        public override int Read(byte[] buffer, int offset, int count)
        {
            long rem = _len - _pos;
            if (rem <= 0) return 0;
            if (count > rem) count = (int)rem;
            _base.Seek(_start + _pos, SeekOrigin.Begin);
            int read = _base.Read(buffer, offset, count);
            _pos += read;
            return read;
        }

        public override long Seek(long offset, SeekOrigin origin)
        {
            long target = _pos;
            if (origin == SeekOrigin.Begin) target = offset;
            else if (origin == SeekOrigin.Current) target = _pos + offset;
            else if (origin == SeekOrigin.End) target = _len + offset;
            if (target < 0) target = 0;
            if (target > _len) target = _len;
            _pos = target;
            _base.Seek(_start + _pos, SeekOrigin.Begin);
            return _pos;
        }

        public override void Flush() { }
        public override void SetLength(long value) { throw new NotSupportedException(); }
        public override void Write(byte[] buffer, int offset, int count) { throw new NotSupportedException(); }
    }

    static class NativeShell
    {
        [DllImport("user32.dll")]
        public static extern bool SetProcessDPIAware();

        [DllImport("dwmapi.dll")]
        public static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int attrValue, int attrSize);

        [DllImport("shell32.dll")]
        public static extern void SHChangeNotify(int wEventId, int uFlags, IntPtr dwItem1, IntPtr dwItem2);
    }

    static class PayloadReader
    {
        public static readonly byte[] Magic = Encoding.ASCII.GetBytes("LTFSETUP");

        public static SubStream OpenEmbeddedZip(string exePath, out FileStream rawStream)
        {
            rawStream = new FileStream(exePath, FileMode.Open, FileAccess.Read, FileShare.Read);
            if (rawStream.Length < 32)
                throw new InvalidDataException("Installer binary too small.");

            rawStream.Seek(rawStream.Length - 16, SeekOrigin.Begin);
            byte[] trailer = new byte[16];
            int r = rawStream.Read(trailer, 0, 16);
            if (r != 16) throw new InvalidDataException("Cannot read trailer.");

            for (int i = 0; i < 8; i++)
            {
                if (trailer[8 + i] != Magic[i])
                    throw new InvalidDataException("Missing LTFSETUP payload signature.");
            }

            long zipOffset = BitConverter.ToInt64(trailer, 0);
            long zipLength = (rawStream.Length - 16) - zipOffset;
            if (zipOffset <= 0 || zipLength <= 64)
                throw new InvalidDataException("Invalid embedded payload range.");

            return new SubStream(rawStream, zipOffset, zipLength);
        }
    }

    static class SystemIntegrator
    {
        public const string AppVersion = "__APP_VER__";
        public const string UninstallRegKey = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\LUTFILMS";

        public static void CreateShortcut(string lnkPath, string targetExe, string workDir, string iconPath, string desc)
        {
            Type t = Type.GetTypeFromProgID("WScript.Shell");
            if (t == null) return;
            object shell = Activator.CreateInstance(t);
            object sc = t.InvokeMember("CreateShortcut", BindingFlags.InvokeMethod, null, shell, new object[] { lnkPath });
            if (sc == null) return;
            Type st = sc.GetType();
            st.InvokeMember("TargetPath", BindingFlags.SetProperty, null, sc, new object[] { targetExe });
            st.InvokeMember("WorkingDirectory", BindingFlags.SetProperty, null, sc, new object[] { workDir });
            if (!string.IsNullOrEmpty(iconPath) && File.Exists(iconPath))
                st.InvokeMember("IconLocation", BindingFlags.SetProperty, null, sc, new object[] { iconPath });
            st.InvokeMember("Description", BindingFlags.SetProperty, null, sc, new object[] { desc });
            st.InvokeMember("Save", BindingFlags.InvokeMethod, null, sc, null);
        }

        public static void RegisterFileAssociation(string targetExe, string iconPath)
        {
            string progId = "LutFilms.Project";
            foreach (string ext in new string[] { ".lutfilmsproj", ".actinorproj" })
            {
                using (RegistryKey k = Registry.CurrentUser.CreateSubKey(@"Software\Classes\" + ext))
                {
                    if (k != null) k.SetValue("", progId);
                }
            }
            using (RegistryKey kp = Registry.CurrentUser.CreateSubKey(@"Software\Classes\" + progId))
            {
                if (kp != null) kp.SetValue("", "LUTFILMS 潜影工程归档");
            }
            using (RegistryKey ki = Registry.CurrentUser.CreateSubKey(@"Software\Classes\" + progId + @"\DefaultIcon"))
            {
                if (ki != null) ki.SetValue("", File.Exists(iconPath) ? iconPath : (targetExe + ",0"));
            }
            using (RegistryKey kc = Registry.CurrentUser.CreateSubKey(@"Software\Classes\" + progId + @"\shell\open\command"))
            {
                if (kc != null) kc.SetValue("", "\"" + targetExe + "\" \"%1\"");
            }
            NativeShell.SHChangeNotify(0x08000000, 0, IntPtr.Zero, IntPtr.Zero);
        }

        public static void RegisterUninstaller(string installDir, string mainExe, string uninstExe, string iconPath)
        {
            using (RegistryKey k = Registry.CurrentUser.CreateSubKey(UninstallRegKey))
            {
                if (k == null) return;
                k.SetValue("DisplayName", "LUTFILMS · 潜影台");
                k.SetValue("DisplayVersion", AppVersion);
                k.SetValue("Publisher", "DannyWu (www.lutfilms.com)");
                k.SetValue("URLInfoAbout", "https://www.lutfilms.com");
                k.SetValue("DisplayIcon", File.Exists(iconPath) ? iconPath : mainExe);
                k.SetValue("InstallLocation", installDir);
                k.SetValue("UninstallString", "\"" + uninstExe + "\" --uninstall");
                k.SetValue("NoModify", 1, RegistryValueKind.DWord);
                k.SetValue("NoRepair", 1, RegistryValueKind.DWord);
            }
        }

        public static int RunUninstall(string currentExe)
        {
            DialogResult dr = MessageBox.Show(
                "确定要从当前计算机卸载 LUTFILMS · 潜影台 吗？\n（您的个人照片、缓存与首选项数据不会被删除）",
                "卸载 LUTFILMS · 潜影台",
                MessageBoxButtons.YesNo,
                MessageBoxIcon.Question
            );
            if (dr != DialogResult.Yes) return 0;

            foreach (Process p in Process.GetProcessesByName("LUTFILMS"))
            {
                try { p.Kill(); p.WaitForExit(2000); } catch { }
            }

            string installDir = Path.GetDirectoryName(currentExe) ?? "";
            try { Registry.CurrentUser.DeleteSubKeyTree(UninstallRegKey, false); } catch { }
            try { Registry.CurrentUser.DeleteSubKeyTree(@"Software\Classes\.lutfilmsproj", false); } catch { }
            try { Registry.CurrentUser.DeleteSubKeyTree(@"Software\Classes\LutFilms.Project", false); } catch { }
            NativeShell.SHChangeNotify(0x08000000, 0, IntPtr.Zero, IntPtr.Zero);

            string deskLnk = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), "LUTFILMS · 潜影台.lnk");
            string startDir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), "LUTFILMS · 潜影台");
            try { if (File.Exists(deskLnk)) File.Delete(deskLnk); } catch { }
            try { if (Directory.Exists(startDir)) Directory.Delete(startDir, true); } catch { }

            if (!string.IsNullOrEmpty(installDir) && Directory.Exists(installDir))
            {
                ProcessStartInfo psi = new ProcessStartInfo("cmd.exe",
                    "/C ping 127.0.0.1 -n 2 > nul & rmdir /S /Q \"" + installDir + "\"");
                psi.CreateNoWindow = true;
                psi.UseShellExecute = false;
                Process.Start(psi);
            }
            MessageBox.Show("LUTFILMS · 潜影台 已完成卸载。", "卸载完成", MessageBoxButtons.OK, MessageBoxIcon.Information);
            return 0;
        }
    }

    public class InstallerForm : Form
    {
        private TextBox _dirBox;
        private Button _browseBtn;
        private CheckBox _chkDesktop;
        private CheckBox _chkStartMenu;
        private CheckBox _chkAssoc;
        private CheckBox _chkLaunch;
        private ProgressBar _progress;
        private Label _statusLbl;
        private Button _installBtn;
        private Button _closeBtn;
        private bool _installing = false;

        public InstallerForm()
        {
            Text = "安装 LUTFILMS · 潜影台 v" + SystemIntegrator.AppVersion;
            ClientSize = new Size(560, 410);
            FormBorderStyle = FormBorderStyle.FixedDialog;
            MaximizeBox = false;
            StartPosition = FormStartPosition.CenterScreen;
            BackColor = Color.FromArgb(20, 23, 27);
            ForeColor = Color.FromArgb(236, 239, 244);
            Font = new Font("Microsoft YaHei UI", 9.5f, FontStyle.Regular);
            try { Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { }

            Panel header = new Panel
            {
                Dock = DockStyle.Top,
                Height = 86,
                BackColor = Color.FromArgb(26, 30, 36),
                Padding = new Padding(24, 18, 24, 14)
            };
            Label brand = new Label
            {
                Text = "LUTFILMS · 潜影台",
                Font = new Font("Microsoft YaHei UI", 15f, FontStyle.Bold),
                ForeColor = Color.FromArgb(236, 239, 244),
                AutoSize = true,
                Location = new Point(24, 16)
            };
            Label badge = new Label
            {
                Text = "v" + SystemIntegrator.AppVersion + "  ·  Apache-2.0 Open Source (x64)",
                Font = new Font("Consolas", 9f, FontStyle.Regular),
                ForeColor = Color.FromArgb(216, 74, 56),
                AutoSize = true,
                Location = new Point(242, 22)
            };
            Label sub = new Label
            {
                Text = "81波段物理光谱化学暗房 · 16-bit Linear P3 宽色域装裱母版工作站",
                Font = new Font("Microsoft YaHei UI", 9f, FontStyle.Regular),
                ForeColor = Color.FromArgb(157, 166, 181),
                AutoSize = true,
                Location = new Point(24, 50)
            };
            header.Controls.Add(brand);
            header.Controls.Add(badge);
            header.Controls.Add(sub);
            Controls.Add(header);

            Label dirTitle = new Label
            {
                Text = "安装目标目录：",
                AutoSize = true,
                ForeColor = Color.FromArgb(196, 203, 214),
                Location = new Point(24, 104)
            };
            Controls.Add(dirTitle);

            string defaultDir = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "Programs",
                "LUTFILMS"
            );
            _dirBox = new TextBox
            {
                Text = defaultDir,
                Location = new Point(24, 128),
                Size = new Size(424, 28),
                BackColor = Color.FromArgb(16, 18, 22),
                ForeColor = Color.FromArgb(236, 239, 244),
                BorderStyle = BorderStyle.FixedSingle
            };
            Controls.Add(_dirBox);

            _browseBtn = new Button
            {
                Text = "浏览...",
                Location = new Point(456, 126),
                Size = new Size(80, 28),
                FlatStyle = FlatStyle.Flat,
                BackColor = Color.FromArgb(38, 43, 52),
                ForeColor = Color.FromArgb(236, 239, 244)
            };
            _browseBtn.FlatAppearance.BorderColor = Color.FromArgb(64, 72, 86);
            _browseBtn.Click += OnBrowseDir;
            Controls.Add(_browseBtn);

            _chkDesktop = BuildCheck("创建桌面快捷方式 (LUTFILMS · 潜影台)", 172, true);
            _chkStartMenu = BuildCheck("创建开始菜单程序快捷方式", 200, true);
            _chkAssoc = BuildCheck("关联 .lutfilmsproj 潜影工程文件双击直开", 228, true);
            _chkLaunch = BuildCheck("安装完成后立即启动 LUTFILMS · 潜影台", 256, true);
            Controls.Add(_chkDesktop);
            Controls.Add(_chkStartMenu);
            Controls.Add(_chkAssoc);
            Controls.Add(_chkLaunch);

            _statusLbl = new Label
            {
                Text = "准备就绪，点击「立即安装」开始部署本地光学工作站。",
                AutoSize = false,
                Size = new Size(512, 22),
                Location = new Point(24, 294),
                ForeColor = Color.FromArgb(157, 166, 181)
            };
            Controls.Add(_statusLbl);

            _progress = new ProgressBar
            {
                Location = new Point(24, 320),
                Size = new Size(512, 12),
                Minimum = 0,
                Maximum = 100,
                Value = 0
            };
            Controls.Add(_progress);

            _installBtn = new Button
            {
                Text = "立即安装",
                Location = new Point(332, 354),
                Size = new Size(112, 36),
                FlatStyle = FlatStyle.Flat,
                BackColor = Color.FromArgb(216, 74, 56),
                ForeColor = Color.White,
                Font = new Font("Microsoft YaHei UI", 9.5f, FontStyle.Bold)
            };
            _installBtn.FlatAppearance.BorderSize = 0;
            _installBtn.Click += OnStartInstall;
            Controls.Add(_installBtn);

            _closeBtn = new Button
            {
                Text = "取消",
                Location = new Point(452, 354),
                Size = new Size(84, 36),
                FlatStyle = FlatStyle.Flat,
                BackColor = Color.FromArgb(36, 41, 49),
                ForeColor = Color.FromArgb(210, 216, 226)
            };
            _closeBtn.FlatAppearance.BorderColor = Color.FromArgb(64, 72, 86);
            _closeBtn.Click += (s, e) => { if (!_installing) Close(); };
            Controls.Add(_closeBtn);
        }

        protected override void OnHandleCreated(EventArgs e)
        {
            base.OnHandleCreated(e);
            try
            {
                int dark = 1;
                NativeShell.DwmSetWindowAttribute(Handle, 20, ref dark, 4);
                int cap = 0x001B1714;
                NativeShell.DwmSetWindowAttribute(Handle, 35, ref cap, 4);
            }
            catch { }
        }

        private CheckBox BuildCheck(string text, int y, bool defVal)
        {
            return new CheckBox
            {
                Text = text,
                Checked = defVal,
                AutoSize = true,
                Location = new Point(26, y),
                ForeColor = Color.FromArgb(224, 228, 236)
            };
        }

        private void OnBrowseDir(object sender, EventArgs e)
        {
            using (FolderBrowserDialog fbd = new FolderBrowserDialog())
            {
                fbd.Description = "选择 LUTFILMS · 潜影台 安装目录";
                fbd.SelectedPath = _dirBox.Text;
                if (fbd.ShowDialog(this) == DialogResult.OK && !string.IsNullOrWhiteSpace(fbd.SelectedPath))
                {
                    string picked = fbd.SelectedPath.Trim();
                    if (!picked.EndsWith("LUTFILMS", StringComparison.OrdinalIgnoreCase))
                        picked = Path.Combine(picked, "LUTFILMS");
                    _dirBox.Text = picked;
                }
            }
        }

        private void OnStartInstall(object sender, EventArgs e)
        {
            string targetDir = (_dirBox.Text ?? "").Trim();
            if (string.IsNullOrEmpty(targetDir)) return;

            _installing = true;
            _installBtn.Enabled = false;
            _browseBtn.Enabled = false;
            _dirBox.ReadOnly = true;
            _closeBtn.Enabled = false;

            bool optDesk = _chkDesktop.Checked;
            bool optStart = _chkStartMenu.Checked;
            bool optAssoc = _chkAssoc.Checked;
            bool optLaunch = _chkLaunch.Checked;

            Thread worker = new Thread(() =>
            {
                try
                {
                    PerformExtraction(targetDir, optDesk, optStart, optAssoc, (pct, msg) =>
                    {
                        BeginInvoke((Action)(() =>
                        {
                            _progress.Value = Math.Max(0, Math.Min(100, pct));
                            _statusLbl.Text = msg;
                        }));
                    });

                    BeginInvoke((Action)(() =>
                    {
                        _installing = false;
                        _progress.Value = 100;
                        _statusLbl.Text = "安装完成！LUTFILMS · 潜影台 已就绪。";
                        _closeBtn.Text = "完成";
                        _closeBtn.Enabled = true;
                        string mainExe = Path.Combine(targetDir, "LUTFILMS.exe");
                        if (optLaunch && File.Exists(mainExe))
                        {
                            try { Process.Start(new ProcessStartInfo(mainExe) { WorkingDirectory = targetDir }); } catch { }
                            Close();
                        }
                    }));
                }
                catch (Exception ex)
                {
                    BeginInvoke((Action)(() =>
                    {
                        _installing = false;
                        _installBtn.Enabled = true;
                        _closeBtn.Enabled = true;
                        _statusLbl.Text = "安装失败: " + ex.Message;
                        MessageBox.Show(this, "安装过程中出现错误:\n" + ex.Message, "安装失败", MessageBoxButtons.OK, MessageBoxIcon.Error);
                    }));
                }
            });
            worker.IsBackground = true;
            worker.Start();
        }

        public static void PerformExtraction(
            string targetDir,
            bool createDesktop,
            bool createStartMenu,
            bool registerAssoc,
            Action<int, string> onProgress)
        {
            foreach (Process p in Process.GetProcessesByName("LUTFILMS"))
            {
                try { p.Kill(); p.WaitForExit(2500); } catch { }
            }

            Directory.CreateDirectory(targetDir);
            string selfExe = Application.ExecutablePath;
            FileStream rawFs;
            using (SubStream sub = PayloadReader.OpenEmbeddedZip(selfExe, out rawFs))
            using (rawFs)
            using (ZipArchive archive = new ZipArchive(sub, ZipArchiveMode.Read))
            {
                int total = Math.Max(1, archive.Entries.Count);
                int idx = 0;
                foreach (ZipArchiveEntry entry in archive.Entries)
                {
                    idx++;
                    string rel = entry.FullName.Replace('/', Path.DirectorySeparatorChar);
                    string outPath = Path.GetFullPath(Path.Combine(targetDir, rel));
                    string rootFull = Path.GetFullPath(targetDir);
                    if (!outPath.StartsWith(rootFull, StringComparison.OrdinalIgnoreCase))
                        continue;

                    if (string.IsNullOrEmpty(entry.Name))
                    {
                        Directory.CreateDirectory(outPath);
                        continue;
                    }

                    string parent = Path.GetDirectoryName(outPath);
                    if (!string.IsNullOrEmpty(parent)) Directory.CreateDirectory(parent);
                    entry.ExtractToFile(outPath, true);

                    if (onProgress != null && (idx % 12 == 0 || idx == total))
                    {
                        int pct = (int)Math.Round((idx * 92.0) / total);
                        onProgress(pct, "正在部署光学组件 (" + idx + "/" + total + "): " + entry.Name);
                    }
                }
            }

            string mainExe = Path.Combine(targetDir, "LUTFILMS.exe");
            string iconPath = Path.Combine(targetDir, "icons", "lutfilms.ico");
            string uninstExe = Path.Combine(targetDir, "Uninstall_LUTFILMS.exe");

            // Copy stub executable WITHOUT the large ZIP payload as lightweight uninstaller (~40 KB)
            using (FileStream src = new FileStream(selfExe, FileMode.Open, FileAccess.Read, FileShare.Read))
            {
                src.Seek(src.Length - 16, SeekOrigin.Begin);
                byte[] tr = new byte[16];
                src.Read(tr, 0, 16);
                long stubLen = BitConverter.ToInt64(tr, 0);
                src.Seek(0, SeekOrigin.Begin);
                using (FileStream dst = new FileStream(uninstExe, FileMode.Create, FileAccess.Write))
                {
                    byte[] buf = new byte[65536];
                    long rem = stubLen;
                    while (rem > 0)
                    {
                        int r = src.Read(buf, 0, (int)Math.Min(buf.Length, rem));
                        if (r <= 0) break;
                        dst.Write(buf, 0, r);
                        rem -= r;
                    }
                }
            }

            if (onProgress != null) onProgress(96, "正在配置快捷方式与系统注册信息...");

            if (createDesktop)
            {
                string deskLnk = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), "LUTFILMS · 潜影台.lnk");
                SystemIntegrator.CreateShortcut(deskLnk, mainExe, targetDir, iconPath, "LUTFILMS · 潜影台 81λ 光谱暗房工作站");
            }

            if (createStartMenu)
            {
                string smDir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), "LUTFILMS · 潜影台");
                Directory.CreateDirectory(smDir);
                SystemIntegrator.CreateShortcut(Path.Combine(smDir, "LUTFILMS · 潜影台.lnk"), mainExe, targetDir, iconPath, "LUTFILMS · 潜影台");
                SystemIntegrator.CreateShortcut(Path.Combine(smDir, "卸载 LUTFILMS · 潜影台.lnk"), uninstExe, targetDir, iconPath, "卸载 LUTFILMS · 潜影台");
            }

            if (registerAssoc)
            {
                SystemIntegrator.RegisterFileAssociation(mainExe, iconPath);
            }

            SystemIntegrator.RegisterUninstaller(targetDir, mainExe, uninstExe, iconPath);
            if (onProgress != null) onProgress(100, "部署完成");
        }
    }

    static class Program
    {
        [STAThread]
        static int Main(string[] args)
        {
            try { NativeShell.SetProcessDPIAware(); } catch { }
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);

            string selfExe = Application.ExecutablePath;
            foreach (string a in args)
            {
                if (a == "--self-verify")
                {
                    FileStream rawFs;
                    using (SubStream sub = PayloadReader.OpenEmbeddedZip(selfExe, out rawFs))
                    using (rawFs)
                    using (ZipArchive za = new ZipArchive(sub, ZipArchiveMode.Read))
                    {
                        bool hasExe = false;
                        foreach (ZipArchiveEntry e in za.Entries)
                        {
                            if (string.Equals(e.FullName, "LUTFILMS.exe", StringComparison.OrdinalIgnoreCase))
                                hasExe = true;
                        }
                        Console.WriteLine("{\"ok\": " + (hasExe ? "true" : "false") + ", \"entries\": " + za.Entries.Count + ", \"version\": \"" + SystemIntegrator.AppVersion + "\", \"license\": \"Apache-2.0\"}");
                        return hasExe ? 0 : 2;
                    }
                }
                if (a == "--uninstall")
                {
                    return SystemIntegrator.RunUninstall(selfExe);
                }
            }

            bool silent = false;
            string customDir = "";
            for (int i = 0; i < args.Length; i++)
            {
                string flag = (args[i] ?? "").ToLowerInvariant();
                if (flag == "--silent" || flag == "/s" || flag == "-s") silent = true;
                if (flag == "--dir" && i + 1 < args.Length) customDir = args[i + 1];
            }

            if (silent)
            {
                string dir = !string.IsNullOrWhiteSpace(customDir)
                    ? customDir
                    : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs", "LUTFILMS");
                InstallerForm.PerformExtraction(dir, true, true, true, null);
                return 0;
            }

            Application.Run(new InstallerForm());
            return 0;
        }
    }
}
'''


def find_windows_csc() -> Path:
    candidates = [
        Path(os.environ.get("WINDIR", r"C:\Windows")) / "Microsoft.NET" / "Framework64" / "v4.0.30319" / "csc.exe",
        Path(os.environ.get("WINDIR", r"C:\Windows")) / "Microsoft.NET" / "Framework" / "v4.0.30319" / "csc.exe",
    ]
    for cand in candidates:
        if cand.is_file():
            return cand
    raise FileNotFoundError("Windows built-in C# compiler (csc.exe) not found.")


def _normalize_asm_version(ver: str) -> str:
    parts = [p for p in ver.strip().lstrip("vV").split("-")[0].split(".") if p.isdigit()]
    while len(parts) < 4:
        parts.append("0")
    return ".".join(parts[:4])


def build_single_file_installer(
    source_dir: Path,
    output_exe: Path,
    version: str,
    icon_path: Path | None = None,
) -> Path:
    if not source_dir.is_dir() or not (source_dir / "LUTFILMS.exe").is_file():
        raise FileNotFoundError(f"Compiled bundle directory missing LUTFILMS.exe: {source_dir}")

    csc = find_windows_csc()
    output_exe.parent.mkdir(parents=True, exist_ok=True)

    with tempfile.TemporaryDirectory(prefix="lutfilms_sfx_") as tmp:
        tmp_dir = Path(tmp)
        cs_file = tmp_dir / "LutFilmsSetup.cs"
        stub_exe = tmp_dir / "stub.exe"
        payload_zip = tmp_dir / "payload.zip"

        cs_code = (
            CSHARP_INSTALLER_TEMPLATE.replace("__APP_VER__", version)
            .replace("__ASM_VER__", _normalize_asm_version(version))
        )
        cs_file.write_text(cs_code, encoding="utf-8-sig")

        cmd = [
            str(csc),
            "/nologo",
            "/target:winexe",
            "/optimize+",
            "/platform:x64",
            f"/out:{stub_exe}",
            "/r:System.dll",
            "/r:System.Drawing.dll",
            "/r:System.Windows.Forms.dll",
            "/r:System.IO.Compression.dll",
            "/r:System.IO.Compression.FileSystem.dll",
        ]
        if icon_path and icon_path.is_file():
            cmd.append(f"/win32icon:{icon_path}")
        cmd.append(str(cs_file))

        proc = subprocess.run(cmd, capture_output=True, text=True)
        if proc.returncode != 0 or not stub_exe.is_file():
            raise RuntimeError(f"csc.exe compilation failed:\n{proc.stdout}\n{proc.stderr}")

        # Compress dist/LUTFILMS/* into payload.zip
        with zipfile.ZipFile(payload_zip, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=6) as zf:
            for item in sorted(source_dir.rglob("*")):
                if item.is_file():
                    rel = item.relative_to(source_dir).as_posix()
                    zf.write(item, arcname=rel)

        stub_size = stub_exe.stat().st_size
        with output_exe.open("wb") as out_fh:
            with stub_exe.open("rb") as s_fh:
                shutil.copyfileobj(s_fh, out_fh, length=1024 * 1024)
            with payload_zip.open("rb") as z_fh:
                shutil.copyfileobj(z_fh, out_fh, length=1024 * 1024)
            # 16-byte trailer: [int64 little-endian zip_offset][8-byte ASCII 'LTFSETUP']
            out_fh.write(struct.pack("<q", stub_size) + MAGIC_FOOTER)

    # Self-verify embedded payload right after assembly
    verify_proc = subprocess.run([str(output_exe), "--self-verify"], capture_output=True, text=True, timeout=30)
    if verify_proc.returncode != 0:
        raise RuntimeError(f"Setup installer self-verification failed: {verify_proc.stdout} {verify_proc.stderr}")

    print(f"Compiled & verified single-file Windows installer: {output_exe}")
    print(f"  Self-verify: {verify_proc.stdout.strip()}")
    return output_exe


def main() -> int:
    parser = argparse.ArgumentParser(description="Build zero-dependency single-file Windows Setup Installer")
    parser.add_argument("--source-dir", required=True)
    parser.add_argument("--output", required=True)
    parser.add_argument("--version", required=True)
    parser.add_argument("--icon", default="")
    args = parser.parse_args()

    build_single_file_installer(
        source_dir=Path(args.source_dir).resolve(),
        output_exe=Path(args.output).resolve(),
        version=args.version.strip(),
        icon_path=Path(args.icon).resolve() if args.icon.strip() else None,
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
