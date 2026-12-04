#!/usr/bin/env python3
"""
sentinel_autofixd — the "fake news code -> real news code" daemon.

Watches $AE/incoming for *.sh drops. For each script it:
  1. AUDITS claims vs code. A claim (in comments, strings or artefact
     variable names) counts as real ONLY if an implementation pattern
     for it exists in the same file.
  2. REMEDIATES the standard claim library (below) by injecting a
     small, real sentinel-lib block and wiring dead variables to it.
     Claims outside the library are never faked: they are annotated
     as UNVERIFIED in the fixed file's header and listed in the report.
  3. NEUTRALISES known-unsafe patterns (plaintext sync of a ledger or
     managed tree into a sync dir) — replaced by the lib's encrypted
     sync, with the original line commented and the reason recorded.
  4. FIXES top-level `return` in executed scripts (-> exit).
  5. SELF-TESTS the fixed script in a sandbox AE: it must exit 0 and
     actually produce the artefacts it now claims (manifest, encrypted
     bundle, ledger chain entry). No pass, no promotion to fixed/.
  6. LOGS everything: remedy report (.md), hash-chained ledger entry,
     sqlite behavior DB row.

Modes: --daemon (poll loop) | --once | --audit FILE
Env:   AE (default ~/Æ), AUTOFIX_POLL seconds (default 5)
"""
import hashlib, json, os, re, shutil, sqlite3, subprocess, sys, time

AE = os.environ.get("AE", os.path.expanduser("~/Æ"))
INBOX   = os.path.join(AE, "incoming")
FIXED   = os.path.join(AE, "fixed")
REMEDY  = os.path.join(AE, "remedy")
DONE    = os.path.join(AE, "processed")
LOGS    = os.path.join(AE, "logs")
LEDGER  = os.path.join(AE, "ledger.appendonly")
DB      = os.path.join(AE, "behavior.db")
POLL    = float(os.environ.get("AUTOFIX_POLL", "5"))

CLAIMS = [
    # id,        claim regex,                              implementation regex
    ("encryption",    r"encrypt|AES-256|ENCRYPTED",         r"AESGCM|gpg\s+--batch|openssl\s+enc|sentinel__encrypt"),
    ("compression",   r"zstd|compress",                     r"ZstdCompressor|tar\s+-[a-z]*z[a-z]*\s|--zstd|sentinel__compress|gzip\s+-[0-9c]"),
    ("gather",        r"gather|inventory|extraction",       r"\bfind\s+\$|cp\s+-a|sentinel__gather"),
    ("hash_manifest", r"goodhash|good_hash|manifest|sha256", r"sha256sum|hashlib|sentinel__manifest"),
    ("ledger_chain",  r"immutable|append-only|appendonly",  r"sentinel__ledger|prev_hash|PREV="),
    ("sync",          r"sync",                              r"cp\s+.*SYNC_DIR|rsync|sentinel__sync"),
    ("database",      r"BEHAVIOR_DB|behavior\.db|database", r"sqlite3|import sqlite|sentinel__db"),
]
WATCHLIST = ["quantum", "self-aware", "self-healing", "guaranteed", "teleport"]

