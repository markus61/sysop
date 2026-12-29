#!/usr/bin/env python3
"""Run bin/sysop-sudo with a fake sudo and /etc. Never shipped.

The runner itself has no override for these root-relevant paths, so tests
replace its constants in-process instead.
"""
from importlib.machinery import SourceFileLoader
from importlib.util import module_from_spec, spec_from_loader
import io
import os
from pathlib import Path
import sys

sys.dont_write_bytecode = True
path = str(Path(__file__).resolve().parents[1] / "bin/sysop-sudo")
loader = SourceFileLoader("sysop_sudo", path)
runner = module_from_spec(spec_from_loader("sysop_sudo", loader))
loader.exec_module(runner)
# Without a fixture sudo, fail rather than reach the real one.
runner.SUDO = os.environ.get("FIXTURE_SUDO", "/nonexistent/fixture-sudo")
runner.ETC = os.environ.get("FIXTURE_ETC", "/nonexistent/fixture-etc")
if os.getuid() == 0:
    # In root CI, bypass only the normal-user precondition.
    os.geteuid = lambda: 1000
if "FIXTURE_CHECK_PRIVILEGES" not in os.environ:
    # The suite may itself run under no_new_privs (e.g. from an agent). The
    # fake sudo does not mind; only the test of that refusal needs the check.
    runner.open = lambda name, *args, **options: (
        io.StringIO("") if name == "/proc/self/status" else open(name, *args, **options))
sys.argv[0] = path
sys.exit(runner.main())
