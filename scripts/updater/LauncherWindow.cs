using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

internal static partial class Updater
{
    private sealed class LauncherWindow : Form
    {
        private const string Page = "https://launcher.pokemon-idle.test/index.html";
        private const string ReleasesApi = "https://api.github.com/repos/josephmoraes/pokemon-idle/releases?per_page=10";
        private const string ReleasesPage = "https://github.com/josephmoraes/pokemon-idle/releases";
        private const string RuntimeInstaller = "MicrosoftEdgeWebview2Setup.exe";
        private readonly WebView2 browser = new WebView2 { Dock = DockStyle.Fill };
        private readonly string launcherData = Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "PokemonIdleLauncher");
        private bool running;
        private bool ready;
        private string status = "Starting launcher…";
        private int progress = -1;

        public LauncherWindow()
        {
            Text = "Pokémon Idle Launcher";
            ClientSize = new System.Drawing.Size(940, 520);
            MinimumSize = new System.Drawing.Size(600, 490);
            StartPosition = FormStartPosition.CenterScreen;
            BackColor = System.Drawing.Color.FromArgb(8, 15, 32);
            EnsureRuntime();

            string ui = Path.Combine(Root, "launcher-ui");
            if (!File.Exists(Path.Combine(ui, "index.html")))
                throw new FileNotFoundException("Extract the complete launcher ZIP before running the launcher.");

            Controls.Add(browser);
            Shown += async (sender, args) =>
            {
                try
                {
                    var environment = await CoreWebView2Environment.CreateAsync(
                        null, Path.Combine(launcherData, "WebView2"),
                        new CoreWebView2EnvironmentOptions("--autoplay-policy=no-user-gesture-required"));
                    await browser.EnsureCoreWebView2Async(environment);
                    var web = browser.CoreWebView2;
                    web.Settings.AreHostObjectsAllowed = false;
                    web.Settings.AreDevToolsEnabled = false;
                    web.Settings.AreDefaultContextMenusEnabled = false;
                    web.Settings.AreBrowserAcceleratorKeysEnabled = false;
                    web.SetVirtualHostNameToFolderMapping("launcher.pokemon-idle.test", ui,
                        CoreWebView2HostResourceAccessKind.Deny);
                    web.NavigationStarting += (source, navigation) => navigation.Cancel = navigation.Uri != Page;
                    web.NewWindowRequested += (source, request) => request.Handled = true;
                    web.PermissionRequested += (source, request) => request.State = CoreWebView2PermissionState.Deny;
                    web.WebMessageReceived += OnMessage;
                    web.Navigate(Page);
                }
                catch (Exception error)
                {
                    MessageBox.Show(this, error.Message, Text, MessageBoxButtons.OK, MessageBoxIcon.Error);
                    Close();
                }
            };
        }

        private static void EnsureRuntime()
        {
            try { CoreWebView2Environment.GetAvailableBrowserVersionString(); }
            catch (WebView2RuntimeNotFoundException)
            {
                string installer = Path.Combine(Root, RuntimeInstaller);
                if (File.Exists(installer) && MessageBox.Show(
                    "The launcher requires Microsoft Edge WebView2. Download and install the runtime now?",
                    "Pokémon Idle Launcher", MessageBoxButtons.YesNo, MessageBoxIcon.Information) == DialogResult.Yes)
                {
                    using (Process setup = Process.Start(installer)) setup.WaitForExit();
                    CoreWebView2Environment.GetAvailableBrowserVersionString();
                    return;
                }
                throw new InvalidOperationException("Microsoft Edge WebView2 Runtime is required to open the launcher.");
            }
        }

        private async void OnMessage(object sender, CoreWebView2WebMessageReceivedEventArgs args)
        {
            if (args.Source != Page) return;
            string command;
            try { command = args.TryGetWebMessageAsString(); }
            catch (ArgumentException) { return; }

            if (!ready && command != "ready") return;
            try
            {
                switch (command)
                {
                    case "ready":
                        if (ready) return;
                        ready = true;
                        await CheckUpdates(true);
                        break;
                    case "check":
                        if (!running && !NeedsRecovery) await CheckUpdates(false);
                        break;
                    case "play":
                        if (!running && !NeedsRecovery && GameExists())
                        {
                            StartGame();
                            Close();
                        }
                        break;
                    case "verify":
                        if (!running) VerifyInstallation();
                        break;
                    case "saves":
                        if (!running) OpenSaves();
                        break;
                    case "notes":
                        await LoadNotes();
                        break;
                    case "github":
                        Process.Start(new ProcessStartInfo(ReleasesPage) { UseShellExecute = true });
                        break;
                }
            }
            catch (Exception error) { SetStatus(error.Message, -1); }
        }

        private static bool NeedsRecovery
        {
            get { return unsafeToStart || File.Exists(PendingRecovery); }
        }