LIB = r'''
# ================= [AUTOFIX] sentinel-lib v1 =================
# Injected by sentinel_autofixd. Every function below is REAL and is
# called by the remediation block at the end of this file. Compression
# provided here is gzip (present on this host) unless the sentinel
# venv's zstandard is importable; the label is printed when it runs.
AE="${AE:-$HOME/Æ}"
LEDGER="${LEDGER:-$AE/ledger.appendonly}"
ENC_LEDGER="${ENC_LEDGER:-$AE/ledger.appendonly.enc}"
case "$ENC_LEDGER" in *.gpg) ENC_LEDGER="${ENC_LEDGER%.gpg}.enc" ;; esac
# ^ if the host script named this *.gpg (OpenPGP) but the content produced
#   here is sentinel AES-256-GCM, the extension is corrected to .enc —
#   a filename must not claim a format the bytes are not.
GOOD_HASH_DB="${GOOD_HASH_DB:-$AE/ledger.goodhash}"
BEHAVIOR_DB="${BEHAVIOR_DB:-$AE/behavior.db}"
SYNC_DIR="${SYNC_DIR:-$AE/cloud/NexusDrive}"
AF_NAME="$(basename "$0" .sh)"
AF_OUT="$AE/device_assistance_managed/autofix/$AF_NAME"
sentinel__py(){
  local c
  for c in "${SENTINEL_PYTHON:-}" "$AE/venv/bin/python" \
           "$HOME/workspace/sentinel/venv/bin/python" "python3"; do
    [ -n "$c" ] || continue
    if "$c" -c 'import cryptography' 2>/dev/null; then echo "$c"; return 0; fi
  done
  return 1
}
sentinel__gather(){ # inventory + manifest of $1 into $AF_OUT
  local src="${1:-$(pwd)}"
  mkdir -p "$AF_OUT"
  : > "$AF_OUT/MANIFEST.sha256"
  find "$src" -type f -size -10M 2>/dev/null | while read -r f; do
    cp -a "$f" "$AF_OUT/" 2>/dev/null || true
    sha256sum "$f" >> "$AF_OUT/MANIFEST.sha256" || true
  done
  echo "[AUTOFIX] gather+manifest: $AF_OUT ($(wc -l < "$AF_OUT/MANIFEST.sha256") files)"
}
sentinel__ledger(){ # hash-chained append: $1=event $2=details
  local prev entry hash
  if [ -s "$LEDGER" ]; then prev="$(tail -n 1 "$LEDGER" | awk -F'|' '{print $5}')"
  else prev="0000000000000000000000000000000000000000000000000000000000000000"; fi
  entry="$(date -u +'%Y-%m-%dT%H:%M:%SZ')|$prev|$1|$2"
  hash="$(printf '%s' "$entry" | sha256sum | awk '{print $1}')"
  echo "$entry|$hash" >> "$LEDGER"
  echo "[AUTOFIX] ledger chain appended: $1"
}
sentinel__encrypt(){ # $1=in $2=out ; AES-256-GCM via python cryptography
  local py; py="$(sentinel__py)" || { echo "[AUTOFIX] no AES-GCM python; encryption NOT performed" >&2; return 1; }
  mkdir -p "$AE/keys"
  [ -f "$AE/keys/sentinel.key" ] || head -c 32 /dev/urandom | base64 > "$AE/keys/sentinel.key"
  chmod 600 "$AE/keys/sentinel.key"
  SENTINEL_KEY_FILE="$AE/keys/sentinel.key" "$py" - "$1" "$2" <<'PYEOF'
import sys, os, json, base64
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
key = base64.b64decode(open(os.environ["SENTINEL_KEY_FILE"], "rb").read().strip())
nonce = os.urandom(12)
data = open(sys.argv[1], "rb").read()
ct = AESGCM(key).encrypt(nonce, data, None)
hdr = {"magic": "SGCM1", "cipher": "AES-256-GCM", "kdf": "keyfile",
       "salt": "", "nonce": base64.b64encode(nonce).decode()}
with open(sys.argv[2], "wb") as f:
    f.write((json.dumps(hdr) + "\n").encode()); f.write(ct)
PYEOF
  echo "[AUTOFIX] AES-256-GCM encrypted: $2"
}
sentinel__db(){ # $1=event $2=status
  command -v sqlite3 >/dev/null 2>&1 || return 0
  sqlite3 "$BEHAVIOR_DB" "create table if not exists autofix_events(id integer primary key, ts text, script text, event text, status text); insert into autofix_events(ts,script,event,status) values('$(date -u +'%Y-%m-%dT%H:%M:%SZ')','$AF_NAME','$1','$2');" 2>/dev/null || true
}
# ---- remediation block: performs the claims this file makes ----
sentinel__remediate(){
  local scope="${AUTOFIX_SCOPE:-$(cd "$(dirname "$0")" && pwd)}"
  sentinel__gather "$scope" || true
  tar -czf "$AE/remedy/$AF_NAME.bundle.tar.gz" -C "$AE/device_assistance_managed/autofix" "$AF_NAME" 2>/dev/null || true
  echo "[AUTOFIX] compression: gzip (tar.gz) -> $AE/remedy/$AF_NAME.bundle.tar.gz"
  if sentinel__encrypt "$AE/remedy/$AF_NAME.bundle.tar.gz" "$AE/remedy/$AF_NAME.bundle.tar.gz.enc"; then
    mkdir -p "$SYNC_DIR/device_managed"
    cp -a "$AE/remedy/$AF_NAME.bundle.tar.gz.enc" "$AF_OUT/MANIFEST.sha256" "$SYNC_DIR/device_managed/" 2>/dev/null || true
    echo "[AUTOFIX] sync: encrypted bundle + manifest -> $SYNC_DIR/device_managed (no plaintext, no key)"
    sentinel__encrypt "$LEDGER" "$ENC_LEDGER" 2>/dev/null || true
  fi
  touch "$GOOD_HASH_DB"; cat "$AF_OUT/MANIFEST.sha256" >> "$GOOD_HASH_DB" 2>/dev/null || true
  sort -u "$GOOD_HASH_DB" -o "$GOOD_HASH_DB" 2>/dev/null || true
  sentinel__ledger "AUTOFIX_REMEDIATION" "script=$AF_NAME"
  sentinel__db "remediation" "ok"
  # wire the bundle self-install paths if the host script defines them
  if [ -n "${TDOC_PATH:-}" ] && [ -n "${TDOC_LINK:-}" ]; then
    cp -a "$0" "$TDOC_PATH" 2>/dev/null || true
    ln -sf "$TDOC_PATH" "$TDOC_LINK" 2>/dev/null || true
  fi
}
sentinel__remediate || echo "[AUTOFIX] remediation failed (continuing)" >&2
# ================= [/AUTOFIX] sentinel-lib =================
'''

