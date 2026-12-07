using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Threading.Tasks;
using System.Windows.Forms;

[assembly: AssemblyTitle("Instalador do Pokémon Idle")]
[assembly: AssemblyDescription("Instalador para Windows do Pokémon Idle")]
[assembly: AssemblyVersion("1.0.2.0")]
[assembly: AssemblyInformationalVersion("1.0.2")]

internal static class Setup
{
    private const string PreviousVersion = "1.0.0-rc.1";
    private const string Executable = "PokemonIdle.exe";
    private const string PackageRoot = "PokemonIdle-1.0.2-win-x64/";

    [STAThread]
    private static int Main(string[] args)
    {
        try
        {
            string installRoot = ReadOption(args, "--install-dir") ??
                Path.GetDirectoryName(Assembly.GetExecutingAssembly().Location);
            string desktop = ReadOption(args, "--desktop-dir") ??
                Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory);
            if (args.Contains("--quiet"))
            {
                Install(installRoot, desktop, null);
                return 0;
            }
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            using (SetupWindow window = new SetupWindow(installRoot, desktop))
                Application.Run(window);
            return 0;
        }
        catch (Exception error)
        {
            if (args.Contains("--quiet")) Console.Error.WriteLine(error.Message);
            else MessageBox.Show(error.Message, "Pokémon Idle", MessageBoxButtons.OK, MessageBoxIcon.Error);
            return 1;
        }
    }

    private static string ReadOption(string[] args, string name)
    {
        int index = Array.IndexOf(args, name);
        if (index < 0) return null;
        if (index + 1 >= args.Length || args[index + 1].StartsWith("--", StringComparison.Ordinal))
            throw new ArgumentException("Informe um caminho para " + name + ".");
        return args[index + 1];
    }

    private static Stream Payload()
    {
        Stream stream = Assembly.GetExecutingAssembly().GetManifestResourceStream("PokemonIdle.Package");
        if (stream == null) throw new InvalidDataException("Não foi possível ler os arquivos do jogo.");
        return stream;
    }

    internal static string Install(string root, string desktop, IProgress<int> progress)
    {
        root = Path.GetFullPath(root);
        if (root.Length > Path.GetPathRoot(root).Length)
            root = root.TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar);
        desktop = Path.GetFullPath(desktop);
        Directory.CreateDirectory(root);
        Directory.CreateDirectory(desktop);
        string target = Path.Combine(root, Executable);

        using (Stream stream = Payload())
        using (ZipArchive zip = new ZipArchive(stream, ZipArchiveMode.Read))
        {
            ZipArchiveEntry bundledExecutable = zip.GetEntry(PackageRoot + Executable);
            if (bundledExecutable == null || bundledExecutable.Length == 0)
                throw new InvalidDataException("O instalador está incompleto.");

            string temporary = Path.Combine(root, ".setup-" + Guid.NewGuid().ToString("N"));
            Directory.CreateDirectory(temporary);
            try
            {
                Extract(zip, temporary, progress);
                if (!File.Exists(Path.Combine(temporary, Executable)))
                    throw new InvalidDataException("O executável do jogo não foi extraído.");
                PublishFiles(temporary, root);
            }
            finally
            {
                if (Directory.Exists(temporary)) Directory.Delete(temporary, true);
            }
        }

        string shortcut = CreateShortcut(desktop, target, root);
        if (progress != null) progress.Report(100);
        return shortcut;
    }

    private static bool SameFile(string bundled, string installed)
    {
        using (SHA256 digest = SHA256.Create())
        using (FileStream expected = File.OpenRead(bundled))
        using (FileStream actual = File.OpenRead(installed))
            return actual.Length == expected.Length && digest.ComputeHash(expected).SequenceEqual(digest.ComputeHash(actual));
    }

    private static void PublishFiles(string staging, string root)
    {
        string prefix = staging.TrimEnd(Path.DirectorySeparatorChar) + Path.DirectorySeparatorChar;
        var pending = new Dictionary<string, string>();
        foreach (string source in Directory.EnumerateFiles(staging, "*", SearchOption.AllDirectories))
        {
            string destination = Path.Combine(root, source.Substring(prefix.Length));
            for (string parent = Path.GetDirectoryName(destination);
                !String.Equals(parent, root, StringComparison.OrdinalIgnoreCase);
                parent = Path.GetDirectoryName(parent))
            {
                if (File.Exists(parent) || Directory.Exists(parent) &&
                    (File.GetAttributes(parent) & FileAttributes.ReparsePoint) != 0)
                    throw new IOException("A pasta contém um caminho incompatível: " + parent);
            }
            if (Directory.Exists(destination) || File.Exists(destination) &&
                ((File.GetAttributes(destination) & FileAttributes.ReparsePoint) != 0 || !SameFile(source, destination)))
                throw new IOException("Já existe um arquivo diferente na pasta: " + destination +
                    "\nMova o instalador para uma pasta dedicada e tente novamente.");
            if (!File.Exists(destination)) pending.Add(source, destination);
        }

        var added = new List<string>();
        try
        {
            foreach (var entry in pending)
            {
                Directory.CreateDirectory(Path.GetDirectoryName(entry.Value));
                File.Move(entry.Key, entry.Value);
                added.Add(entry.Value);
            }
        }
        catch
        {
            foreach (string file in added) File.Delete(file);
            throw;
        }
    }

    private static void Extract(ZipArchive zip, string folder, IProgress<int> progress)
    {
        long total = zip.Entries.Sum(entry => entry.Length);
        if (total <= 0) throw new InvalidDataException("O pacote do jogo está vazio.");
        long written = 0;
        int last = -1;
        byte[] buffer = new byte[1024 * 1024];
        string prefix = Path.GetFullPath(folder).TrimEnd(Path.DirectorySeparatorChar) + Path.DirectorySeparatorChar;

        foreach (ZipArchiveEntry entry in zip.Entries)
        {
            if (!entry.FullName.StartsWith(PackageRoot, StringComparison.Ordinal) || entry.Name.Length == 0) continue;
            string relative = entry.FullName.Substring(PackageRoot.Length);
            string destination = Path.GetFullPath(Path.Combine(folder, relative));
            if (!destination.StartsWith(prefix, StringComparison.OrdinalIgnoreCase) || relative.Contains(":"))
                throw new InvalidDataException("Caminho inválido no pacote do jogo.");

            Directory.CreateDirectory(Path.GetDirectoryName(destination));
            using (Stream from = entry.Open())
            using (FileStream to = new FileStream(destination, FileMode.CreateNew, FileAccess.Write, FileShare.None))
            {
                int count;
                while ((count = from.Read(buffer, 0, buffer.Length)) > 0)
                {
                    to.Write(buffer, 0, count);
                    written += count;
                    int percent = (int)(written * 98 / total);
                    if (progress != null && percent != last)
                    {
                        last = percent;
                        progress.Report(percent);
                    }
                }
            }
        }
    }

    [DllImport("shell32.dll", CharSet = CharSet.Unicode)]
    private static extern void SHChangeNotify(uint eventId, uint flags, string path, IntPtr item2);

    private static string CreateShortcut(string desktop, string target, string workingDirectory)
    {
        Type shellType = Type.GetTypeFromProgID("WScript.Shell", true);
        dynamic shell = Activator.CreateInstance(shellType);
        string shortcut = Path.Combine(desktop, "Pokémon Idle.lnk");
        string legacy = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            "Programs", "Pokemon Idle", PreviousVersion, Executable);

        for (int suffix = 0; File.Exists(shortcut); suffix++)
        {
            string existing = (string)shell.CreateShortcut(shortcut).TargetPath;
            if (String.Equals(existing, target, StringComparison.OrdinalIgnoreCase) ||
                String.Equals(existing, legacy, StringComparison.OrdinalIgnoreCase)) break;
            shortcut = Path.Combine(desktop, suffix == 0
                ? "Pokémon Idle (instalado).lnk"
                : "Pokémon Idle (instalado " + (suffix + 1) + ").lnk");
        }

        string temporary = Path.Combine(desktop, ".pokemon-idle-" + Guid.NewGuid().ToString("N") + ".lnk");
        try
        {
            dynamic link = shell.CreateShortcut(temporary);
            link.TargetPath = target;
            link.WorkingDirectory = workingDirectory;
            link.Description = "Abrir Pokémon Idle";
            link.IconLocation = target + ",0";
            link.Save();
            if (File.Exists(shortcut)) File.Replace(temporary, shortcut, null);
            else File.Move(temporary, shortcut);
            File.SetAttributes(shortcut, File.GetAttributes(shortcut) & ~(FileAttributes.Hidden | FileAttributes.System));
            SHChangeNotify(0x00002000, 0x0005, shortcut, IntPtr.Zero);
            return shortcut;
        }
        finally
        {
            if (File.Exists(temporary)) File.Delete(temporary);
        }
    }
}