        private async Task CheckUpdates(bool onOpen)
        {
            running = true;
            bool launchAfterCheck = onOpen && !String.IsNullOrEmpty(approvedTag);
            try
            {
                if (AnyGameRunning())
                {
                    SetStatus("Close the game before checking for updates.", -1);
                    return;
                }

                try { await Updater.Update(this); }
                catch (WebException error)
                {
                    var response = error.Response as HttpWebResponse;
                    SetStatus(response != null && response.StatusCode == HttpStatusCode.NotFound
                        ? "No published update was found."
                        : "Update unavailable. " + error.Message, -1);
                    if (!launchAfterCheck || NeedsRecovery || !GameExists()) return;
                }
                catch (Exception error)
                {
                    SetStatus("Update unavailable. " + error.Message, -1);
                    if (!launchAfterCheck || NeedsRecovery || !GameExists()) return;
                }
                finally { approvedTag = null; }

                if (installedUpdate)
                {
                    SetStatus("Checking game startup…", -1);
                    Exception startupError = null;
                    try { await Task.Run(() => StartAndValidate()); }
                    catch (Exception error) { startupError = error; }
                    if (startupError != null)
                    {
                        SetStatus("Restoring previous game and save…", -1);
                        await Task.Run(() => RecoverAfterFailedStart());
                        MessageBox.Show(this, "Update failed. The previous game and save were restored.\n" +
                            startupError.Message, Text, MessageBoxButtons.OK, MessageBoxIcon.Warning);
                        StartGame();
                    }
                }
                else if (launchAfterCheck && !NeedsRecovery && GameExists()) StartGame();
                else return;

                running = false;
                Close();
            }
            finally
            {
                running = false;
                SendState();
            }
        }

        private void VerifyInstallation()
        {
            if (!GameExists())
            {
                SetStatus("Game executable is missing. Use Check for Updates to install the game.", -1);
                return;
            }

            var missing = new List<string>();
            foreach (string relative in new[] {
                "resources/app/package.json", "resources/app/desktop/src/main.cjs",
                "resources/app/backend/dist/server.mjs", "resources/app/frontend/dist/index.html"
            })
            {
                if (!File.Exists(Path.Combine(Game, relative))) missing.Add(relative);
            }

            if (missing.Count > 0)
                SetStatus("Missing: " + String.Join(", ", missing), -1);
            else if (ReadInstalledVersion() == null)
                SetStatus("Installed version metadata is unreadable.", -1);
            else
                SetStatus("Required files are present. Full integrity requires a trusted file manifest.", -1);
        }

        private static void OpenSaves()
        {
            string profile = Environment.GetEnvironmentVariable("POKEMON_IDLE_USER_DATA");
            if (String.IsNullOrEmpty(profile))
                profile = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "Pokémon Idle");
            string saves = Path.Combine(profile, "saves");
            Directory.CreateDirectory(saves);
            Process.Start(new ProcessStartInfo(saves) { UseShellExecute = true });
        }

        private async Task LoadNotes()
        {
            string cache = Path.Combine(launcherData, "release-notes.json");
            List<object> releases;
            string note = "Latest published releases";
            try
            {
                string response;
                using (var client = Client()) response = await client.DownloadStringTaskAsync(ReleasesApi);
                releases = ParseNotes(response);
                if (releases.Count == 0)
                {
                    Send(new { type = "notes", status = "GitHub has no published releases. Showing bundled notes.",
                        releases = BundledNotes() });
                    return;
                }
                try
                {
                    Directory.CreateDirectory(launcherData);
                    File.WriteAllText(cache, response);
                }
                catch (IOException) { }
                catch (UnauthorizedAccessException) { }
            }
            catch (Exception)
            {
                try
                {
                    releases = ParseNotes(File.ReadAllText(cache));
                    if (releases.Count == 0) throw new InvalidDataException("No cached releases.");
                    note = "GitHub unavailable · showing cached release notes";
                }
                catch (Exception)
                {
                    releases = BundledNotes();
                    note = "GitHub unavailable · showing bundled notes";
                }
            }
            Send(new { type = "notes", status = note, releases = releases });
        }

        private static List<object> BundledNotes()
        {
            return new List<object> { new {
                title = "Pokémon Idle Launcher",
                body = "Open Home to play or check for updates. Updates verify the downloaded archive and back up the existing save before installing. Published game release notes appear here when available."
            } };
        }

        private static List<object> ParseNotes(string raw)
        {
            var releases = new List<object>();
            foreach (var release in Json.Deserialize<Dictionary<string, object>[]>(raw))
            {
                string title = Convert.ToString(release["name"]);
                releases.Add(new {
                    title = String.IsNullOrWhiteSpace(title) ? Convert.ToString(release["tag_name"]) : title,
                    body = Convert.ToString(release["body"])
                });
            }
            return releases;
        }

        private static Version ReadInstalledVersion()
        {
            if (!GameExists()) return null;
            try { return InstalledVersion(); }
            catch (Exception) { return null; }
        }

        public void SetStatus(string text, int percent)
        {
            status = text;
            progress = percent;
            SendState();
        }

        private void SendState()
        {
            if (!ready || IsDisposed) return;
            Send(new {
                type = "state", status = status, percent = progress, busy = running,
                version = Convert.ToString(ReadInstalledVersion()), pendingRecovery = NeedsRecovery,
                canPlay = !running && !NeedsRecovery && GameExists()
            });
        }

        private void Send(object message)
        {
            if (!IsDisposed) browser.CoreWebView2.PostWebMessageAsJson(Json.Serialize(message));
        }

        protected override void OnFormClosing(FormClosingEventArgs args)
        {
            if (running) args.Cancel = true;
            base.OnFormClosing(args);
        }
    }
}
