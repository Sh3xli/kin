"""Connect one band to Kin. Run this once per person, on your own computer:

    python sync/setup_login.py a      # the first band (the coast)
    python sync/setup_login.py b      # the second band (the desert)

Each person types their own Garmin email and password here. The password is
used once to sign in and is never saved; only Garmin's login token is kept,
locked with a random key, in sync/tokens/<a|b>.enc.
"""
from __future__ import annotations

import os
import sys
from datetime import date
from getpass import getpass
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from vault import new_token_key, seal_tokens  # noqa: E402

HERE = Path(__file__).resolve().parent
KEY_FILE = HERE / ".token_key"  # git-ignored; the same value goes in the KIN_TOKEN_KEY secret


def token_key() -> str:
    key = os.environ.get("KIN_TOKEN_KEY")
    if key:
        return key
    if KEY_FILE.exists():
        return KEY_FILE.read_text().strip()
    key = new_token_key()
    KEY_FILE.write_text(key)
    print(f"\nMade a new token key and saved it to {KEY_FILE.name} (this file is never uploaded).")
    print("Add it to GitHub as the secret KIN_TOKEN_KEY. Its value:\n")
    print(f"    {key}\n")
    return key


def main() -> int:
    if len(sys.argv) != 2 or sys.argv[1] not in ("a", "b"):
        print(__doc__)
        return 2
    pid = sys.argv[1]
    from garminconnect import Garmin

    key = token_key()
    print(f"Connecting band '{pid}'. Sign in with that person's Garmin account.")
    email = input("Garmin email: ").strip()
    password = getpass("Garmin password (hidden as you type): ")
    api = Garmin(email, password, prompt_mfa=lambda: input("Code Garmin just sent you: ").strip())
    api.login()

    out = HERE / "tokens" / f"{pid}.enc"
    out.parent.mkdir(exist_ok=True)
    out.write_bytes(seal_tokens(api.client.dumps(), key))
    try:
        name = api.get_full_name()
        steps = (api.get_stats(date.today().isoformat()) or {}).get("totalSteps")
        print(f"\nConnected {name}. Steps so far today: {steps}.")
    except Exception:
        print("\nConnected.")
    print(f"Saved the login token to sync/tokens/{pid}.enc")
    return 0


if __name__ == "__main__":
    sys.exit(main())