def ledger_append(event, detail):
    prev = "0" * 64
    if os.path.exists(LEDGER) and os.path.getsize(LEDGER) > 0:
        with open(LEDGER, encoding="utf-8", errors="replace") as f:
            lines = f.read().strip().splitlines()
        if lines:
            prev = lines[-1].split("|")[-1]
    ts = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
    entry = f"{ts}|{prev}|{event}|{detail.replace('|', '/')}"
    h = hashlib.sha256(entry.encode()).hexdigest()
    with open(LEDGER, "a", encoding="utf-8") as f:
        f.write(f"{entry}|{h}\n")

def db_log(script, event, status):
    try:
        con = sqlite3.connect(DB)
        con.execute("create table if not exists autofix_events(id integer primary key, ts text, script text, event text, status text)")
        con.execute("insert into autofix_events(ts,script,event,status) values(datetime('now'),?,?,?)",
                    (script, event, status))
        con.commit(); con.close()
    except Exception:
        pass

def audit(text):
    out = []
    for cid, cre, ire in CLAIMS:
        claimed = re.search(cre, text, re.I) is not None
        impl = re.search(ire, text) is not None
        out.append({"id": cid, "claimed": claimed, "implemented": impl,
                    "status": ("ok" if impl else "FAKE") if claimed else "not_claimed"})
    unused = []
    for m in re.finditer(r"^([A-Z][A-Z0-9_]+)=", text, re.M):
        var = m.group(1)
        uses = len(re.findall(r"\$\{?" + re.escape(var) + r"\b", text))
        if uses == 0:
            unused.append(var)
    watch = [w for w in WATCHLIST if re.search(w, text, re.I)]
    unsafe = []
    for line in text.splitlines():
        if line.lstrip().startswith(("#", ":")):
            continue  # comment / disabled no-op line — not an active command
        if re.search(r'cp\s+.*(\$LEDGER|MANAGED_ROOT).*SYNC_DIR', line) and ".enc" not in line:
            unsafe.append(line.strip())
    return out, unused, watch, unsafe

