using System;
using System.IO;
using System.IO.Compression;
using System.Net;
using System.Diagnostics;
using System.Security.Cryptography;
using System.Collections.Generic;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using System.Web.Script.Serialization;

internal static class Updater
{
    private const string ApiUrl = "https://api.github.com/repos/josephmoraes/pokemon-idle/releases/latest";
    private static readonly string Root = AppDomain.CurrentDomain.BaseDirectory;
    private static readonly string Game = Path.Combine(Root, "game");
    private static readonly string Updates = Path.Combine(Root, "updates");
    private static readonly string Rollback = Path.Combine(Root, "rollback");
    private static readonly JavaScriptSerializer Json = new JavaScriptSerializer();
    private static string approvedTag;
    private static string receipt;
    private static bool installedUpdate;
    private static bool hadPrevious;
    private static bool unsafeToStart;
    private static string testArchive;

    [STAThread]
    private static void Main(string[] args)
    {
        bool created;
        using (Mutex mutex = new Mutex(true, "PokemonIdleDistributionLauncher", out created))
        {
            if (!created) return;
            try
            {
                for (int i = 0; i < args.Length; i++)
                {
                    if (args[i] == "--test-update" && i + 1 < args.Length)
                        testArchive = Path.GetFullPath(args[++i]);

                    else if (args[i] == "--approved-tag" && i + 1 < args.Length)
                        approvedTag = args[++i];
                    else if (args[i] == "--wait-pid" && i + 1 < args.Length)
                    {
                        int pid = int.Parse(args[++i]);
                        Process previous = null;
                        try { previous = Process.GetProcessById(pid); }
                        catch (ArgumentException) { }
                        if (previous != null)
                        {
                            using (previous)
                            {
                                if (!previous.WaitForExit(60000))
                                    throw new Exception("The game did not close. Update cancelled.");
                            }
                        }
                    }
                }
                ServicePointManager.SecurityProtocol = SecurityProtocolType.Tls12;
                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                Application.Run(new LauncherWindow());
            }
            catch (Exception error) { MessageBox.Show(error.Message, "Pokemon Idle"); }
        }
    }

    private static Version InstalledVersion()
    {
        string path = Path.Combine(
            Game, "resources", "app", "package.json");

        if (!File.Exists(path))
            return new Version(0, 0, 0);

        var data = Json.Deserialize<Dictionary<string, object>>(
            File.ReadAllText(path));

        return new Version(data["version"].ToString());
    }

    private static bool GameExists()
    {
        return File.Exists(
            Path.Combine(Game, "PokemonIdle.exe"));
    }

    private static WebClient Client()
    {
        WebClient client = new WebClient();

        client.Headers.Add(
            "User-Agent", "PokemonIdleLauncher");

        client.Headers.Add(
            "Accept", "application/vnd.github+json");

        return client;
    }

    private static string FindAsset(
        Dictionary<string, object> release,
        string name)
    {
        var assets = (System.Collections.IEnumerable)release["assets"];

        foreach (object item in assets)
        {
            var asset = (Dictionary<string, object>)item;

            if (asset["name"].ToString() == name)
                return asset["browser_download_url"].ToString();
        }

        throw new Exception(
            "Arquivo ausente na release: " + name);
    }

    private static void VerifyChecksum(
        string archive, string checksum)
    {
        string expected = File.ReadAllText(checksum)
            .Trim()
            .Split(new char[] { ' ', '\t', '\r', '\n' },
                StringSplitOptions.RemoveEmptyEntries)[0];

        using (SHA256 sha = SHA256.Create())
        using (FileStream stream = File.OpenRead(archive))
        {
            string actual = BitConverter
                .ToString(sha.ComputeHash(stream))
                .Replace("-", "");

            if (!string.Equals(
                actual, expected,
                StringComparison.OrdinalIgnoreCase))
            {
                throw new Exception(
                    "Falha na verificacao SHA256.");
            }
        }
    }