internal sealed class SetupWindow : Form
{
    private readonly string installRoot;
    private readonly string desktop;
    private readonly Label message;
    private readonly Label location;
    private readonly ProgressBar progress;
    private readonly Button action;
    private readonly Button reveal;
    private bool installing;
    private bool installed;

    internal SetupWindow(string installRoot, string desktop)
    {
        this.installRoot = installRoot;
        this.desktop = desktop;
        Text = "Instalar Pokémon Idle";
        Icon = System.Drawing.Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        ClientSize = new Size(520, 225);
        FormBorderStyle = FormBorderStyle.FixedDialog;
        MinimizeBox = false;
        MaximizeBox = false;
        StartPosition = FormStartPosition.CenterScreen;
        Font = new Font("Segoe UI", 10);

        Label title = new Label { Text = "Pokémon Idle", Font = new Font("Segoe UI", 18, FontStyle.Bold),
            Location = new Point(22, 16), Size = new Size(470, 38) };
        message = new Label { Text = "Extraia o jogo nesta pasta e crie um atalho na Área de Trabalho.",
            Location = new Point(24, 63), Size = new Size(474, 45) };
        location = new Label { Text = installRoot, AutoEllipsis = true,
            Location = new Point(24, 111), Size = new Size(470, 22) };
        progress = new ProgressBar { Location = new Point(24, 143), Size = new Size(472, 14) };
        action = new Button { Text = "Instalar", Location = new Point(385, 174), Size = new Size(111, 30) };
        action.Click += StartOrClose;
        AcceptButton = action;
        reveal = new Button { Text = "Mostrar atalho", Location = new Point(24, 174), Size = new Size(146, 30), Visible = false };
        Controls.AddRange(new Control[] { title, message, location, progress, reveal, action });
    }

    protected override void OnFormClosing(FormClosingEventArgs args)
    {
        if (installing) args.Cancel = true;
        base.OnFormClosing(args);
    }

    private async void StartOrClose(object sender, EventArgs args)
    {
        if (installed) { Close(); return; }
        installing = true;
        action.Enabled = false;
        message.Text = "Extraindo os arquivos do jogo…";

        try
        {
            Progress<int> status = new Progress<int>(percent => progress.Value = percent);
            string shortcut = await Task.Run(() => Setup.Install(installRoot, desktop, status));
            progress.Value = 100;
            installed = true;
            message.Text = "Instalação concluída. Abra Pokémon Idle pelo atalho da Área de Trabalho.";
            location.Text = shortcut;
            action.Text = "Concluir";
            reveal.Click += (button, click) => Process.Start("explorer.exe", "/select,\"" + shortcut + "\"");
            reveal.Visible = true;
        }
        catch (Exception error)
        {
            message.Text = "A instalação não foi concluída.";
            MessageBox.Show(this, error.Message, "Pokémon Idle", MessageBoxButtons.OK, MessageBoxIcon.Error);
        }
        finally
        {
            installing = false;
            action.Enabled = true;
        }
    }
}