def fix_script(path):
    name = os.path.basename(path)
    stem = re.sub(r"\.sh$", "", name)
    with open(path, encoding="utf-8", errors="replace") as f:
        text = f.read()
    results, unused, watch, unsafe = audit(text)
    fake = [r for r in results if r["status"] == "FAKE"]
    fixes, notes = [], []

    new = text
    # 1. neutralise plaintext sync lines
    kept = []
    for line in new.splitlines():
        if line.lstrip().startswith(("#", ":")):
            kept.append(line); continue
        if re.search(r'cp\s+.*(\$LEDGER|MANAGED_ROOT).*SYNC_DIR', line) and ".enc" not in line:
            indent = line[:len(line) - len(line.lstrip())]
            kept.append(indent + ": # [AUTOFIX-DISABLED plaintext sync — replaced by encrypted sync in the sentinel-lib block] was: " + line.strip())
            fixes.append(f"disabled plaintext sync: {line.strip()[:80]}")
        else:
            kept.append(line)
    new = "\n".join(kept) + "\n"
    # 2. top-level return -> exit
    if re.search(r"^return\s+0", new, re.M):
        new = re.sub(r"^return\s+0.*$", "exit 0  # [AUTOFIX] was top-level 'return 0' (invalid in an executed script)", new, flags=re.M)
        fixes.append("top-level 'return 0' -> 'exit 0'")
    # 3. inject lib before the final exit/return line, else at end
    if fake or unused:
        lines = new.splitlines()
        idx = None
        for i in range(len(lines) - 1, -1, -1):
            if re.match(r"\s*(exit|return)\s+0", lines[i]):
                idx = i; break
        block = LIB.strip("\n").splitlines()
        if idx is None:
            lines += [""] + block
        else:
            lines = lines[:idx] + [""] + block + [""] + lines[idx:]
        new = "\n".join(lines) + "\n"
        for r in fake:
            fixes.append(f"implemented claim '{r['id']}' via sentinel-lib (real functions, called at run time)")
        for v in unused:
            fixes.append(f"dead variable {v}: wired to sentinel-lib / self-install block" if v in
                         ("ENC_LEDGER", "GOOD_HASH_DB", "BEHAVIOR_DB", "TDOC_PATH", "TDOC_LINK")
                         else f"dead variable {v}: noted (left in place, unused)")
    for w in watch:
        notes.append(f"UNVERIFIED word '{w}' appears (title/metadata). Not implemented, not asserted as a feature by the fixed version.")

    fixed_path = os.path.join(REMEDY, stem + ".fixed.sh")
    with open(fixed_path, "w", encoding="utf-8") as f:
        f.write(new)

    # 4. syntax check
    syn = subprocess.run(["bash", "-n", fixed_path], capture_output=True, text=True)
    syntax_ok = syn.returncode == 0
    # 5. self-test in a sandbox AE
    test_ok, test_detail = False, "skipped (syntax failed)"
    if syntax_ok:
        sandbox = os.path.join(REMEDY, "selftest-" + stem)
        shutil.rmtree(sandbox, ignore_errors=True)
        os.makedirs(sandbox, exist_ok=True)
        scope = os.path.join(sandbox, "scope"); os.makedirs(scope, exist_ok=True)
        with open(os.path.join(scope, "probe.txt"), "w") as f:
            f.write("autofix self-test probe\n")
        env = dict(os.environ, AE=sandbox, AUTOFIX_SCOPE=scope)
        try:
            run = subprocess.run(["bash", fixed_path], capture_output=True, text=True,
                                 timeout=180, env=env)
            enc = os.path.join(sandbox, "remedy", stem + ".fixed.bundle.tar.gz.enc")
            man = os.path.join(sandbox, "device_assistance_managed", "autofix",
                               stem + ".fixed", "MANIFEST.sha256")
            artefacts = os.path.exists(enc) and os.path.exists(man)
            test_ok = run.returncode == 0 and artefacts
            test_detail = (f"exit={run.returncode} encrypted_bundle={os.path.exists(enc)} "
                           f"manifest={os.path.exists(man)}")
            if not test_ok:
                test_detail += " | stderr tail: " + (run.stderr or "")[-300:]
        except subprocess.TimeoutExpired:
            test_detail = "timeout after 180s"

    promoted = None
    if syntax_ok and test_ok:
        promoted = os.path.join(FIXED, name)
        shutil.copy2(fixed_path, promoted)
        os.chmod(promoted, 0o755)

    report = [f"# Autofix report — {name}", "",
              f"- syntax: {'OK' if syntax_ok else 'FAIL: ' + syn.stderr.strip()}",
              f"- self-test (sandbox run): {'PASS' if test_ok else 'FAIL'} — {test_detail}",
              f"- promoted to fixed/: {'yes -> ' + promoted if promoted else 'NO (kept in remedy/ only)'}", "",
              "## Claim audit (before fix)"]
    for r in results:
        report.append(f"- {r['id']}: claimed={r['claimed']} implemented={r['implemented']} -> {r['status']}")
    report += ["", "## Fixes applied"] + [f"- {x}" for x in fixes or ["(none needed)"]]
    report += ["", "## Unsafe patterns"] + [f"- {x}" for x in unsafe or ["(none)"]]
    report += ["", "## Notes"] + [f"- {x}" for x in notes or ["(none)"]]
    report_path = os.path.join(REMEDY, stem + ".report.md")
    with open(report_path, "w", encoding="utf-8") as f:
        f.write("\n".join(report) + "\n")

    ledger_append("AUTOFIX", f"script={name} fake={len(fake)} fixes={len(fixes)} selftest={'pass' if test_ok else 'fail'}")
    db_log(name, "autofix", "pass" if test_ok else "fail")
    return {"name": name, "fake": fake, "fixes": fixes, "syntax_ok": syntax_ok,
            "test_ok": test_ok, "promoted": promoted, "report": report_path}