    private static void ExtractPackage(
        string archive,
        string destination,
        string packageRoot)
    {
        Directory.CreateDirectory(destination);

        string prefix = Path.GetFullPath(destination)
            .TrimEnd(Path.DirectorySeparatorChar)
            + Path.DirectorySeparatorChar;

        using (ZipArchive zip = ZipFile.OpenRead(archive))
        {
            foreach (ZipArchiveEntry entry in zip.Entries)
            {
                string name = entry.FullName.Replace('\\', '/');

                if (!name.StartsWith(
                    packageRoot, StringComparison.Ordinal))
                    continue;

                string relative =
                    name.Substring(packageRoot.Length);

                if (string.IsNullOrEmpty(relative) ||
                    name.EndsWith("/"))
                    continue;

                string target = Path.GetFullPath(
                    Path.Combine(destination, relative));

                if (!target.StartsWith(
                    prefix, StringComparison.OrdinalIgnoreCase)
                    || relative.Contains(":"))
                {
                    throw new Exception(
                        "Caminho invalido no pacote.");
                }

                Directory.CreateDirectory(
                    Path.GetDirectoryName(target));

                entry.ExtractToFile(target, false);
            }
        }
    }

    private static void BackupBeforeUpdate()
        {
            if (!GameExists()) return;
            receipt = Path.Combine(Updates, "backup-" + Guid.NewGuid().ToString("N") + ".json");

            if (Process.GetProcessesByName("PokemonIdle").Length > 0)
                throw new Exception(
                    "Close Pokemon Idle before updating.");

            string executable = Path.Combine(
                Game, "PokemonIdle.exe");

            var start = new ProcessStartInfo
                {
                    FileName = executable,
                    Arguments = "--backup-before-update",
                    WorkingDirectory = Game,
                    UseShellExecute = false,
                    CreateNoWindow = true
                };
            start.EnvironmentVariables["POKEMON_IDLE_BACKUP_RECEIPT"] = receipt;
            using (Process process = Process.Start(start))
            {
                if (process == null)
                    throw new Exception(
                        "Unable to start save backup.");

                if (!process.WaitForExit(60000))
                {
                    process.Kill();
                    process.WaitForExit();

                    throw new Exception(
                        "Save backup timed out.");
                }

                if (process.ExitCode != 0 || !File.Exists(receipt))
                    throw new Exception(
                        "Save backup failed. Update cancelled.");
            }
        }

    private static void Install(
        string archive, Version version)
    {
        string staging = Path.Combine(
            Updates, Guid.NewGuid().ToString("N"));

        string packageRoot =
            "PokemonIdle-" + version + "-win-x64/";

        bool movedPrevious = false;

        try
        {
            ExtractPackage(
                archive, staging, packageRoot);

            string executable =
                Path.Combine(staging, "PokemonIdle.exe");

            string manifest = Path.Combine(
                staging, "resources", "app", "package.json");

            if (!File.Exists(executable) ||
                !File.Exists(manifest))
                throw new Exception("Pacote incompleto.");

            var data = Json.Deserialize<Dictionary<string, object>>(
                File.ReadAllText(manifest));

            if (new Version(data["version"].ToString()) != version)
                throw new Exception("Versao do pacote incorreta.");

            if (Process.GetProcessesByName("PokemonIdle").Length > 0)
                throw new Exception(
                    "Feche o jogo antes de atualizar.");

            if (Directory.Exists(Game))
            {
                if (Directory.Exists(Rollback))
                    Directory.Delete(Rollback, true);

                Directory.Move(Game, Rollback);
                movedPrevious = true;
            }

            try
            {
                Directory.Move(staging, Game);
            }
            catch
            {
                if (movedPrevious && !Directory.Exists(Game))
                    Directory.Move(Rollback, Game);

                throw;
            }
        }
        finally
        {
            if (Directory.Exists(staging))
                Directory.Delete(staging, true);
        }
    }

