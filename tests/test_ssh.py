"""Local helper policy tests. No network, external SSH process, sudo or installer is used."""
import contextlib
import importlib.util
import io
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch, MagicMock

spec = importlib.util.spec_from_file_location("nemo_ssh", Path(__file__).resolve().parents[1] / "nemo-ssh-status.py")
ssh = importlib.util.module_from_spec(spec)
spec.loader.exec_module(ssh)


class TestSSH(unittest.TestCase):
    def setUp(self):
        for name in ("request", "confirm_program", "run_builtin", "run_program"):
            handle = patch.object(ssh, name)
            setattr(self, name, handle.start())
            self.addCleanup(handle.stop)
        self.confirm_program.return_value = True
        self.request.return_value = {"approved": True}

    def execute(self, action, value="", mode="read", ceiling="admin", programs=None, windows=False, can_remove=False, allow_removal=False):
        job = dict(action=action, input=value, mode=mode, id="job", revision="revision", allowRemoval=allow_removal)
        with contextlib.redirect_stdout(io.StringIO()):
            return ssh.execute_job(None, "demo", "python3", windows, job, "session", programs or {}, ceiling, can_remove)

    def test_default_job_helper_registers_read_only_and_unregisters(self):
        calls = []

        def exchange(site, path, body, **kwargs):
            calls.append(body)
            if body["type"] == "poll":
                raise KeyboardInterrupt
            return {"ok": True}

        self.request.side_effect = exchange
        with patch.object(ssh.sys, "argv", ["nemo-ssh-status.py", "localhost", "--jobs"]), \
             patch.object(ssh.getpass, "getpass", return_value="https://nemo.test#njob_" + "a"*64), \
             contextlib.redirect_stdout(io.StringIO()), self.assertRaises(KeyboardInterrupt):
            ssh.main()
        self.assertEqual(calls[0]["ceiling"], "read")
        self.assertEqual(calls[0]["programs"], [])
        self.assertEqual(calls[0]["protocol"], 2)
        self.assertIs(calls[0]["canRemove"], False)
        self.assertEqual(calls[-1]["type"], "unregister")
        self.assertEqual(calls[-1]["session"], calls[0]["session"])

    def test_ceiling_and_mode_fail_closed(self):
        for action, value, mode, limit in [
            ("python_math", "5*9", "read", "admin"), ("install_package", "git", "run", "admin"),
            ("install_package", "git", "admin", "run"), ("install_package", "git", "admin", "read"),
            ("set_timezone", "UTC", "read", "read"), ("sudo", "anything", "admin", "admin"),
            ("shell", "", "admin", "admin"), ("git_version", "anything", "read", "read"),
            ("pandoc_plain", "Text", "read", "run"), ("python_version", "", None, "admin")
        ]:
            with self.subTest(action=action, mode=mode, limit=limit), self.assertRaises(ValueError):
                self.execute(action, value, mode, limit)
        self.confirm_program.assert_not_called()
        self.request.assert_not_called()
        self.run_program.assert_not_called()
        self.run_builtin.assert_not_called()

    def test_fixed_read_and_run_actions(self):
        self.execute("timezone", ceiling="read")
        self.run_builtin.assert_called_once_with("demo", "date '+%Z (%z)'", b"")
        self.execute("pandoc_version")
        self.run_builtin.assert_called_with("demo", "pandoc --version", b"")
        self.execute("python_math", "5*9", "run", "run")
        _, command, script = self.run_builtin.call_args.args
        self.assertEqual(command, "python3 -I -")
        output = io.StringIO()
        with contextlib.redirect_stdout(output):
            exec(script, {})
        self.assertEqual(float(output.getvalue()), 45.0)
        self.confirm_program.assert_not_called()

    def test_rejects_bad_admin_input_and_windows(self):
        for action, value in [("install_package", arg) for arg in
                              ("", "-y", "file.deb", "git curl", "git\n", "a;id", "git-", "a/b")]+[
            ("set_timezone", "../../UTC"), ("set_timezone", "Europe/Berlin;"), ("set_hostname", "-bad")]:
            with self.subTest(value=value), self.assertRaises(ValueError):
                self.execute(action, value, "admin")
        with self.assertRaises(ValueError):
            self.execute("install_package", "git", "admin", windows=True)
        self.run_program.assert_not_called()

    def test_confirmation_then_current_grant_required(self):
        self.confirm_program.return_value = False
        with self.assertRaises(ValueError):
            self.execute("install_package", "git", "admin")
        self.request.assert_not_called()
        self.confirm_program.return_value = True
        self.request.return_value = {"approved": False}
        with self.assertRaises(ValueError):
            self.execute("set_hostname", "demo", "admin")
        self.request.assert_called_once()
        self.run_program.assert_not_called()
        self.request.return_value = {"approved": True}
        for action, value, exe in (("install_package", "git", "apt-get"), ("set_timezone", "Europe/Berlin", "timedatectl"),
                                   ("set_hostname", "demo", "hostnamectl")):
            self.execute(action, value, "admin")
            program = self.run_program.call_args.args[2]
            self.assertTrue(program.sudo)
            self.assertEqual(program.argv[0], "/usr/bin/" + exe)
            self.assertEqual(program.argv[-1], value)
            self.assertEqual(program.argv, self.confirm_program.call_args.args[2])

    def test_custom_permissions_come_from_fixed_arguments(self):
        rows = [dict(name="zone", programm="/bin/date", argumente=["+%Z (%z)"]),
                dict(name="wrapper", programm="/usr/local/bin/example"),
                dict(name="extra", programm="/bin/date", argumente=["--set", "tomorrow"]),
                dict(name="status", programm="/usr/bin/uptime", sudo=True),
                dict(name="installer", programm="/usr/bin/apt-get", argumente=["install", "git"])]
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp) / "programs.json"
            path.write_text(json.dumps(rows))
            programs = ssh.load_programs(path, False)
        for key in programs:
            with self.assertRaises(ValueError):
                self.execute(key, programs=programs)
            if key != "local_zone":
                with self.assertRaises(ValueError):
                    self.execute(key, mode="run", programs=programs)
        self.execute("local_zone", mode="run", programs=programs)
        self.execute("local_status", mode="admin", programs=programs)
        self.assertTrue(self.run_program.call_args.args[2].sudo)
        with self.assertRaises(ValueError):
            self.execute("local_zone", "arg", mode="admin", programs=programs)

    def test_removal_requires_both_opt_ins_and_valid_cli(self):
        for args in ([], ["--jobs"], ["--jobs", "--max-mode", "admin", "--windows"]):
            with patch.object(ssh.sys, "argv", ["nemo", "localhost", "--allow-remove"] + args), \
                 contextlib.redirect_stderr(io.StringIO()), self.assertRaises(SystemExit):
                ssh.main()
        for mode, limit, local, remote, windows in [
                ("admin", "admin", True, False, False), ("admin", "admin", False, True, False),
                ("admin", "admin", True, "true", False), ("admin", "admin", True, True, True),
                ("run", "admin", True, True, False), ("admin", "run", True, True, False)]:
            with self.subTest(mode=mode, local=local, remote=remote), self.assertRaises(ValueError):
                self.execute("remove_package", "git", mode, limit, windows=windows,
                             can_remove=local, allow_removal=remote)
        for arg in ("", "git curl", "git+", "git-", "--all", "git;id", "git\n", "../git", "git*"):
            with self.assertRaises(ValueError):
                self.execute("remove_package", arg, "admin", can_remove=True, allow_removal=True)
        self.confirm_program.assert_not_called()
        self.run_program.assert_not_called()

    def test_removal_has_exact_target_and_fresh_confirmation(self):
        def remove():
            self.execute("remove_package", "git", "admin", can_remove=True, allow_removal=True)
        self.confirm_program.return_value = False
        with self.assertRaises(ValueError):
            remove()
        self.request.assert_not_called()
        self.confirm_program.return_value = True
        self.request.return_value = {"approved": False}
        with self.assertRaises(ValueError):
            remove()
        self.run_program.assert_not_called()
        self.request.return_value = {"approved": True}
        remove()
        self.assertIs(self.request.call_args.args[2]["allowRemoval"], True)
        program = self.run_program.call_args.args[2]
        self.assertEqual(program.argv, ["/usr/bin/dpkg", "--remove", "git"])
        self.assertTrue(program.sudo)
        self.assertEqual(self.confirm_program.call_args.args[2], program.argv)
        self.assertEqual(self.confirm_program.call_count, 3)

    def test_removal_checks_installed_package_before_privileged_call(self):
        ok = b"git|install ok installed|||optional"
        for info in (b"", ok.replace(b"git", b"other"), ok.replace(b"install ", b"hold "),
                     ok.replace(b"|||", b"|yes||"), ok.replace(b"|||", b"||yes|"),
                     ok.replace(b"optional", b"required"), ok + ok, ok):
            with self.subTest(info=info), patch("os.geteuid", return_value=1000, create=True), \
                 patch("subprocess.run", return_value=MagicMock(stdout=info, returncode=0)) as query, \
                 patch("subprocess.Popen") as popen, contextlib.redirect_stdout(io.StringIO()):
                popen.return_value = MagicMock(stdout=io.BytesIO(b""), stderr=io.BytesIO(b""), returncode=0)
                argv = ["/usr/bin/dpkg", "--remove", "git"]
                state = {"argv": argv, "elevate": True, "admin": True}
                exec(ssh.PROGRAM_RUNNER, state)
                self.assertEqual(query.call_args.args[0][-1], "git")
                if info == ok:
                    self.assertEqual(popen.call_args.args[0], ["/usr/bin/sudo", "-n", "--"] + argv)
                    self.assertEqual(state["result"]["exitCode"], 0)
                else:
                    popen.assert_not_called()
                    self.assertNotEqual(state["result"]["exitCode"], 0)

    def test_direct_local_remove_is_not_a_custom_admin_program(self):
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp) / "programs.json"
            for exe, args in [("apt-get", ["remove", "git"]), ("apt", ["purge", "git"]),
                              ("dpkg", ["-r", "git"]), ("apt-get", ["install", "git-"])]:
                path.write_text(json.dumps([dict(name="custom", programm="/usr/bin/"+exe, argumente=args)]))
                with self.assertRaises(ValueError):
                    ssh.load_programs(path, False)

    def test_runner_uses_fixed_argv_and_no_password(self):
        for uid in (0, 1000):
            with self.subTest(uid=uid), patch("os.geteuid", return_value=uid, create=True), \
                 patch("subprocess.Popen") as popen, contextlib.redirect_stdout(io.StringIO()):
                proc = MagicMock(stdout=io.BytesIO(b""), stderr=io.BytesIO(b""), returncode=0)
                popen.return_value = proc
                argv = ["/usr/bin/uptime"]
                exec(ssh.PROGRAM_RUNNER, {"argv": argv, "elevate": True, "admin": True})
                self.assertEqual(popen.call_args.args[0], (["/usr/bin/sudo", "-n", "--"] if uid else []) + argv)
                self.assertFalse(popen.call_args.kwargs["shell"])
                self.assertEqual(popen.call_args.kwargs["stdin"], ssh.subprocess.DEVNULL)


if __name__ == "__main__":
    unittest.main()
