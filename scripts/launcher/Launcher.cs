using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Security.Cryptography;

[assembly: AssemblyTitle("Iniciar Pokémon Idle")]
[assembly: AssemblyDescription("Inicializador do repositório Pokémon Idle")]

internal static class Launcher
{
    private static int Main()
    {
        try
        {
            string root = AppDomain.CurrentDomain.BaseDirectory;
            string lockfile = Path.Combine(root, "package-lock.json");
            if (!File.Exists(Path.Combine(root, "package.json")) || !File.Exists(lockfile))
                throw new InvalidOperationException("Deixe este executável na pasta principal do repositório.");

            if (Run(root, "node.exe", "-e \"process.exit(Number(process.versions.node.split('.')[0]) >= 24 ? 0 : 1)\"") != 0)
                return Fail("Instale o Node.js 24 ou 26 com npm e abra novamente.");

            string modules = Path.Combine(root, "node_modules");
            string stamp = Path.Combine(modules, ".pokemon-idle-lock");
            string expected;
            using (FileStream file = File.OpenRead(lockfile))
            using (SHA256 sha = SHA256.Create())
                expected = BitConverter.ToString(sha.ComputeHash(file));

            if (!File.Exists(stamp) || File.ReadAllText(stamp) != expected ||
                !File.Exists(Path.Combine(modules, "electron", "package.json")) ||
                !File.Exists(Path.Combine(modules, "concurrently", "package.json")))
            {
                Console.WriteLine("Preparando as dependências do jogo...");
                if (Npm(root, "ci") != 0)
                    return Fail("A instalação das dependências falhou. Veja as mensagens acima.");
                File.WriteAllText(stamp, expected);
            }

            int status = Npm(root, "run dev");
            return status == 0 ? 0 : Fail("O jogo foi encerrado. Veja as mensagens acima caso tenha ocorrido um erro.");
        }
        catch (System.ComponentModel.Win32Exception)
        {
            return Fail("Não foi possível executar o Node.js. Instale o Node.js 24 ou 26 com npm e abra novamente.");
        }
        catch (Exception error)
        {
            return Fail(error.Message);
        }
    }

    private static int Npm(string root, string args)
    {
        return Run(root, Path.Combine(Environment.SystemDirectory, "cmd.exe"), "/d /c npm.cmd " + args);
    }

    private static int Run(string root, string command, string args)
    {
        var start = new ProcessStartInfo(command, args) {
            WorkingDirectory = root,
            UseShellExecute = false,
        };
        using (Process process = Process.Start(start))
        {
            process.WaitForExit();
            return process.ExitCode;
        }
    }

    private static int Fail(string message)
    {
        Console.Error.WriteLine(message);
        if (!Console.IsInputRedirected)
        {
            Console.WriteLine("Pressione qualquer tecla para fechar.");
            Console.ReadKey(true);
        }
        return 1;
    }
}