    private static async Task TestUpdate(LauncherWindow window)
    {
        string profile = Environment.GetEnvironmentVariable(
            "POKEMON_IDLE_USER_DATA");

        string temp = Path.GetFullPath(Path.GetTempPath())
            .TrimEnd(Path.DirectorySeparatorChar)
            + Path.DirectorySeparatorChar;

        if (String.IsNullOrEmpty(profile) ||
            !Path.GetFullPath(profile).StartsWith(
                temp, StringComparison.OrdinalIgnoreCase) ||
            !Path.GetFullPath(Root).StartsWith(
                temp, StringComparison.OrdinalIgnoreCase))
        {
            unsafeToStart = true;
            throw new Exception(
                "Test mode requires an isolated temporary installation and profile.");
        }

        if (!GameExists() ||
            !File.Exists(Path.Combine(profile, "saves", "pokemon-idle.db")))
        {
            unsafeToStart = true;
            throw new Exception("Test game or save not found.");
        }

        if (!File.Exists(testArchive))
            throw new Exception("Test package not found.");

        Directory.CreateDirectory(Updates);

        window.SetStatus("VERIFYING TEST PACKAGE...", 40);

        await Task.Run(() =>
            VerifyChecksum(testArchive, testArchive + ".sha256"));

        window.SetStatus("BACKING UP TEST SAVE...", 60);

        await Task.Run(() => BackupBeforeUpdate());

        hadPrevious = true;

        File.WriteAllText(PendingRecovery, receipt);
        unsafeToStart = true;

        window.SetStatus("INSTALLING TEST UPDATE...", 85);

        await Task.Run(() =>
            Install(testArchive, new Version("1.0.5")));

        installedUpdate = true;
    }

    private static async Task Update(
        LauncherWindow window)
    {
        if (File.Exists(PendingRecovery))
        {
            unsafeToStart = true;
            throw new Exception("An interrupted update requires manual recovery. See " + PendingRecovery);
        }

        // Recover from an interrupted directory swap.
        if (!Directory.Exists(Game) &&
            Directory.Exists(Rollback))
        {
            Directory.Move(Rollback, Game);
        }

        Directory.CreateDirectory(Updates);
        if (File.Exists(PendingRecovery))
        {
            unsafeToStart = true;
            throw new Exception("An interrupted update requires manual recovery. See " + PendingRecovery);
        }

        window.SetStatus(
            "VERIFICANDO ATUALIZACOES...", 10);

        if (!String.IsNullOrEmpty(testArchive))
        {
            await TestUpdate(window);
            return;
        }

        Version installed = InstalledVersion();

        using (WebClient client = Client())
        {
            string response =
                await client.DownloadStringTaskAsync(ApiUrl);

            var release =
                Json.Deserialize<Dictionary<string, object>>(
                    response);

            Version latest = new Version(
                release["tag_name"].ToString().TrimStart('v'));

            if (GameExists() && latest <= installed)
            {
                window.SetStatus("JOGO ATUALIZADO", 100);
                return;
            }

            if (GameExists() && !String.Equals(approvedTag, release["tag_name"].ToString(), StringComparison.Ordinal))
                {
                    DialogResult decision = MessageBox.Show(
                        window,
                        "Current version: v" + installed + "\n" +
                        "New version: v" + latest + "\n\n" +
                        "Would you like to update Pokemon Idle now?",
                        "Update Available",
                        MessageBoxButtons.YesNo,
                        MessageBoxIcon.Information,
                        MessageBoxDefaultButton.Button2
                    );

                    if (decision != DialogResult.Yes)
                    {
                        window.SetStatus("STARTING GAME...", 100);
                        return;
                    }
                }

            string name =
                "PokemonIdle-" + latest + "-win-x64.zip";

            string archive = Path.Combine(Updates, name);
            string checksum = archive + ".sha256";

            string archiveUrl = FindAsset(release, name);
            string checksumUrl = FindAsset(release, name + ".sha256");

            try
            {
                window.SetStatus(
                    "BAIXANDO ATUALIZACAO...", 15);

                client.DownloadProgressChanged += (sender, e) =>
                {
                    window.SetStatus(
                        "BAIXANDO ATUALIZACAO...",
                        15 + (e.ProgressPercentage * 60 / 100));
                };

                await client.DownloadFileTaskAsync(
                    archiveUrl, archive);

                using (WebClient hashClient = Client())
                {
                    await hashClient.DownloadFileTaskAsync(
                        checksumUrl, checksum);
                }

                window.SetStatus(
                    "VERIFICANDO ARQUIVOS...", 80);

                await Task.Run(() =>
                    VerifyChecksum(archive, checksum));

                window.SetStatus(
                    "BACKING UP SAVE...", 85);

                await Task.Run(() =>
                    BackupBeforeUpdate());

                window.SetStatus(
                    "INSTALLING UPDATE...", 90);

                hadPrevious = GameExists();
                File.WriteAllText(PendingRecovery, receipt ?? "First installation");
                unsafeToStart = true;
                await Task.Run(() =>
                    Install(archive, latest));
                installedUpdate = true;

                window.SetStatus(
                    "ATUALIZACAO CONCLUIDA", 100);
            }
            finally
            {
                if (File.Exists(archive)) File.Delete(archive);
                if (File.Exists(checksum)) File.Delete(checksum);
            }
        }
    }

