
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
    private const string Repository =
        "josephmoraes/pokemon-idle";

    private const string ApiUrl =
        "https://api.github.com/repos/" +
        Repository + "/releases/latest";

    private static readonly string Root =
        AppDomain.CurrentDomain.BaseDirectory;

    private static readonly string Game =
        Path.Combine(Root, "game");

    private static readonly string Updates =
        Path.Combine(Root, "updates");

    private static readonly string Rollback =
        Path.Combine(Root, "rollback");

    private static readonly JavaScriptSerializer Json =
        new JavaScriptSerializer();

    [STAThread]
    private static void Main()
    {
        bool created;

        using (Mutex mutex = new Mutex(
            true, "PokemonIdleDistributionLauncher", out created))
        {
            if (!created) return;

            ServicePointManager.SecurityProtocol =
                SecurityProtocolType.Tls12;

            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);

            Application.Run(new LauncherWindow());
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
        object[] assets = (object[])release["assets"];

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

            if (Process.GetProcessesByName("PokemonIdle").Length > 0)
                throw new Exception(
                    "Close Pokemon Idle before updating.");

            string executable = Path.Combine(
                Game, "PokemonIdle.exe");

            using (Process process = Process.Start(
                new ProcessStartInfo
                {
                    FileName = executable,
                    Arguments = "--backup-before-update",
                    WorkingDirectory = Game,
                    UseShellExecute = false,
                    CreateNoWindow = true
                }))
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

                if (process.ExitCode != 0)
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

    private static async Task Update(
        LauncherWindow window)
    {
        // Recover from an interrupted directory swap.
        if (!Directory.Exists(Game) &&
            Directory.Exists(Rollback))
        {
            Directory.Move(Rollback, Game);
        }

        Directory.CreateDirectory(Updates);

        window.SetStatus(
            "VERIFICANDO ATUALIZACOES...", 10);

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

            if (GameExists())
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

                await Task.Run(() =>
                    Install(archive, latest));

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

        private async void Run(object sender, EventArgs args)
        {
            try
            {
                await Updater.Update(this);
            }
            catch (Exception error)
            {
                if (!GameExists())
                {
                    MessageBox.Show(
                        error.Message,
                        "Pokemon Idle",
                        MessageBoxButtons.OK,
                        MessageBoxIcon.Error);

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

                StartGame();
            }
            catch (Exception error)
            {
                MessageBox.Show(error.Message);
            }

            Close();
        }
    }
}
