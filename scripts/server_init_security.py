"""Server install - initial security hardening (runs INSIDE the wbs-api container).

Invoked by scripts/setup-server.sh / setup-server.ps1:
    docker compose exec -T -e WBS_ADMIN_NEW_PASSWORD wbs-api python - < scripts/server_init_security.py

1. If admin@wbs.local still accepts the default password, change it to WBS_ADMIN_NEW_PASSWORD.
2. Suspend the demo accounts (pmo@wbs.local / viewer@wbs.local, known default passwords).
   An admin can re-activate them later in the portal (System settings > Users).
Prints one RESULT line per step; exit code 0 = ok/nothing to do, 2 = password needed, 1 = error.
Kept ASCII-only on purpose (Windows PowerShell 5.1 pipes stdin as ASCII).
"""
import json
import os
import sys
import urllib.error
import urllib.request

BASE = "http://127.0.0.1:8000"
ADMIN = "admin@wbs.local"
DEFAULT_ADMIN_PASSWORD = "adminadmin"
DEMO_ACCOUNTS = ("pmo@wbs.local", "viewer@wbs.local")


def call(method, path, body=None, token=None):
    data = json.dumps(body).encode("utf-8") if body is not None else None
    req = urllib.request.Request(BASE + path, data=data, method=method)
    req.add_header("Content-Type", "application/json")
    if token:
        req.add_header("Authorization", "Bearer " + token)
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            raw = resp.read().decode("utf-8") or "null"
            return resp.status, json.loads(raw)
    except urllib.error.HTTPError as exc:
        try:
            payload = json.loads(exc.read().decode("utf-8") or "null")
        except ValueError:
            payload = None
        return exc.code, payload


def login(password):
    status, body = call("POST", "/api/auth/login", {"email": ADMIN, "password": password})
    return body.get("token") if status == 200 and isinstance(body, dict) else None


def main():
    new_password = os.environ.get("WBS_ADMIN_NEW_PASSWORD", "")
    token = login(DEFAULT_ADMIN_PASSWORD)
    if not token:
        print("RESULT admin_password=already_changed")
        if new_password:
            token = login(new_password)
        if not token:
            print("RESULT demo_accounts=skipped (admin password unknown to installer)")
            return 0
    else:
        if len(new_password) < 8:
            print("RESULT admin_password=NEEDED (default password still active)")
            return 2
        status, body = call("POST", "/api/auth/password",
                            {"current_password": DEFAULT_ADMIN_PASSWORD, "new_password": new_password}, token)
        if status not in (200, 204):
            print("RESULT admin_password=FAILED http=%s detail=%s" % (status, body))
            return 1
        print("RESULT admin_password=changed")
        token = login(new_password)
        if not token:
            print("RESULT admin_password=FAILED (cannot log in with new password)")
            return 1

    status, users = call("GET", "/api/users", token=token)
    if status != 200 or not isinstance(users, list):
        print("RESULT demo_accounts=FAILED http=%s" % status)
        return 1
    for user in users:
        email = str(user.get("email") or "").lower()
        if email not in DEMO_ACCOUNTS:
            continue
        if user.get("status") != "Active":
            print("RESULT demo_account %s=already_%s" % (email, user.get("status")))
            continue
        s, body = call("PATCH", "/api/users/%s" % user["id"], {"status": "Suspended"}, token)
        print("RESULT demo_account %s=%s" % (email, "suspended" if s == 200 else "FAILED http=%s" % s))
    return 0


if __name__ == "__main__":
    sys.exit(main())