    private static bool AnyGameRunning()
    {
        Process[] processes = Process.GetProcessesByName("PokemonIdle");
        try { return processes.Length > 0; }
        finally { foreach (Process process in processes) process.Dispose(); }
    }

    private static void RecoverAfterFailedStart()
    {
        if (!hadPrevious || !Directory.Exists(Rollback))
            throw new Exception("No previous installation is available.");
        if (AnyGameRunning())
            throw new Exception("The game is still running. Close it before recovery.");
        if (String.IsNullOrEmpty(receipt) || !File.Exists(receipt))
            throw new Exception("The save backup receipt is missing.");

        var data = Json.Deserialize<Dictionary<string, object>>(File.ReadAllText(receipt));
        if (!data.ContainsKey("snapshot") || data["snapshot"] == null)
            throw new Exception("No previous save exists. Manual recovery is required.");

        string failed = Path.Combine(Root, "failed-game-" + Guid.NewGuid().ToString("N"));
        Directory.Move(Game, failed);
        Directory.Move(Rollback, Game);

        var start = new ProcessStartInfo {
            FileName = Path.Combine(Game, "PokemonIdle.exe"),
            Arguments = "--restore-update-backup",
            WorkingDirectory = Game,
            UseShellExecute = false,
            CreateNoWindow = true
        };
        start.EnvironmentVariables["POKEMON_IDLE_BACKUP_RECEIPT"] = receipt;
        using (Process process = Process.Start(start))
        {
            if (process == null || !process.WaitForExit(60000) || process.ExitCode != 0)
                throw new Exception("Save restoration failed. Do not launch the game. Backup: " + receipt);
        }
        File.Delete(PendingRecovery);
    }

    private static readonly string PendingRecovery = Path.Combine(Root, "update-pending.txt");

    private static void StartAndValidate()
    {
        string statusFile = Path.Combine(Updates, "startup-" + Guid.NewGuid().ToString("N") + ".txt");
        var start = new ProcessStartInfo {
            FileName = Path.Combine(Game, "PokemonIdle.exe"),
            WorkingDirectory = Game,
            UseShellExecute = false
        };
        start.EnvironmentVariables["POKEMON_IDLE_LAUNCH_STATUS"] = statusFile;
        start.EnvironmentVariables["POKEMON_IDLE_UPDATE_PROBE"] = "1";
        using (Process process = Process.Start(start))
        {
            if (process == null) throw new Exception("Unable to start updated game.");
            DateTime deadline = DateTime.UtcNow.AddSeconds(90);
            while (DateTime.UtcNow < deadline)
            {
                if (process.HasExited) throw new Exception("Updated game exited during startup.");
                if (File.Exists(statusFile))
                {
                    string status = "";
                    try { status = File.ReadAllText(statusFile).Trim(); }
                    catch (IOException) { }
                    if (status == "shown")
                    {
                        if (process.WaitForExit(1500))
                            throw new Exception("Updated game closed during startup.");
                        File.Delete(PendingRecovery);
                        return;
                    }
                    if (status.StartsWith("error:", StringComparison.Ordinal))
                    {
                        process.WaitForExit(10000);
                        throw new Exception(status.Substring(6));
                    }
                }
                Thread.Sleep(150);
            }
            // Never force-kill a process that may be writing to SQLite.
            throw new Exception("Startup confirmation timed out. Close the game before manual recovery.");
        }
    }