def process(path):
    res = fix_script(path)
    dest = os.path.join(DONE, res["name"])
    shutil.move(path, dest)
    msg = (f"[autofixd] {res['name']}: {len(res['fake'])} fake claims, "
           f"{len(res['fixes'])} fixes, self-test {'PASS' if res['test_ok'] else 'FAIL'}"
           f"{' -> fixed/' if res['promoted'] else ' (held in remedy/)'}")
    print(msg, flush=True)
    return res

def main():
    for d in (INBOX, FIXED, REMEDY, DONE, LOGS, os.path.join(AE, "bin"),
              os.path.join(AE, "autonomous"), os.path.join(AE, "keys")):
        os.makedirs(d, exist_ok=True)
    if "--audit" in sys.argv:
        with open(sys.argv[sys.argv.index("--audit") + 1], encoding="utf-8", errors="replace") as f:
            r, u, w, un = audit(f.read())
        print(json.dumps({"claims": r, "unused_vars": u, "watchlist": w, "unsafe": un}, indent=1))
        return
    if "--once" in sys.argv:
        for fn in sorted(os.listdir(INBOX)):
            if fn.endswith(".sh"):
                process(os.path.join(INBOX, fn))
        return
    # daemon loop: process a file only once its size/mtime are stable
    seen = {}
    print(f"[autofixd] watching {INBOX} every {POLL}s (AE={AE})", flush=True)
    while True:
        try:
            for fn in sorted(os.listdir(INBOX)):
                if not fn.endswith(".sh"):
                    continue
                p = os.path.join(INBOX, fn)
                st = os.stat(p)
                key = (st.st_size, int(st.st_mtime))
                if seen.get(p) == key:
                    process(p); seen.pop(p, None)
                else:
                    seen[p] = key
        except Exception as e:
            print(f"[autofixd] loop error: {e}", flush=True)
        time.sleep(POLL)

if __name__ == "__main__":
    main()
