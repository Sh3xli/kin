"""Locking for the two secrets Kin keeps.

- The day data is sealed with the passcode the two of you share (AES-256-GCM,
  key stretched with PBKDF2). The app opens it on the phone with WebCrypto.
- Garmin login tokens are sealed with a random key that only lives in a GitHub
  secret and on your own computer, never with the passcode.
"""
from __future__ import annotations

import base64
import json
import os

from cryptography.fernet import Fernet
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.pbkdf2 import PBKDF2HMAC

ITERATIONS = 250_000
b64 = lambda b: base64.b64encode(b).decode()  # noqa: E731


def _key(passcode: str, salt: bytes, iterations: int) -> bytes:
    return PBKDF2HMAC(algorithm=hashes.SHA256(), length=32, salt=salt, iterations=iterations).derive(passcode.encode())


def seal(obj: object, passcode: str) -> dict:
    salt, iv = os.urandom(16), os.urandom(12)
    data = json.dumps(obj, separators=(",", ":")).encode()
    ct = AESGCM(_key(passcode, salt, ITERATIONS)).encrypt(iv, data, None)
    return {"v": 1, "kdf": "PBKDF2-SHA256", "iter": ITERATIONS, "salt": b64(salt), "iv": b64(iv), "ct": b64(ct)}


def unseal(box: dict, passcode: str) -> object:
    salt, iv, ct = (base64.b64decode(box[k]) for k in ("salt", "iv", "ct"))
    return json.loads(AESGCM(_key(passcode, salt, int(box["iter"]))).decrypt(iv, ct, None))


def new_token_key() -> str:
    return Fernet.generate_key().decode()


def seal_tokens(text: str, key: str) -> bytes:
    return Fernet(key.encode()).encrypt(text.encode())


def open_tokens(blob: bytes, key: str) -> str:
    return Fernet(key.encode()).decrypt(blob).decode()