    private static void StartGame()
    {
        string executable = Path.Combine(
            Game, "PokemonIdle.exe");

        if (!File.Exists(executable))
            throw new Exception("Jogo nao instalado.");

        Process.Start(new ProcessStartInfo
        {
            FileName = executable,
            WorkingDirectory = Game,
            UseShellExecute = false
        });
    }

    private sealed class LauncherWindow : Form
    {
        private readonly Label status;
        private readonly ProgressBar progress;
        private bool running;

        public LauncherWindow()
        {
            Text = "Pokemon Idle Launcher";
            Width = 520;
            Height = 240;

            StartPosition =
                FormStartPosition.CenterScreen;

            FormBorderStyle =
                FormBorderStyle.FixedDialog;

            MaximizeBox = false;

            BackColor =
                System.Drawing.Color.FromArgb(10, 16, 40);

            Label title = new Label
            {
                Text = "POKEMON IDLE",
                ForeColor = System.Drawing.Color.Gold,
                Font = new System.Drawing.Font(
                    "Consolas", 25,
                    System.Drawing.FontStyle.Bold),
                TextAlign =
                    System.Drawing.ContentAlignment.MiddleCenter,
                Left = 20,
                Top = 25,
                Width = 460,
                Height = 60
            };

            status = new Label
            {
                Text = "INICIANDO...",
                ForeColor = System.Drawing.Color.White,
                TextAlign =
                    System.Drawing.ContentAlignment.MiddleCenter,
                Left = 20,
                Top = 100,
                Width = 460,
                Height = 30
            };

            progress = new ProgressBar
            {
                Left = 30,
                Top = 145,
                Width = 440,
                Height = 24,
                Maximum = 100
            };

            Controls.Add(title);
            Controls.Add(status);
            Controls.Add(progress);

            Shown += Run;
        }

        public void SetStatus(string text, int percent)
        {
            status.Text = text;
            progress.Value =
                Math.Max(0, Math.Min(100, percent));
        }

        protected override void OnFormClosing(FormClosingEventArgs args)
        {
            if (running) args.Cancel = true;
            base.OnFormClosing(args);
        }

        private async void Run(object sender, EventArgs args)
        {
            running = true;
            try
            {
                await Updater.Update(this);
            }
            catch (Exception error)
            {
                if (!GameExists() || unsafeToStart)
                {
                    MessageBox.Show(
                        error.Message,
                        "Pokemon Idle",
                        MessageBoxButtons.OK,
                        MessageBoxIcon.Error);

                    running = false;
                    Close();
                    return;
                }

                MessageBox.Show(
                    "Nao foi possivel atualizar.\n" +
                    "A versao instalada sera utilizada.\n\n" +
                    error.Message,
                    "Pokemon Idle",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Warning);
            }

            try
            {
                SetStatus("ABRINDO KANTO...", 100);

                await Task.Delay(300);

                if (installedUpdate)
                {
                    SetStatus("VERIFYING GAME STARTUP...", 95);
                    try
                    {
                        await Task.Run(() => StartAndValidate());
                    }
                    catch (Exception startupError)
                    {
                        SetStatus("RECOVERING PREVIOUS VERSION...", 95);

                        RecoverAfterFailedStart();

                        MessageBox.Show("Update failed. Previous game and save restored.\n" + startupError.Message);

                        StartGame();
                    }
                }
                else StartGame();
            }
            catch (Exception error)
            {
                MessageBox.Show(error.Message + "\\nIf an update is pending, keep the backup and do not start the game manually.");
            }

            running = false;
            Close();
        }
    }
}
