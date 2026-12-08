"""Restore only inside a network-isolated, disposable Docker container.

Never accepts a database URL and never prints plaintext dumps or database errors.
"""
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import tarfile
import time
import sys
import uuid


def run(args, *, data=None, timeout=300):
    try:
        result = subprocess.run(args, input=data, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=timeout)
    except subprocess.TimeoutExpired:
        raise RuntimeError(f"{args[0]} timed out; private output withheld") from None
    if result.returncode:
        # Server error details can include private row values. Only expose known dependency names.
        error = result.stderr.decode("utf-8", errors="replace")
        dependency = re.search(r'extension "([a-zA-Z0-9_]+)" is not available|role "([a-zA-Z0-9_]+)" does not exist', error)
        if dependency:
            print("Missing restore dependency: " + next(value for value in dependency.groups() if value), flush=True)
        raise RuntimeError(f"{args[0]} failed (exit {result.returncode}); private output withheld")
    return result.stdout


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").digest()


def extract_archive(archive, root, name):
    expected = {f"{name}/{file}" for file in ("schema.sql", "full.dump", "manifest.txt")}
    with tarfile.open(archive, "r:gz") as tar:
        files = [item for item in tar.getmembers() if item.isfile()]
        if {item.name for item in files} != expected or len(files) != 3:
            raise RuntimeError("Unexpected archive contents")
        if any(not item.isfile() and not (item.isdir() and item.name.rstrip("/") == name) for item in tar.getmembers()):
            raise RuntimeError("Unsafe archive entry")
        for item in files:
            with tar.extractfile(item) as source, (root / Path(item.name).name).open("wb") as target:
                shutil.copyfileobj(source, target)


def required_extensions(listing):
    names = set()
    for line in listing.decode("utf-8").splitlines():
        if re.match(r"^\d+;\s+\d+\s+\d+\s+EXTENSION\s", line):
            match = re.fullmatch(r"\d+;\s+\d+\s+\d+\s+EXTENSION - ([a-zA-Z0-9_-]+)\s*", line)
            if not match:
                raise RuntimeError("Unrecognized extension entry; private output withheld")
            names.add(match[1])
    return names


def cleanup(root):
    if root.is_symlink():
        raise RuntimeError("Unsafe rehearsal directory")
    cid_file = root / "container.cid"
    if cid_file.exists():
        if cid_file.is_symlink():
            raise RuntimeError("Unsafe container identifier file")
        cid = cid_file.read_text().strip()
        if cid:
            if not re.fullmatch(r"[0-9a-f]{64}", cid):
                raise RuntimeError("Invalid rehearsal container identifier")
            existing = run(["docker", "ps", "-aq", "--no-trunc", "--filter", "id=" + cid], timeout=30).decode().splitlines()
            if cid in existing:
                label = run(["docker", "inspect", "--format", '{{ index .Config.Labels "newavely.restore-rehearsal" }}', cid], timeout=30).strip()
                if label != b"true":
                    raise RuntimeError("Container is not owned by restore rehearsal")
                run(["docker", "rm", "--force", "--volumes", cid], timeout=30)
    if root.exists():
        shutil.rmtree(root)


def restore_dump(dump, root, image="postgres:17-bookworm"):
    required = required_extensions(run(["pg_restore", "--list", str(dump)]))
    name = "newavely-restore-" + uuid.uuid4().hex
    run(["docker", "create", "--name", name, "--cidfile", str(root / "container.cid"), "--network", "none",
         "--label", "newavely.restore-rehearsal=true",
         "--memory", "1g", "--cpus", "2", "--pids-limit", "256",
         "--tmpfs", "/var/lib/postgresql/data:rw,nosuid,noexec,size=1g",
         "--env", "POSTGRES_HOST_AUTH_METHOD=trust", image])
    run(["docker", "start", name])
    for _ in range(60):
        ready = subprocess.run(["docker", "exec", name, "pg_isready", "-U", "postgres"],
                               stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=10)
        if ready.returncode == 0:
            break
        time.sleep(1)
    else:
        raise RuntimeError("Isolated PostgreSQL did not start")
    available = json.loads(run(["docker", "exec", name, "psql", "-X", "-U", "postgres", "-At",
                                "-c", "SELECT coalesce(json_agg(name), '[]'::json) FROM pg_available_extensions;"]))
    missing = required - set(available)
    if missing:
        raise RuntimeError("Missing restore extensions: " + ", ".join(sorted(missing)))
    print("PASS: required extensions are available (versions and runtime dependencies still checked by restore)", flush=True)
    roles = ["anon", "authenticated", "service_role", "supabase_auth_admin", "supabase_storage_admin",
             "supabase_admin", "authenticator", "dashboard_user"]
    bootstrap = "\n".join(f'CREATE ROLE "{role}" NOLOGIN;' for role in roles)
    run(["docker", "exec", "-i", name, "psql", "-X", "-U", "postgres", "-v", "ON_ERROR_STOP=1"], data=bootstrap.encode())
    run(["docker", "cp", str(dump), name + ":/tmp/full.dump"])
    run(["docker", "exec", name, "pg_restore", "-U", "postgres", "-d", "postgres",
         "--single-transaction", "--exit-on-error", "--no-owner", "--no-acl", "/tmp/full.dump"], timeout=600)
    print("PASS: complete dump restored into isolated PostgreSQL", flush=True)
    for table in ("members", "new_family_applicants", "attendance_events", "attendance_records"):
        count = run(["docker", "exec", name, "psql", "-X", "-U", "postgres", "-At",
                     "-c", f'SELECT count(*) FROM public."{table}";']).decode().strip()
        if not count.isdigit():
            raise RuntimeError("Invalid restored table count")
        print(f"PASS: restored {table} is queryable ({count} rows)", flush=True)


def main():
    os.umask(0o077)
    root = Path(os.environ["RUNNER_TEMP"]) / "backup-rehearsal"
    if sys.argv[1:] == ["--cleanup"]:
        cleanup(root)
        return
    if sys.argv[1:]:
        raise RuntimeError("Unsupported arguments")
    root.mkdir(mode=0o700)
    try:
        name = os.environ["BACKUP_DIR"]
        if not re.fullmatch(r"newavely-db-backup-[0-9TZ-]+", name):
            raise RuntimeError("Invalid backup directory")
        original = Path(f"{name}.tar.gz.gpg")
        downloaded = root.parent / "backup-rehearsal-download" / original.name
        if digest(original) != digest(downloaded):
            raise RuntimeError("Downloaded artifact differs from uploaded file")
        print("PASS: downloaded encrypted artifact matches original SHA-256", flush=True)
        archive = root / "backup.tar.gz"
        run(["gpg", "--batch", "--pinentry-mode", "loopback", "--passphrase-fd", "0",
             "--output", str(archive), "--decrypt", str(downloaded)],
            data=(os.environ.pop("BACKUP_GPG_PASSPHRASE") + "\n").encode())
        extract_archive(archive, root, name)
        print("PASS: downloaded artifact decrypts and extracts safely", flush=True)
        restore_dump(root / "full.dump", root)
    finally:
        cleanup(root)


if __name__ == "__main__":
    main()
